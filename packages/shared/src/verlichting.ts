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
  /** Mag vanuit de app bediend worden (opt-in in huis.json; standaard alleen lampen en scènes). */
  bedienbaar: boolean;
  /** Lamp met helderheid. */
  dimbaar: boolean;
  /** Kleurtemperatuur instelbaar tussen [min, max] kelvin; null = niet. */
  kleurtemperatuurBereikK: [number, number] | null;
}

export interface Ruimte {
  /** area_id in HA; null = apparaten zonder gebied. */
  gebied: string | null;
  naam: string;
  verdieping: Verdieping | null;
  apparaten: Apparaat[];
}

/** aan = bedienen kan; uit = BEDIENEN_UIT staat aan; niet-gekoppeld = voorbeelddata. */
export type BedienenStatus = 'aan' | 'uit' | 'niet-gekoppeld';

export interface Verlichting {
  bron: DataBron;
  tijd: string;
  bedienen: BedienenStatus;
  ruimtes: Ruimte[];
}

/**
 * Wat de browser mag sturen: alleen een apparaat en een actie. De API kiest zelf de
 * HA-service, controleert de whitelist en de opt-in.
 */
export type BedienActie = 'aan' | 'uit' | 'helderheid' | 'kleurtemperatuur' | 'activeer';

export interface BedienVerzoek {
  apparaat: string;
  actie: BedienActie;
  /** Helderheid 1–100 (%) of kleurtemperatuur (K). */
  waarde?: number;
}

export interface RuimteUitVerzoek {
  gebied: string;
  /** Moet true zijn: de app vraagt eerst om bevestiging. */
  bevestigd: boolean;
}

/** Antwoord na een actie: de echte stand uit HA, niet de verwachte. */
export interface BedienUitkomst {
  gelukt: boolean;
  apparaten: Apparaat[];
  /** Nederlandse melding bij mislukken, bijv. "Lamp bank reageert niet". */
  melding: string | null;
}

/** Volgorde van de soorten op een kaart. */
export const SOORT_VOLGORDE: ApparaatSoort[] = ['lamp', 'stekker', 'schakelaar', 'overig', 'scene'];
