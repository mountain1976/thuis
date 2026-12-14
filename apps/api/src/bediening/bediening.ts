import type {
  Apparaat,
  BedienActie,
  BedienUitkomst,
  BedienVerzoek,
  CvInstelUitkomst,
  CvInstelVerzoek,
  RuimteUitVerzoek,
  VerdiepingVerzoek,
} from '@thuis/shared';
import { VERDIEPINGEN } from '@thuis/shared';
import type { HaLezer, HaRegisters } from '../ha/client.js';
import { apparatenPerGebied } from '../ha/ruimtes.js';
import type { HuisConfig } from '../huis.js';
import type { Auditlog } from './audit.js';
import type { Schakelaar } from './schakelclient.js';
import { cvServiceVoor, groepServicesVoor, serviceVoor } from './whitelist.js';

/** Fout met HTTP-status en een Nederlandse melding voor de gebruiker. */
export class BedienFout extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export interface BedieningOpties {
  lezer: HaLezer;
  schakelaar: Schakelaar;
  audit: Auditlog;
  huis: HuisConfig | undefined;
  /** Noodstop: BEDIENEN_UIT=true blokkeert alle schrijfacties. */
  uit: boolean;
  /** Maximaal aantal acties per gebruiker per minuut. */
  maxPerMinuut?: number;
  /** De climate-entiteit van de Atag ONE (zoals de API die vindt); zonder: cv instellen kan niet. */
  cvEntiteit?: () => Promise<string | undefined>;
  /** Hoe lang we wachten tot de Atag het nieuwe setpoint meldt (ms). */
  cvWachtMs?: number;
  /** Hoe lang we wachten tot HA de nieuwe stand meldt (ms). */
  wachtMs?: number;
  stapMs?: number;
  nu?: () => number;
  slaap?: (ms: number) => Promise<void>;
}

/** Korte beschrijving van de stand voor het auditlog, bijv. "aan 60%". */
export function standTekst(a: Apparaat | undefined): string {
  if (!a) return 'onbekend';
  const delen: string[] = [a.stand];
  if (a.helderheidProcent !== null) delen.push(`${a.helderheidProcent}%`);
  return delen.join(' ');
}

function bereikt(a: Apparaat | undefined, actie: BedienActie): boolean {
  return a?.stand === actie;
}

const VERDIEPING_NAAM: Record<string, string> = { beneden: 'Beneden', boven: 'Boven', zolder: 'Zolder' };

const SOORT_NAAM: Record<string, string> = { lamp: 'Lamp', stekker: 'Stekker', schakelaar: 'Schakelaar' };

/**
 * Aan/uit van lampen, stekkers en schakelaars, alleen voor beheerders.
 * Controleert: noodstop, rate limit, opt-in (huis.json) en de whitelist van services.
 * Na een actie leest hij de echte stand terug uit HA en schrijft alles in het auditlog.
 */
export class Bediening {
  private readonly acties = new Map<string, number[]>();

  constructor(private readonly o: BedieningOpties) {}

  get uit(): boolean {
    return this.o.uit;
  }

  async voer(wie: string, v: BedienVerzoek): Promise<BedienUitkomst> {
    this.controleer(wie);
    const voor = await this.apparaten();
    const a = voor.get(v.apparaat);
    if (!a) throw new BedienFout(404, 'Onbekend apparaat.');
    if (!a.bedienbaar) throw new BedienFout(403, `${a.naam} staat niet op bedienbaar (huis.json).`);
    if (a.stand === 'niet beschikbaar') throw new BedienFout(409, `${a.naam} is niet beschikbaar.`);
    const aanroep = serviceVoor(a.id, v.actie);
    if ('fout' in aanroep) throw new BedienFout(400, aanroep.fout);

    const actie = v.actie;
    let fout: string | null = null;
    try {
      await this.o.schakelaar.schakel(aanroep);
    } catch (err) {
      fout = (err as Error).message;
    }
    const na = fout ? await this.apparaten() : await this.wachtOp((m) => bereikt(m.get(a.id), v.actie));
    const nieuw = na.get(a.id);
    const gelukt = !fout && bereikt(nieuw, v.actie);
    const melding = gelukt ? null : `${SOORT_NAAM[a.soort] ?? 'Apparaat'} ${a.naam} reageert niet${fout ? `: ${fout}` : ''}`;
    this.o.audit.schrijf({
      tijd: new Date(this.klok()).toISOString(),
      wie,
      apparaat: a.id,
      actie,
      oud: standTekst(a),
      nieuw: standTekst(nieuw),
      gelukt,
      melding,
    });
    return { gelukt, apparaten: nieuw ? [nieuw] : [], melding };
  }

  /** "Alles uit" in één ruimte: alleen apparaten die bedienbaar zijn en aan staan. */
  async ruimteUit(wie: string, v: RuimteUitVerzoek): Promise<BedienUitkomst> {
    if (v.bevestigd !== true) throw new BedienFout(400, 'Bevestig eerst dat alles in deze ruimte uit mag.');
    this.controleer(wie);
    const ruimte = (await this.ruimtes()).find((r) => r.gebied === v.gebied);
    if (!ruimte) throw new BedienFout(404, 'Onbekende ruimte.');
    const doel = ruimte.apparaten.filter((a) => a.bedienbaar && a.stand === 'aan');
    const fouten = new Map<string, string>();
    for (const a of doel) {
      const aanroep = serviceVoor(a.id, 'uit');
      if ('fout' in aanroep) {
        fouten.set(a.id, aanroep.fout);
        continue;
      }
      try {
        await this.o.schakelaar.schakel(aanroep);
      } catch (err) {
        fouten.set(a.id, (err as Error).message);
      }
    }
    const na = doel.length ? await this.wachtOp((m) => doel.every((a) => m.get(a.id)?.stand === 'uit')) : new Map<string, Apparaat>();
    const nietUit: string[] = [];
    const tijd = new Date(this.klok()).toISOString();
    for (const a of doel) {
      const nieuw = na.get(a.id);
      const gelukt = !fouten.has(a.id) && nieuw?.stand === 'uit';
      if (!gelukt) nietUit.push(a.naam);
      this.o.audit.schrijf({
        tijd,
        wie,
        apparaat: a.id,
        actie: `alles uit (${ruimte.naam})`,
        oud: standTekst(a),
        nieuw: standTekst(nieuw),
        gelukt,
        melding: gelukt ? null : `${a.naam} reageert niet${fouten.get(a.id) ? `: ${fouten.get(a.id)}` : ''}`,
      });
    }
    return {
      gelukt: nietUit.length === 0,
      apparaten: doel.map((a) => na.get(a.id) ?? a),
      melding: nietUit.length ? `Reageert niet: ${nietUit.join(', ')}` : doel.length ? null : 'Er stond niets aan dat de app mag bedienen.',
    };
  }

  /**
   * Snelknop per verdieping: alles aan of alles uit, zonder bevestiging. De API kiest zelf de
   * apparaten: alleen bedienbaar (opt-in), niet "niet beschikbaar", en alleen die nog niet in
   * de gevraagde stand staan. Per domein één HA-aanroep met de hele lijst.
   */
  async verdieping(wie: string, v: VerdiepingVerzoek): Promise<BedienUitkomst> {
    if (!VERDIEPINGEN.includes(v.verdieping)) throw new BedienFout(400, 'Onbekende verdieping.');
    if (v.actie !== 'aan' && v.actie !== 'uit') throw new BedienFout(400, 'Onbekende actie: alleen aan of uit.');
    this.controleer(wie);
    const ruimtes = (await this.ruimtes()).filter((r) => r.verdieping === v.verdieping);
    const bedienbaar = ruimtes.flatMap((r) => r.apparaten).filter((a) => a.bedienbaar && a.stand !== 'niet beschikbaar');
    const naam = VERDIEPING_NAAM[v.verdieping];
    if (bedienbaar.length === 0) throw new BedienFout(404, `${naam}: er is niets dat de app mag bedienen.`);
    const doel = bedienbaar.filter((a) => a.stand !== v.actie);
    if (doel.length === 0) return { gelukt: true, apparaten: bedienbaar, melding: null };

    const aanroepen = groepServicesVoor(
      doel.map((a) => a.id),
      v.actie,
    );
    if ('fout' in aanroepen) throw new BedienFout(400, aanroepen.fout);
    const fouten = new Map<string, string>();
    for (const aanroep of aanroepen) {
      try {
        await this.o.schakelaar.schakelGroep(aanroep);
      } catch (err) {
        for (const id of aanroep.entityIds) fouten.set(id, (err as Error).message);
      }
    }
    const na = await this.wachtOp((m) => doel.every((a) => fouten.has(a.id) || m.get(a.id)?.stand === v.actie));
    const nietGelukt: string[] = [];
    const tijd = new Date(this.klok()).toISOString();
    for (const a of doel) {
      const nieuw = na.get(a.id);
      const gelukt = !fouten.has(a.id) && nieuw?.stand === v.actie;
      if (!gelukt) nietGelukt.push(a.naam);
      this.o.audit.schrijf({
        tijd,
        wie,
        apparaat: a.id,
        actie: `verdieping ${naam}: alles ${v.actie}`,
        oud: standTekst(a),
        nieuw: standTekst(nieuw),
        gelukt,
        melding: gelukt ? null : `${a.naam} reageert niet${fouten.get(a.id) ? `: ${fouten.get(a.id)}` : ''}`,
      });
    }
    return {
      gelukt: nietGelukt.length === 0,
      apparaten: bedienbaar.map((a) => na.get(a.id) ?? a),
      melding: nietGelukt.length ? `Reageert niet: ${nietGelukt.join(', ')}` : null,
    };
  }

  /**
   * Setpoint van de Atag ONE instellen (alleen climate.set_temperature, alleen die entiteit,
   * 12–23 °C, stap 0,5, na bevestiging). Leest daarna het echte setpoint terug uit HA.
   */
  async cvInstellen(wie: string, v: CvInstelVerzoek): Promise<CvInstelUitkomst> {
    if (v.bevestigd !== true) throw new BedienFout(400, 'Bevestig eerst de nieuwe temperatuur.');
    this.controleer(wie);
    const entiteit = await this.o.cvEntiteit?.();
    const aanroep = cvServiceVoor(entiteit ?? '', entiteit, v.doelC);
    if ('fout' in aanroep) throw new BedienFout(entiteit ? 400 : 404, aanroep.fout);
    const setpoint = async () => {
      const st = (await this.o.lezer.states()).find((s) => s.entity_id === aanroep.entityId);
      if (!st || st.state === 'unavailable' || st.state === 'unknown') return { beschikbaar: false, doelC: null };
      const t = st.attributes.temperature;
      return { beschikbaar: true, doelC: typeof t === 'number' ? t : null };
    };
    const voor = await setpoint();
    if (!voor.beschikbaar) throw new BedienFout(409, 'De Atag-thermostaat is niet beschikbaar.');

    let fout: string | null = null;
    try {
      await this.o.schakelaar.schakel(aanroep);
    } catch (err) {
      fout = (err as Error).message;
    }
    let na = voor;
    if (!fout) {
      const slaap = this.o.slaap ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
      const stap = this.o.stapMs ?? 500;
      // De Atag reageert trager dan een lamp: tot ±10 s.
      const pogingen = Math.max(1, Math.ceil((this.o.cvWachtMs ?? 10_000) / stap));
      for (let i = 0; i < pogingen; i++) {
        await slaap(stap);
        na = await setpoint();
        if (na.doelC === v.doelC) break;
      }
    }
    const gelukt = !fout && na.doelC === v.doelC;
    const graden = (c: number | null) => (c === null ? 'onbekend' : `${c.toLocaleString('nl-NL', { minimumFractionDigits: 1 })} °C`);
    const melding = gelukt ? null : `Atag ONE reageert niet${fout ? `: ${fout}` : ''}`;
    this.o.audit.schrijf({
      tijd: new Date(this.klok()).toISOString(),
      wie,
      apparaat: aanroep.entityId,
      actie: `setpoint ${v.doelC}`,
      oud: graden(voor.doelC),
      nieuw: graden(na.doelC),
      gelukt,
      melding,
    });
    return { gelukt, doelC: na.doelC, vorigeDoelC: voor.doelC, melding };
  }

  // ------------------------------------------------------------------ intern

  private klok(): number {
    return this.o.nu?.() ?? Date.now();
  }

  private controleer(wie: string): void {
    if (this.o.uit) throw new BedienFout(503, 'Bedienen staat uit (BEDIENEN_UIT).');
    const nu = this.klok();
    const max = this.o.maxPerMinuut ?? 20;
    const recent = (this.acties.get(wie) ?? []).filter((t) => t > nu - 60_000);
    if (recent.length >= max) throw new BedienFout(429, `Te veel acties: maximaal ${max} per minuut. Wacht even.`);
    recent.push(nu);
    this.acties.set(wie, recent);
  }

  private async ruimtes() {
    const lezer = this.o.lezer;
    if (!lezer.registers) throw new BedienFout(503, 'De gebieden van Home Assistant zijn niet beschikbaar.');
    const [states, reg] = await Promise.all([lezer.states(), lezer.registers() as Promise<HaRegisters>]);
    return apparatenPerGebied(states, reg, this.o.huis);
  }

  private async apparaten(): Promise<Map<string, Apparaat>> {
    return new Map((await this.ruimtes()).flatMap((r) => r.apparaten.map((a) => [a.id, a] as const)));
  }

  /** Leest de stand opnieuw tot de voorwaarde klopt of de tijd om is; geeft de laatste stand. */
  private async wachtOp(klaar: (m: Map<string, Apparaat>) => boolean): Promise<Map<string, Apparaat>> {
    const slaap = this.o.slaap ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
    const stap = this.o.stapMs ?? 500;
    const pogingen = Math.max(1, Math.ceil((this.o.wachtMs ?? 4000) / stap));
    let m = new Map<string, Apparaat>();
    for (let i = 0; i < pogingen; i++) {
      await slaap(stap);
      m = await this.apparaten();
      if (klaar(m)) break;
    }
    return m;
  }
}
