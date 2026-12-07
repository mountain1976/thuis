import { DOUCHE, TIJDZONE, gasEuro, type DoucheSchatting, type GasMeterFrequentie, type GasPeriode } from '@thuis/shared';
import type { HaHistorieStand, HaStatistiekPunt } from './client.js';
import { nlDelen, nlMoment, puntStart } from './tijd.js';

/**
 * Gasverbruik uit de P1-gasmeter, alleen lezen: per uur/dag/week/maand uit de
 * HA-statistieken, hoe vaak de meter een stand doorgeeft, en een voorzichtige
 * schatting van lange douches (alleen als de meter elke paar minuten bijwerkt).
 */

const MIN = 60_000;
const rond = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;

/** Hoe vaak de gasmeter een nieuwe stand geeft: mediaan van de tussenpozen tijdens verbruik. */
export function meterFrequentie(hist: HaHistorieStand[]): { frequentie: GasMeterFrequentie; mediaanMinuten: number | null; standen24u: number } {
  const standen = hist.filter((h) => Number.isFinite(Number(h.state)));
  const pozen: number[] = [];
  for (let i = 1; i < standen.length; i++) {
    if (Number(standen[i]!.state) === Number(standen[i - 1]!.state)) continue;
    const min = (standen[i]!.tijd - standen[i - 1]!.tijd) / MIN;
    // Lange stiltes (geen verbruik) zeggen niets over hoe vaak de meter meldt.
    if (min > 0 && min <= 90) pozen.push(min);
  }
  if (pozen.length < 4) return { frequentie: 'onbekend', mediaanMinuten: null, standen24u: standen.length };
  pozen.sort((a, b) => a - b);
  const mediaan = rond(pozen[Math.floor(pozen.length / 2)]!, 1);
  return { frequentie: mediaan <= DOUCHE.maxGatMinuten ? 'per-paar-minuten' : 'per-uur', mediaanMinuten: mediaan, standen24u: standen.length };
}

/** Verwarmde de cv (hvac_action heating) op enig moment in [van, tot]? */
function cvVerwarmt(cv: HaHistorieStand[], van: number, tot: number): boolean {
  for (let i = 0; i < cv.length; i++) {
    const begin = cv[i]!.tijd;
    const eind = cv[i + 1]?.tijd ?? Infinity;
    if (eind > van && begin < tot && cv[i]!.attributes.hvac_action === 'heating') return true;
  }
  return false;
}

/**
 * Schat lange douches: aaneengesloten stukken waarin het gasverbruik minstens
 * DOUCHE.minM3PerUur is, samen minstens DOUCHE.minMinuten lang, terwijl de cv de kamer
 * niet verwarmt. Een schatting, geen feit.
 */
export function schatDouches(gas: HaHistorieStand[], cv: HaHistorieStand[], vanaf: Date, nu: Date): DoucheSchatting[] {
  const standen = gas
    .map((h) => ({ tijd: h.tijd, m3: Number(h.state) }))
    .filter((p) => Number.isFinite(p.m3) && p.tijd <= nu.getTime());
  const uit: DoucheSchatting[] = [];
  let stuk: { van: number; tot: number; m3: number } | null = null;
  const sluit = () => {
    if (stuk && (stuk.tot - stuk.van) / MIN >= DOUCHE.minMinuten) {
      uit.push({
        van: new Date(stuk.van).toISOString(),
        tot: new Date(stuk.tot).toISOString(),
        minuten: Math.round((stuk.tot - stuk.van) / MIN),
        m3: rond(stuk.m3),
        euro: gasEuro(stuk.m3),
      });
    }
    stuk = null;
  };
  for (let i = 1; i < standen.length; i++) {
    const a = standen[i - 1]!;
    const b = standen[i]!;
    if (b.tijd <= vanaf.getTime()) continue;
    const min = (b.tijd - a.tijd) / MIN;
    const dm3 = b.m3 - a.m3;
    const hoog = min > 0 && min <= DOUCHE.maxGatMinuten && dm3 / (min / 60) >= DOUCHE.minM3PerUur && !cvVerwarmt(cv, a.tijd, b.tijd);
    if (!hoog) {
      sluit();
      continue;
    }
    if (stuk && (stuk as { tot: number }).tot === a.tijd) {
      stuk.tot = b.tijd;
      stuk.m3 += dm3;
    } else {
      sluit();
      stuk = { van: a.tijd, tot: b.tijd, m3: dm3 };
    }
  }
  sluit();
  return uit;
}

const dagLabel = new Intl.DateTimeFormat('nl-NL', { timeZone: TIJDZONE, weekday: 'short', day: 'numeric', month: 'short' });
const maandLabel = new Intl.DateTimeFormat('nl-NL', { timeZone: TIJDZONE, month: 'short' });

/** ISO-weeknummer van een datum (jaar, maand, dag). */
export function weeknummer(jaar: number, maand: number, dag: number): number {
  const d = new Date(Date.UTC(jaar, maand - 1, dag));
  const wd = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - wd);
  const jan1 = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d.getTime() - jan1.getTime()) / 86_400_000 + 1) / 7);
}

/** Begin van de periodes: 14 dagen, 12 weken (vanaf maandag), 12 maanden. */
export function periodeStarts(nu: Date): { dag: Date; week: Date; maand: Date } {
  const d = nlDelen(nu);
  const weekdag = (new Date(Date.UTC(d.jaar, d.maand - 1, d.dag)).getUTCDay() + 6) % 7; // ma = 0
  return {
    dag: nlMoment(d.jaar, d.maand, d.dag - 13),
    week: nlMoment(d.jaar, d.maand, d.dag - weekdag - 11 * 7),
    maand: nlMoment(d.jaar, d.maand - 11, 1),
  };
}

/** Zet statistiekpunten (change) om naar periodes met een Nederlands label. */
export function periodes(punten: HaStatistiekPunt[] | undefined, soort: 'dag' | 'week' | 'maand'): GasPeriode[] {
  return (punten ?? []).map((p) => {
    const start = puntStart(p.start);
    // +12 uur: het begin in UTC kan op de vorige dag vallen.
    const midden = new Date(start.getTime() + 12 * 3_600_000);
    const d = nlDelen(midden);
    const label = soort === 'dag' ? dagLabel.format(midden) : soort === 'week' ? `wk ${weeknummer(d.jaar, d.maand, d.dag)}` : maandLabel.format(midden);
    return { start: start.toISOString(), label, m3: typeof p.change === 'number' ? rond(Math.max(0, p.change)) : null };
  });
}
