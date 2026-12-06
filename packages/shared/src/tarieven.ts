/**
 * Energietarieven: Eneco VoordeelMomenten, vast contract.
 * Bron: docs/design/README.md ("Energie en tarieven").
 *
 * Let op: de tarieftellers van de slimme meter (tarief 1 en 2) vallen NIET samen met
 * de Eneco-tijdvakken. Reken kosten en besparing per uur uit met `tijdvakVoor`.
 */

export type Tijdvak = 'standaard' | 'voordeel';

/** Tijdzone waarin de Eneco-tijdvakken gelden. */
export const TIJDZONE = 'Europe/Amsterdam';

/** Einde van de salderingsregeling; vanaf dit moment gelden de nieuwe teruglevertarieven. */
export const EINDE_SALDERING = '2027-01-01';

/** Bedragen in euro, inclusief belastingen. */
export const TARIEVEN = {
  /** Per kWh, 05:00–10:00 en 17:00–22:00. */
  standaardPerKwh: 0.29138,
  /** Per kWh, 10:00–17:00 en 22:00–05:00. */
  voordeelPerKwh: 0.23722,
  /** Per m³ gas. */
  gasPerM3: 1.40113,
  teruglevering: {
    /** Tot en met 31-12-2026. */
    totEindeSaldering: { vergoedingPerKwh: 0.15088, kostenPerKwh: 0.14088 },
    /** Vanaf 1-1-2027. */
    vanafEindeSaldering: { vergoedingPerKwh: 0.0746, kostenPerKwh: 0.04505 },
  },
} as const;

/** Standaardtarief geldt van 05:00 tot 10:00 en van 17:00 tot 22:00 (lokale tijd). */
export function tijdvakVoorUur(uur: number): Tijdvak {
  if (!Number.isInteger(uur) || uur < 0 || uur > 23) {
    throw new RangeError(`Ongeldig uur: ${uur}`);
  }
  return (uur >= 5 && uur < 10) || (uur >= 17 && uur < 22) ? 'standaard' : 'voordeel';
}

const uurFormatter = new Intl.DateTimeFormat('nl-NL', { timeZone: TIJDZONE, hour: 'numeric', hourCycle: 'h23' });
const datumFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: TIJDZONE, year: 'numeric', month: '2-digit', day: '2-digit' });

/** Uur (0–23) van een moment in Nederlandse tijd. */
export function uurInNederland(moment: Date): number {
  return Number(uurFormatter.format(moment));
}

/** Tijdvak van een moment, in Nederlandse tijd. */
export function tijdvakVoor(moment: Date): Tijdvak {
  return tijdvakVoorUur(uurInNederland(moment));
}

/** Leveringstarief per kWh op een moment. */
export function stroomprijsPerKwh(moment: Date): number {
  return tijdvakVoor(moment) === 'standaard' ? TARIEVEN.standaardPerKwh : TARIEVEN.voordeelPerKwh;
}

/** Terugleververgoeding en -kosten per kWh die op een moment gelden. */
export function teruglevertarief(moment: Date): { vergoedingPerKwh: number; kostenPerKwh: number } {
  // en-CA geeft JJJJ-MM-DD, dus een stringvergelijking volstaat.
  return datumFormatter.format(moment) >= EINDE_SALDERING
    ? TARIEVEN.teruglevering.vanafEindeSaldering
    : TARIEVEN.teruglevering.totEindeSaldering;
}
