import type { Apparaat, BedienActie, BedienUitkomst, BedienVerzoek, RuimteUitVerzoek } from '@thuis/shared';
import type { HaLezer, HaRegisters } from '../ha/client.js';
import { apparatenPerGebied } from '../ha/ruimtes.js';
import type { HuisConfig } from '../huis.js';
import type { Auditlog } from './audit.js';
import type { Schakelaar } from './schakelclient.js';
import { serviceVoor } from './whitelist.js';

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
  /** Hoe lang we wachten tot HA de nieuwe stand meldt (ms). */
  wachtMs?: number;
  stapMs?: number;
  nu?: () => number;
  slaap?: (ms: number) => Promise<void>;
}

/** Korte beschrijving van de stand voor het auditlog, bijv. "aan 60% 2700 K". */
export function standTekst(a: Apparaat | undefined): string {
  if (!a) return 'onbekend';
  if (a.soort === 'scene') return 'scène';
  const delen = [a.stand ?? 'onbekend'];
  if (a.helderheidProcent !== null) delen.push(`${a.helderheidProcent}%`);
  if (a.kleurtemperatuurK !== null) delen.push(`${a.kleurtemperatuurK} K`);
  return delen.join(' ');
}

function bereikt(a: Apparaat | undefined, actie: BedienActie, waarde: number | undefined): boolean {
  if (!a) return false;
  switch (actie) {
    case 'activeer':
      return true;
    case 'aan':
      return a.stand === 'aan';
    case 'uit':
      return a.stand === 'uit';
    case 'helderheid':
      return a.stand === 'aan' && (a.helderheidProcent === null || Math.abs(a.helderheidProcent - (waarde ?? 0)) <= 3);
    case 'kleurtemperatuur':
      return a.stand === 'aan' && (a.kleurtemperatuurK === null || Math.abs(a.kleurtemperatuurK - (waarde ?? 0)) <= 150);
  }
}

const SOORT_NAAM: Record<string, string> = { lamp: 'Lamp', stekker: 'Stekker', schakelaar: 'Schakelaar', scene: 'Scène' };

/**
 * Bedienen van lampen, stekkers, schakelaars en scènes, alleen voor beheerders.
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
    const aanroep = serviceVoor(a.id, v.actie, v.waarde, a.kleurtemperatuurBereikK);
    if ('fout' in aanroep) throw new BedienFout(400, aanroep.fout);

    const actie = v.waarde === undefined ? v.actie : `${v.actie} ${v.waarde}`;
    let fout: string | null = null;
    try {
      await this.o.schakelaar.schakel(aanroep);
    } catch (err) {
      fout = (err as Error).message;
    }
    const na = fout ? await this.apparaten() : await this.wachtOp((m) => bereikt(m.get(a.id), v.actie, v.waarde));
    const nieuw = na.get(a.id);
    const gelukt = !fout && bereikt(nieuw, v.actie, v.waarde);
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
    const doel = ruimte.apparaten.filter((a) => a.soort !== 'scene' && a.bedienbaar && a.stand === 'aan');
    const fouten = new Map<string, string>();
    for (const a of doel) {
      const aanroep = serviceVoor(a.id, 'uit', undefined, null);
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
