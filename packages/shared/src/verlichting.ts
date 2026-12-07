/**
 * Ruimtes en apparaten per Home Assistant-gebied (scherm Verlichting, alleen beheerders).
 * Verlichting verraadt of er iemand thuis is: niets hiervan hoort in de gastweergave.
 */

import type { DataBron } from './overzicht.js';
import type { Verdieping } from './huis.js';

export type ApparaatSoort = 'lamp' | 'stekker' | 'schakelaar' | 'scene' | 'overig';

export const SOORT_LABEL: Record<ApparaatSoort, string> = {
  lamp: 'Lamp',
  stekker: 'Slimme stekker',
  schakelaar: 'Schakelaar',
  scene: 'Scène',
  overig: 'Apparaat',
};

export type ApparaatStand = 'aan' | 'uit' | 'niet beschikbaar';

export interface Apparaat {
  /** Entity-id in Home Assistant, bijv. light.bank. */
  id: string;
  naam: string;
  soort: ApparaatSoort;
  /** Scènes hebben geen aan/uit: altijd null. */
  stand: ApparaatStand | null;
  /** Helderheid 0–100 % (alleen lampen die aan zijn en dimbaar). */
  helderheidProcent: number | null;
  /** Kleurtemperatuur in kelvin (als de lamp dat meldt en aan is). */
  kleurtemperatuurK: number | null;
  /** Stroomverbruik nu (W), van de vermogenssensor van hetzelfde apparaat (stekkers). */
  vermogenW: number | null;
}

export interface Ruimte {
  /** area_id in HA; null = apparaten zonder gebied. */
  gebied: string | null;
  naam: string;
  verdieping: Verdieping | null;
  apparaten: Apparaat[];
}

export interface Verlichting {
  bron: DataBron;
  tijd: string;
  ruimtes: Ruimte[];
}

/** Volgorde van de soorten op een kaart. */
export const SOORT_VOLGORDE: ApparaatSoort[] = ['lamp', 'stekker', 'schakelaar', 'overig', 'scene'];
