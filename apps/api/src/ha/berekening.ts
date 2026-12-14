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

/** Energie per uur van vandaag uit de uurstatistieken (type change), zoals het Energie-dashboard. */
export function energiePerUur(
  statistiek: Record<string, HaStatistiekPunt[]>,
  ids: { zon: string[]; afname: string[]; terug: string[] },
): Map<number, UurEnergie> {
  const zon = somPerUur(statistiek, ids.zon);
  const afname = somPerUur(statistiek, ids.afname);
  const terug = somPerUur(statistiek, ids.terug);
  const uren = new Set([...zon.keys(), ...afname.keys(), ...terug.keys()]);
  const uit = new Map<number, UurEnergie>();
  for (const uur of [...uren].sort((a, b) => a - b)) {
    uit.set(uur, { opwek: zon.get(uur) ?? 0, afname: afname.get(uur) ?? 0, terug: terug.get(uur) ?? 0 });
  }
  return uit;
}

/**
 * Energie per uurpunt over meerdere dagen: per begin van het uur (ms) opwek, afname en terug.
 * Voor week, maand en jaar (energiePerUur voegt alles samen per uur van de dag).
 */
export function energiePerUurpunt(
  statistiek: Record<string, HaStatistiekPunt[]>,
  ids: { zon: string[]; afname: string[]; terug: string[] },
): Map<number, UurEnergie> {
  const uit = new Map<number, UurEnergie>();
  const tel = (lijst: string[], veld: keyof UurEnergie) => {
    for (const id of lijst) {
      for (const p of statistiek[id] ?? []) {
        if (p.change == null) continue;
        const t = puntStart(p.start).getTime();
        const u = uit.get(t) ?? { opwek: 0, afname: 0, terug: 0 };
        u[veld] += p.change;
        uit.set(t, u);
      }
    }
  };
  tel(ids.zon, 'opwek');
  tel(ids.afname, 'afname');
  tel(ids.terug, 'terug');
  return uit;
}

/** Zelf verbruikte zonnestroom in een uur: wat er is opgewekt en niet teruggeleverd. */
export function zelf(u: UurEnergie): number {
  return Math.max(0, u.opwek - u.terug);
}

function rond(n: number, decimalen = 2): number {
  const f = 10 ** decimalen;
  return Math.round(n * f) / f;
}

/**
 * Totalen van vandaag, zoals het Energie-dashboard van HA:
 * verbruik huis = van het net + zon − teruggeleverd; zelfverbruik = (zon − terug) / zon;
 * zelfvoorzienend = (zon − terug) / verbruik huis. De besparing telt per uur en Eneco-tijdvak.
 */
export function vandaagUitUren(uren: Iterable<[number, UurEnergie]>): EnergieVandaag {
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
  const zelfTotaal = Math.max(0, opgewekt - terug);
  const verbruikt = afname + zelfTotaal;
  return {
    opgewektKwh: rond(opgewekt),
    verbruiktKwh: rond(verbruikt),
    teruggeleverdKwh: rond(terug),
    vanNetKwh: rond(afname),
    zelfverbruikProcent: opgewekt > 0 ? Math.round((zelfTotaal / opgewekt) * 100) : null,
    zelfvoorzienendProcent: verbruikt > 0 ? Math.round((zelfTotaal / verbruikt) * 100) : null,
    zelfVerbruiktKwh: { voordeel: rond(zv.voordeel), standaard: rond(zv.standaard) },
  };
}

/**
 * Uren voor de grafieken: van 00:00 tot en met het huidige uur. Een uur dat HA nog niet
 * heeft samengevat (het lopende uur) heeft 0. Met een verwachting (Forecast.Solar) lopen de
 * uren door tot het laatste uur met verwachte opwek; komende uren hebben dan alleen de
 * verwachting. Zonder verwachting is die null (niet 0).
 */
export function urenVoorGrafiek(
  uren: Map<number, UurEnergie>,
  huidigUur: number,
  verwacht: Map<number, number> | null = null,
): EnergieUur[] {
  const laatsteZon = verwacht ? Math.max(-1, ...[...verwacht].filter(([, k]) => k > 0).map(([u]) => u)) : -1;
  const uit: EnergieUur[] = [];
  for (let uur = 0; uur <= Math.max(huidigUur, laatsteZon); uur++) {
    const u = uren.get(uur);
    const verleden = uur <= huidigUur;
    uit.push({
      uur,
      opgewektKwh: verleden ? rond(u?.opwek ?? 0) : null,
      verbruiktKwh: verleden ? (u ? rond(zelf(u) + u.afname) : 0) : null,
      verwachtKwh: verwacht ? (verwacht.get(uur) ?? 0) : null,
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
