/** Gasverbruik (P1-gasmeter), alleen lezen. Scherm Energie, alleen beheerders. */

import type { DataBron } from './overzicht.js';
import type { EnergiePeriode } from './energie.js';
import { TARIEVEN } from './tarieven.js';

/** Hoe vaak de gasmeter een nieuwe stand doorgeeft (gemeten uit de HA-geschiedenis). */
export type GasMeterFrequentie = 'per-paar-minuten' | 'per-uur' | 'onbekend';

export interface GasPeriode {
  /** Begin van de periode (ISO 8601). */
  start: string;
  /** Bijv. "ma 7 dec", "wk 50", "dec". */
  label: string;
  m3: number | null;
}

export interface GasUur {
  uur: number;
  m3: number | null;
}

/** Een geschatte lange douche: gas-piek terwijl de cv de kamer niet verwarmt. */
export interface DoucheSchatting {
  van: string;
  tot: string;
  minuten: number;
  m3: number;
  euro: number;
}

export interface Gas {
  bron: DataBron;
  tijd: string;
  /** Getoonde dag: `vandaag`, `perUur`, `pieken` en `douches` gaan over die dag. */
  periode: EnergiePeriode;
  /** Die dag als YYYY-MM-DD (Nederlandse tijd). */
  dag: string;
  /** De gebruikte gassensor, of null als er geen is. */
  sensor: string | null;
  /** Totaal van de getoonde dag (vandaag of gisteren). */
  vandaag: { m3: number | null; euro: number | null };
  /** Bij week/maand/jaar: per dag (week, maand) of per maand (jaar); delen die nog komen: null. */
  perPeriode?: { label: string; m3: number | null }[];
  /** Per uur van de getoonde dag: vandaag 00:00 t/m het huidige uur, gisteren 0–23. */
  perUur: GasUur[];
  perDag: GasPeriode[];
  perWeek: GasPeriode[];
  perMaand: GasPeriode[];
  /** Hoogste uren van vandaag (m³ > 0), hoogste eerst, hooguit 3. */
  pieken: GasUur[];
  meter: {
    frequentie: GasMeterFrequentie;
    /** Mediaan van de tijd tussen twee nieuwe standen (min), tijdens verbruik. */
    mediaanMinuten: number | null;
    /** Aantal nieuwe standen in de laatste 24 uur. */
    standen24u: number;
  };
  /**
   * Geschatte lange douches vandaag. null = geen schatting mogelijk (meter geeft alleen
   * per uur een stand, of de cv-gegevens ontbreken); zie doucheUitleg.
   */
  douches: DoucheSchatting[] | null;
  /** Uitleg bij de schatting, of waarom er geen schatting is. */
  doucheUitleg: string;
}

/** Drempels voor de douche-schatting. */
export const DOUCHE = {
  /** Gasverbruik minstens zo hoog (m³ per uur) … */
  minM3PerUur: 0.6,
  /** … minstens zo lang aaneen (minuten) … */
  minMinuten: 10,
  /** … terwijl de cv de kamer niet verwarmt. Tussen twee standen hooguit zo lang (min). */
  maxGatMinuten: 15,
} as const;

export function gasEuro(m3: number): number {
  return Math.round(m3 * TARIEVEN.gasPerM3 * 100) / 100;
}

const dagNl = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Amsterdam', year: 'numeric', month: '2-digit', day: '2-digit' });

export function voorbeeldGas(nu: Date, periode: EnergiePeriode = 'vandaag'): Gas {
  if (periode === 'week' || periode === 'maand' || periode === 'jaar') {
    const basis = voorbeeldGas(nu, 'gisteren');
    const d = new Date(nu);
    const labels =
      periode === 'jaar'
        ? ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec']
        : periode === 'maand'
          ? Array.from({ length: new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate() }, (_, i) => String(i + 1))
          : ['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo'];
    const huidig = periode === 'jaar' ? d.getMonth() : periode === 'maand' ? d.getDate() - 1 : (d.getDay() + 6) % 7;
    const jaarM3 = [140, 125, 98, 61, 30, 18, 15, 16, 24, 55, 96, 74];
    const perPeriode = labels.map((label, i) => ({
      label,
      m3: i > huidig ? null : periode === 'jaar' ? jaarM3[i]! : Math.round((2.4 + Math.sin(i * 1.3) * 0.7) * 100) / 100,
    }));
    const totaal = Math.round(perPeriode.reduce((a, p) => a + (p.m3 ?? 0), 0) * 100) / 100;
    return {
      ...basis,
      periode,
      vandaag: { m3: totaal, euro: gasEuro(totaal) },
      perUur: [],
      perPeriode,
      pieken: [],
      douches: null,
      doucheUitleg: 'De douche-schatting is er per dag: kies Vandaag of Gisteren.',
    };
  }
  const gisteren = periode === 'gisteren';
  const uur = Math.floor(nu.getTime() / 3_600_000) * 3_600_000;
  const verloop = [0, 0, 0, 0, 0, 0.12, 0.31, 0.42, 0.18, 0.05, 0.03, 0.02, 0.04, 0.03, 0.02, 0.05, 0.11, 0.22, 0.25, 0.2, 0.14, 0.08, 0.04, 0.01];
  const huidig = gisteren ? 23 : new Date(nu).getHours();
  // Gisteren iets anders dan vandaag, zodat het wisselen zichtbaar is.
  const perUur = verloop.slice(0, huidig + 1).map((m3, u) => ({ uur: u, m3: gisteren ? Math.round(m3 * 1.15 * 100) / 100 : m3 }));
  const vandaag = Math.round(perUur.reduce((s, u) => s + (u.m3 ?? 0), 0) * 100) / 100;
  const dag = (i: number) => new Date(uur - i * 86_400_000);
  return {
    bron: 'voorbeeld',
    tijd: nu.toISOString(),
    periode,
    dag: dagNl.format(gisteren ? new Date(nu.getTime() - 86_400_000) : nu),
    sensor: null,
    vandaag: { m3: vandaag, euro: gasEuro(vandaag) },
    perUur,
    perDag: Array.from({ length: 14 }, (_, i) => ({
      start: dag(13 - i).toISOString(),
      label: dag(13 - i).toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric' }),
      m3: Math.round((2.2 + Math.sin(i) * 0.6) * 10) / 10,
    })),
    perWeek: Array.from({ length: 12 }, (_, i) => ({ start: dag((11 - i) * 7).toISOString(), label: `wk ${39 + i}`, m3: Math.round((10 + i * 0.9) * 10) / 10 })),
    perMaand: ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'].map((label, i) => ({
      start: new Date(Date.UTC(2026, i, 1)).toISOString(),
      label,
      m3: [140, 125, 98, 61, 30, 18, 15, 16, 24, 55, 96, 74][i]!,
    })),
    pieken: [...perUur].filter((u) => (u.m3 ?? 0) > 0).sort((a, b) => (b.m3 ?? 0) - (a.m3 ?? 0)).slice(0, 3),
    meter: { frequentie: 'per-paar-minuten', mediaanMinuten: 5, standen24u: 96 },
    douches: [{ van: new Date(uur - 12 * 3_600_000).toISOString(), tot: new Date(uur - 12 * 3_600_000 + 18 * 60_000).toISOString(), minuten: 18, m3: 0.38, euro: gasEuro(0.38) }],
    doucheUitleg: 'Schatting: een gaspiek van minstens 10 minuten boven 0,6 m³/u terwijl de cv de kamer niet verwarmt. Dat is meestal warm tapwater, zoals een lange douche, maar het kan ook iets anders zijn.',
  };
}
