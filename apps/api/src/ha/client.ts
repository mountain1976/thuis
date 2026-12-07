/**
 * Alleen-lezen-verbinding met Home Assistant via de WebSocket-API.
 *
 * Deze client kan bewust GEEN apparaten bedienen: hij kent alleen get_states,
 * recorder-statistieken, de energie-instellingen (energy/get_prefs), de zonneverwachting
 * (energy/solar_forecast), de geschiedenis van één entiteit (history/history_during_period), de registers van gebieden,
 * apparaten en entiteiten (alleen lijsten) en de weersverwachting
 * (weather.get_forecasts, die niets schakelt).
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

export type HaPeriode = '5minute' | 'hour' | 'day' | 'week' | 'month';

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

/** Energiebronnen zoals ingesteld in het Energie-dashboard van HA (statistic-id's). */
export interface HaEnergieBronnen {
  zon: string[];
  afname: string[];
  terug: string[];
}

/** Eén stand uit de HA-geschiedenis. */
export interface HaHistorieStand {
  /** ms sinds epoch. */
  tijd: number;
  state: string;
  attributes: Record<string, unknown>;
}

/**
 * Leest het antwoord van history/history_during_period (compact formaat: s, a, lu/lc in
 * seconden; of het volle formaat). Attributen die ontbreken nemen we over van de vorige stand.
 */
export function historieUitAntwoord(antwoord: unknown, entityId: string): HaHistorieStand[] {
  const lijst = (antwoord as Record<string, unknown> | null)?.[entityId];
  if (!Array.isArray(lijst)) return [];
  const uit: HaHistorieStand[] = [];
  let attrs: Record<string, unknown> = {};
  for (const r of lijst as Record<string, unknown>[]) {
    const t = r.lu ?? r.lc ?? r.last_updated ?? r.last_changed;
    const tijd = typeof t === 'number' ? t * 1000 : typeof t === 'string' ? Date.parse(t) : NaN;
    const a = (r.a ?? r.attributes) as Record<string, unknown> | undefined;
    if (a && typeof a === 'object') attrs = a;
    const state = (r.s ?? r.state) as unknown;
    if (!Number.isFinite(tijd) || typeof state !== 'string') continue;
    uit.push({ tijd, state, attributes: attrs });
  }
  return uit.sort((x, y) => x.tijd - y.tijd);
}

/** Verwachte zonne-opwek per uur in Wh, sleutel = begin van het uur (ISO). */
export type HaZonVerwachting = Record<string, number>;

/**
 * Telt de verwachting van alle Forecast.Solar-koppelingen uit energy/solar_forecast op.
 * null = geen verwachting (Forecast.Solar niet gekoppeld aan het energiedashboard).
 */
export function zonVerwachtingUitAntwoord(antwoord: unknown): HaZonVerwachting | null {
  if (!antwoord || typeof antwoord !== 'object') return null;
  const uit: HaZonVerwachting = {};
  let gevonden = false;
  for (const entry of Object.values(antwoord as Record<string, { wh_hours?: unknown }>)) {
    const uren = entry?.wh_hours;
    if (!uren || typeof uren !== 'object') continue;
    for (const [tijd, wh] of Object.entries(uren as Record<string, unknown>)) {
      if (typeof wh !== 'number' || !Number.isFinite(wh)) continue;
      gevonden = true;
      uit[tijd] = (uit[tijd] ?? 0) + wh;
    }
  }
  return gevonden ? uit : null;
}

/** Haalt de bronnen uit het antwoord van energy/get_prefs (oud en nieuw formaat van "grid"). */
export function energieBronnenUitPrefs(prefs: unknown): HaEnergieBronnen {
  const uit: HaEnergieBronnen = { zon: [], afname: [], terug: [] };
  const bronnen = (prefs as { energy_sources?: unknown[] } | null)?.energy_sources;
  if (!Array.isArray(bronnen)) return uit;
  const tekst = (v: unknown): v is string => typeof v === 'string' && v !== '';
  for (const b of bronnen as Record<string, unknown>[]) {
    if (b.type === 'solar' && tekst(b.stat_energy_from)) uit.zon.push(b.stat_energy_from);
    if (b.type === 'grid') {
      for (const f of (b.flow_from as Record<string, unknown>[] | undefined) ?? []) {
        if (tekst(f.stat_energy_from)) uit.afname.push(f.stat_energy_from);
      }
      for (const f of (b.flow_to as Record<string, unknown>[] | undefined) ?? []) {
        if (tekst(f.stat_energy_to)) uit.terug.push(f.stat_energy_to);
      }
      if (tekst(b.stat_energy_from)) uit.afname.push(b.stat_energy_from);
      if (tekst(b.stat_energy_to)) uit.terug.push(b.stat_energy_to);
    }
  }
  return uit;
}

/** Gebied, apparaat en entiteit uit de registers van HA (alleen de velden die we gebruiken). */
export interface HaGebied {
  area_id: string;
  name: string;
}
export interface HaApparaat {
  id: string;
  area_id?: string | null;
  name?: string | null;
  name_by_user?: string | null;
}
export interface HaEntiteitRegel {
  entity_id: string;
  area_id?: string | null;
  device_id?: string | null;
  /** Integratie, bijv. forecast_solar. */
  platform?: string | null;
  name?: string | null;
  original_name?: string | null;
  /** config/diagnostic = instelling van een apparaat, geen bedienbaar apparaat. */
  entity_category?: string | null;
  hidden_by?: string | null;
  disabled_by?: string | null;
}
export interface HaRegisters {
  gebieden: HaGebied[];
  apparaten: HaApparaat[];
  entiteiten: HaEntiteitRegel[];
}

/** Wat de rest van de app van Home Assistant nodig heeft (ook te vervangen in tests). */
export interface HaLezer {
  states(): Promise<HaState[]>;
  statistieken(vraag: HaStatistiekVraag): Promise<Record<string, HaStatistiekPunt[]>>;
  weersverwachting(entityId: string): Promise<HaVerwachtingDag[]>;
  /** Bronnen uit het Energie-dashboard; ontbreekt in oudere tests/fakes. */
  energieBronnen?(): Promise<HaEnergieBronnen>;
  /** Gebieden/apparaten/entiteiten, om lampen aan een verdieping te koppelen. */
  registers?(): Promise<HaRegisters>;
  zonVerwachting?(): Promise<HaZonVerwachting | null>;
  historie?(entityId: string, start: Date, eind: Date): Promise<HaHistorieStand[]>;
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

  /** Energie-instellingen van HA (alleen lezen): welke statistieken het Energie-dashboard gebruikt. */
  async energieBronnen(): Promise<HaEnergieBronnen> {
    return energieBronnenUitPrefs(await this.vraag({ type: 'energy/get_prefs' }));
  }

  /** Geschiedenis van één entiteit met attributen (alleen lezen), bijv. hvac_action van de cv. */
  async historie(entityId: string, start: Date, eind: Date): Promise<HaHistorieStand[]> {
    const antwoord = await this.vraag({
      type: 'history/history_during_period',
      start_time: start.toISOString(),
      end_time: eind.toISOString(),
      entity_ids: [entityId],
      include_start_time_state: true,
      significant_changes_only: false,
      minimal_response: false,
      no_attributes: false,
    });
    return historieUitAntwoord(antwoord, entityId);
  }

  /** Zonneverwachting per uur (Forecast.Solar via het energiedashboard), alleen lezen. */
  async zonVerwachting(): Promise<HaZonVerwachting | null> {
    return zonVerwachtingUitAntwoord(await this.vraag({ type: 'energy/solar_forecast' }));
  }

  /** Gebieden, apparaten en entiteiten uit de registers van HA (alleen lezen). */
  async registers(): Promise<HaRegisters> {
    const [gebieden, apparaten, entiteiten] = await Promise.all([
      this.vraag({ type: 'config/area_registry/list' }),
      this.vraag({ type: 'config/device_registry/list' }),
      this.vraag({ type: 'config/entity_registry/list' }),
    ]);
    return {
      gebieden: gebieden as HaGebied[],
      apparaten: apparaten as HaApparaat[],
      entiteiten: entiteiten as HaEntiteitRegel[],
    };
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

  /** Eén verzoek over de WebSocket. Alleen lezen hier; schakelen staat in bediening/ (whitelist). */
  protected async vraag(bericht: Record<string, unknown>): Promise<unknown> {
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
