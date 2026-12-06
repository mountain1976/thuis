/**
 * Alleen-lezen-verbinding met Home Assistant via de WebSocket-API.
 *
 * Deze client kan bewust GEEN apparaten bedienen: hij kent alleen get_states,
 * recorder-statistieken en de weersverwachting (weather.get_forecasts, die niets schakelt).
 * Bedienen (Hue, Atag, Daikin) komt pas met uitdrukkelijk akkoord, in een eigen module.
 */

export interface HaState {
  entity_id: string;
  state: string;
  attributes: Record<string, unknown>;
  last_updated?: string;
}

export interface HaStatistiekPunt {
  /** Begin van de periode: ms sinds epoch (nieuwe HA) of ISO-tekst (oude HA). */
  start: number | string;
  change?: number | null;
  mean?: number | null;
  state?: number | null;
}

export type HaPeriode = '5minute' | 'hour' | 'day' | 'month';

export interface HaStatistiekVraag {
  start: Date;
  eind?: Date;
  ids: string[];
  periode: HaPeriode;
  soorten: ('change' | 'mean' | 'state')[];
}

export interface HaVerwachtingDag {
  datetime: string;
  condition?: string;
  temperature?: number;
  templow?: number;
  precipitation?: number;
}

/** Wat de rest van de app van Home Assistant nodig heeft (ook te vervangen in tests). */
export interface HaLezer {
  states(): Promise<HaState[]>;
  statistieken(vraag: HaStatistiekVraag): Promise<Record<string, HaStatistiekPunt[]>>;
  weersverwachting(entityId: string): Promise<HaVerwachtingDag[]>;
}

export class HaFout extends Error {}

interface Wachtend {
  resolve: (waarde: unknown) => void;
  reject: (fout: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

const TIMEOUT_MS = 15_000;

/** Zet http(s)://host om in ws(s)://host/api/websocket. */
export function websocketUrl(haUrl: string): string {
  const url = new URL(haUrl);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  url.pathname = `${url.pathname.replace(/\/+$/, '')}/api/websocket`;
  return url.toString();
}

export class HaWebSocketClient implements HaLezer {
  private socket: WebSocket | null = null;
  private verbinden: Promise<WebSocket> | null = null;
  private volgendId = 1;
  private readonly wachtend = new Map<number, Wachtend>();

  constructor(
    private readonly haUrl: string,
    private readonly token: string,
    private readonly log: { warn: (obj: object, msg: string) => void } = { warn: () => {} },
  ) {}

  async states(): Promise<HaState[]> {
    return (await this.vraag({ type: 'get_states' })) as HaState[];
  }

  async statistieken(v: HaStatistiekVraag): Promise<Record<string, HaStatistiekPunt[]>> {
    if (v.ids.length === 0) return {};
    return (await this.vraag({
      type: 'recorder/statistics_during_period',
      start_time: v.start.toISOString(),
      ...(v.eind ? { end_time: v.eind.toISOString() } : {}),
      statistic_ids: v.ids,
      period: v.periode,
      types: v.soorten,
      units: { energy: 'kWh', power: 'W', temperature: '°C', volume: 'm³' },
    })) as Record<string, HaStatistiekPunt[]>;
  }

  async weersverwachting(entityId: string): Promise<HaVerwachtingDag[]> {
    if (!entityId.startsWith('weather.')) throw new HaFout(`Geen weer-entiteit: ${entityId}`);
    // Enige service-aanroep: alleen-lezen, geeft de verwachting terug en schakelt niets.
    const antwoord = (await this.vraag({
      type: 'call_service',
      domain: 'weather',
      service: 'get_forecasts',
      service_data: { type: 'daily' },
      target: { entity_id: entityId },
      return_response: true,
    })) as { response?: Record<string, { forecast?: HaVerwachtingDag[] }> };
    return antwoord.response?.[entityId]?.forecast ?? [];
  }

  close(): void {
    this.socket?.close();
    this.socket = null;
    this.verbinden = null;
  }

  private async vraag(bericht: Record<string, unknown>): Promise<unknown> {
    const socket = await this.verbinding();
    const id = this.volgendId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.wachtend.delete(id);
        reject(new HaFout('Home Assistant antwoordt niet op tijd'));
      }, TIMEOUT_MS);
      this.wachtend.set(id, { resolve, reject, timer });
      socket.send(JSON.stringify({ id, ...bericht }));
    });
  }

  private verbinding(): Promise<WebSocket> {
    if (this.socket && this.socket.readyState === WebSocket.OPEN) return Promise.resolve(this.socket);
    if (this.verbinden) return this.verbinden;

    this.verbinden = new Promise<WebSocket>((resolve, reject) => {
      let socket: WebSocket;
      try {
        socket = new WebSocket(websocketUrl(this.haUrl));
      } catch (err) {
        this.verbinden = null;
        reject(new HaFout(`Ongeldige HA_URL: ${(err as Error).message}`));
        return;
      }
      const timer = setTimeout(() => {
        socket.close();
        this.verbinden = null;
        reject(new HaFout('Geen verbinding met Home Assistant (time-out)'));
      }, TIMEOUT_MS);

      socket.addEventListener('message', (event) => {
        let data: { type?: string; id?: number; success?: boolean; result?: unknown; error?: { message?: string } };
        try {
          data = JSON.parse(String(event.data));
        } catch {
          return;
        }
        if (data.type === 'auth_required') {
          socket.send(JSON.stringify({ type: 'auth', access_token: this.token }));
        } else if (data.type === 'auth_ok') {
          clearTimeout(timer);
          this.socket = socket;
          this.verbinden = null;
          resolve(socket);
        } else if (data.type === 'auth_invalid') {
          clearTimeout(timer);
          this.verbinden = null;
          socket.close();
          reject(new HaFout('Home Assistant weigert het token (HA_TOKEN)'));
        } else if (data.type === 'result' && typeof data.id === 'number') {
          const w = this.wachtend.get(data.id);
          if (!w) return;
          clearTimeout(w.timer);
          this.wachtend.delete(data.id);
          if (data.success) w.resolve(data.result);
          else w.reject(new HaFout(`Home Assistant: ${data.error?.message ?? 'onbekende fout'}`));
        }
      });

      const weg = (reden: string) => {
        clearTimeout(timer);
        if (this.verbinden) {
          this.verbinden = null;
          reject(new HaFout(`Geen verbinding met Home Assistant: ${reden}`));
        }
        if (this.socket === socket) this.socket = null;
        for (const [id, w] of this.wachtend) {
          clearTimeout(w.timer);
          w.reject(new HaFout('Verbinding met Home Assistant verbroken'));
          this.wachtend.delete(id);
        }
      };
      socket.addEventListener('error', () => {
        this.log.warn({ url: this.haUrl }, 'Fout in de verbinding met Home Assistant');
        weg('verbindingsfout');
      });
      socket.addEventListener('close', () => weg('verbinding gesloten'));
    });
    return this.verbinden;
  }
}
