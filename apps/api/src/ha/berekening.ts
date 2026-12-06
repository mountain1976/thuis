import { tijdvakVoorUur, type EnergieUur, type EnergieVandaag } from '@thuis/shared';
import type { HaState, HaStatistiekPunt } from './client.js';
import { nlDelen, puntStart } from './tijd.js';

/** Getal uit een state; null bij unknown/unavailable. */
export function getal(state: HaState | undefined): number | null {
  if (!state) return null;
  const n = Number(state.state);
  return Number.isFinite(n) ? n : null;
}

/** Vermogen in W, ook als de sensor kW of MW meldt (DSMR meldt kW). */
export function watt(state: HaState | undefined): number | null {
  const n = getal(state);
  if (n === null) return null;
  const eenheid = String(state?.attributes.unit_of_measurement ?? 'W');
  if (eenheid === 'kW') return n * 1000;
  if (eenheid === 'MW') return n * 1_000_000;
  return n;
}

export interface UurEnergie {
  opwek: number;
  afname: number;
  terug: number;
}

/** Telt de 'change' van statistiekpunten op per uur (Nederlandse tijd). */
export function somPerUur(
  statistiek: Record<string, HaStatistiekPunt[]>,
  ids: string[],
): Map<number, number> {
  const uit = new Map<number, number>();
  for (const id of ids) {
    for (const p of statistiek[id] ?? []) {
      if (p.change == null) continue;
      const uur = nlDelen(puntStart(p.start)).uur;
      uit.set(uur, (uit.get(uur) ?? 0) + p.change);
    }
  }
  return uit;
}

/** Energie per uur van vandaag uit de 5-minuten- of uurstatistieken. */
export function energiePerUur(
  statistiek: Record<string, HaStatistiekPunt[]>,
  ids: { zon?: string; afname: string[]; terug: string[] },
): Map<number, UurEnergie> {
  const zon = somPerUur(statistiek, ids.zon ? [ids.zon] : []);
  const afname = somPerUur(statistiek, ids.afname);
  const terug = somPerUur(statistiek, ids.terug);
  const uren = new Set([...zon.keys(), ...afname.keys(), ...terug.keys()]);
  const uit = new Map<number, UurEnergie>();
  for (const uur of [...uren].sort((a, b) => a - b)) {
    uit.set(uur, { opwek: zon.get(uur) ?? 0, afname: afname.get(uur) ?? 0, terug: terug.get(uur) ?? 0 });
  }
  return uit;
}

/** Zelf verbruikte zonnestroom in een uur: wat er is opgewekt en niet teruggeleverd. */
function zelf(u: UurEnergie): number {
  return Math.max(0, u.opwek - u.terug);
}

function rond(n: number, decimalen = 2): number {
  const f = 10 ** decimalen;
  return Math.round(n * f) / f;
}

/** Totalen van vandaag, met de besparing per Eneco-tijdvak. */
export function vandaagUitUren(uren: Map<number, UurEnergie>): EnergieVandaag {
  let opgewekt = 0;
  let afname = 0;
  let terug = 0;
  const zv = { voordeel: 0, standaard: 0 };
  for (const [uur, u] of uren) {
    opgewekt += u.opwek;
    afname += u.afname;
    terug += u.terug;
    zv[tijdvakVoorUur(uur)] += zelf(u);
  }
  const zelfTotaal = zv.voordeel + zv.standaard;
  const verbruikt = zelfTotaal + afname;
  return {
    opgewektKwh: rond(opgewekt, 1),
    verbruiktKwh: rond(verbruikt, 1),
    teruggeleverdKwh: rond(terug, 1),
    vanNetKwh: rond(afname, 1),
    zelfverbruikProcent: opgewekt > 0 ? Math.round((zelfTotaal / opgewekt) * 100) : null,
    zelfvoorzienendProcent: verbruikt > 0 ? Math.round((zelfTotaal / verbruikt) * 100) : null,
    zelfVerbruiktKwh: { voordeel: rond(zv.voordeel), standaard: rond(zv.standaard) },
  };
}

/**
 * Uren voor de grafieken: van 6 tot 21 uur (of ruimer als er buiten die uren opwek was).
 * Uren na het huidige uur hebben nog geen waarden.
 */
export function urenVoorGrafiek(uren: Map<number, UurEnergie>, huidigUur: number): EnergieUur[] {
  const metOpwek = [...uren].filter(([, u]) => u.opwek > 0.005).map(([uur]) => uur);
  const van = Math.min(6, ...metOpwek);
  const tot = Math.max(21, ...metOpwek);
  const uit: EnergieUur[] = [];
  for (let uur = van; uur <= tot; uur++) {
    const u = uren.get(uur);
    const voorbij = uur <= huidigUur;
    uit.push({
      uur,
      opgewektKwh: voorbij ? rond(u?.opwek ?? 0) : null,
      verbruiktKwh: voorbij && u ? rond(zelf(u) + u.afname) : null,
      verwachtKwh: null,
    });
  }
  return uit;
}

/** Gemiddelde per uur (bijv. temperatuur) als reeks, oud → nieuw. */
export function reeks(punten: HaStatistiekPunt[] | undefined, laatste: number | null): number[] {
  const uit = (punten ?? []).map((p) => p.mean).filter((m): m is number => typeof m === 'number');
  if (laatste !== null) uit.push(laatste);
  return uit.map((n) => rond(n, 1));
}
