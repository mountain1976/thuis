/**
 * Luchtkwaliteit per kamer (Netatmo): CO2 en luchtvochtigheid, met drempels en labels.
 * De drempels staan in apps/api/huis.json ("lucht"); hier de standaard en de rekenregels.
 */

import type { KamerId, Weer } from './overzicht.js';

export interface LuchtGrenzen {
  co2: {
    /** Begin en eind van de balk (ppm). */
    schaalMin: number;
    schaalMax: number;
    /** Tot hier "Uitstekend". */
    uitstekendTot: number;
    /** Tot hier "Let op"; daarboven "Ventileren". */
    letOpTot: number;
  };
  vocht: {
    /** Comfortband (%): daaronder "Te droog", daarboven "Te vochtig". */
    comfortMin: number;
    comfortMax: number;
  };
}

export const LUCHT_STANDAARD: LuchtGrenzen = {
  co2: { schaalMin: 400, schaalMax: 2000, uitstekendTot: 1000, letOpTot: 1400 },
  vocht: { comfortMin: 40, comfortMax: 60 },
};

export type Co2Niveau = 'uitstekend' | 'let-op' | 'ventileren';
export type VochtNiveau = 'droog' | 'goed' | 'vochtig';

export const CO2_LABEL: Record<Co2Niveau, string> = { uitstekend: 'Uitstekend', 'let-op': 'Let op', ventileren: 'Ventileren' };
export const VOCHT_LABEL: Record<VochtNiveau, string> = { droog: 'Te droog', goed: 'Goed', vochtig: 'Te vochtig' };

export function co2Niveau(ppm: number, g: LuchtGrenzen = LUCHT_STANDAARD): Co2Niveau {
  if (ppm <= g.co2.uitstekendTot) return 'uitstekend';
  if (ppm <= g.co2.letOpTot) return 'let-op';
  return 'ventileren';
}

export function vochtNiveau(procent: number, g: LuchtGrenzen = LUCHT_STANDAARD): VochtNiveau {
  if (procent < g.vocht.comfortMin) return 'droog';
  if (procent > g.vocht.comfortMax) return 'vochtig';
  return 'goed';
}

/** Plaats van de marker op de CO2-balk, 0–100 % (begrensd). 823 ppm → 26,4 %. */
export function co2Positie(ppm: number, g: LuchtGrenzen = LUCHT_STANDAARD): number {
  const p = ((ppm - g.co2.schaalMin) / (g.co2.schaalMax - g.co2.schaalMin)) * 100;
  return Math.min(100, Math.max(0, Math.round(p * 10) / 10));
}

/** Plaats op de vochtbalk (0–100 %). */
export function vochtPositie(procent: number): number {
  return Math.min(100, Math.max(0, procent));
}

/** Zin bij "Ventileren", bijv. "CO2 in de slaapkamer is 1.500 ppm – open een raam." */
export function ventilerenZin(kamerNaam: string, ppm: number): string {
  return `CO2 in de ${kamerNaam.toLowerCase()} is ${Math.round(ppm).toLocaleString('nl-NL')} ppm – open een raam.`;
}

export interface LuchtUur {
  /** Begin van het uur (ISO 8601). */
  tijd: string;
  temperatuurC: number | null;
  co2Ppm: number | null;
  vochtigheidProcent: number | null;
}

export interface KamerLucht {
  kamer: KamerId;
  naam: string;
  /** null = geen meting (nooit 0). */
  temperatuurC: number | null;
  co2Ppm: number | null;
  vochtigheidProcent: number | null;
  /** De afgelopen 24 uur, gemiddelde per uur (HA-statistieken), oud → nieuw. */
  historie: LuchtUur[];
}

export interface Binnenklimaat {
  /** Buiten: temperatuur en weer (weather.thuis). */
  buiten: Pick<Weer, 'buitenC' | 'omschrijving' | 'icoon'>;
  kamers: KamerLucht[];
  grenzen: LuchtGrenzen;
}
