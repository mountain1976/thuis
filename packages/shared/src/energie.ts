/**
 * Gegevens voor het scherm Energie (website: Energie.dc.html, telefoon: App-Energie.dc.html).
 * Vermogens in watt, energie in kWh. `null` = geen meting of apparaat niet aanwezig.
 */

import type { HuisStand } from './huis.js';
import type { DataBron, KamerId, StroomNu } from './overzicht.js';
import { TARIEVEN, teruglevertarief } from './tarieven.js';

/**
 * Welke periode het Energie-scherm toont (Nederlandse tijd):
 * - vandaag = de lopende dag tot nu (met verwachting);
 * - gisteren = de vorige kalenderdag, 00:00 tot 24:00;
 * - week = deze week, maandag 00:00 tot nu;
 * - maand = deze maand, de 1e 00:00 tot nu;
 * - jaar = dit jaar, 1 januari 00:00 tot nu.
 */
export type EnergiePeriode = 'vandaag' | 'gisteren' | 'week' | 'maand' | 'jaar';

export const ENERGIE_PERIODES: readonly EnergiePeriode[] = ['vandaag', 'gisteren', 'week', 'maand', 'jaar'];

/** Per uur (vandaag, gisteren), per dag (week, maand) of per maand (jaar). */
export type EnergieStap = 'uur' | 'dag' | 'maand';

export const PERIODE_INFO: Record<EnergiePeriode, { titel: string; klein: string; stap: EnergieStap }> = {
  vandaag: { titel: 'Vandaag', klein: 'vandaag', stap: 'uur' },
  gisteren: { titel: 'Gisteren', klein: 'gisteren', stap: 'uur' },
  week: { titel: 'Deze week', klein: 'deze week', stap: 'dag' },
  maand: { titel: 'Deze maand', klein: 'deze maand', stap: 'dag' },
  jaar: { titel: 'Dit jaar', klein: 'dit jaar', stap: 'maand' },
};

/** Vandaag of gisteren: één dag, per uur. */
export function isDagPeriode(p: EnergiePeriode): p is 'vandaag' | 'gisteren' {
  return p === 'vandaag' || p === 'gisteren';
}

export function isEnergiePeriode(x: unknown): x is EnergiePeriode {
  return typeof x === 'string' && (ENERGIE_PERIODES as readonly string[]).includes(x);
}

export interface AircoNu {
  kamer: KamerId;
  naam: string;
  vermogenW: number | null;
  /** Bijv. "wacht" als de zonnesturing nog wacht op restruimte. */
  stand: string;
}

export interface EnergieVandaag {
  opgewektKwh: number;
  verbruiktKwh: number;
  teruggeleverdKwh: number;
  vanNetKwh: number;
  /** Deel van de opwek dat zelf is verbruikt, 0–100. */
  zelfverbruikProcent: number | null;
  /** Deel van het verbruik dat uit eigen opwek kwam, 0–100. */
  zelfvoorzienendProcent: number | null;
  /** Zelf verbruikte zonnestroom, per Eneco-tijdvak (voor "bespaard"). */
  zelfVerbruiktKwh: { voordeel: number; standaard: number };
}

export interface EnergieUur {
  /** Uur 0–23; bij week/maand/jaar het volgnummer van de dag of maand. */
  uur: number;
  /** Label onder de staaf bij week/maand/jaar (bijv. "ma 7", "12", "jan"). */
  label?: string;
  /** null voor uren die nog moeten komen. */
  opgewektKwh: number | null;
  verbruiktKwh: number | null;
  verwachtKwh: number | null;
}

/** Waar de zonnestroom van vandaag heen ging. */
export interface ZonBestemming {
  aircoWoonkamerKwh: number | null;
  aircoSlaapkamerKwh: number | null;
  huisKwh: number;
  netKwh: number;
}

export interface MaandOpbrengst {
  /** 1–12. */
  maand: number;
  kwh: number | null;
}

export interface PaneelVandaag {
  naam: string;
  kwh: number | null;
}

export interface Energie {
  bron: DataBron;
  tijd: string;
  /** Getoonde dag; `vandaag`, `perUur`, `zonBestemming` en `panelenVandaag` gaan over die dag. */
  periode: EnergiePeriode;
  /** Die dag als YYYY-MM-DD (Nederlandse tijd); bij week/maand/jaar de eerste dag. */
  dag: string;
  /** Stap van de grafiek (`perUur`): uur, dag of maand. */
  stap?: EnergieStap;
  /** false = Home Assistant heeft voor die dag geen uurwaarden (nette lege staat, geen nullen). */
  heeftGegevens: boolean;
  stroom: StroomNu;
  /** Per airco; leeg zolang er geen airco's zijn. */
  aircos: AircoNu[];
  gasM3PerUur: number | null;
  /** Wat de zonnesturing nu overweegt, bijv. "slaapkamer start bij nog 700 W extra". */
  zonnesturing: string | null;
  /** Totalen van de getoonde periode (dag, week, maand of jaar tot nu). */
  vandaag: EnergieVandaag;
  verwachtTotaalKwh: number | null;
  perUur: EnergieUur[];
  zonBestemming: ZonBestemming;
  perMaand: { jaar: number; maanden: MaandOpbrengst[] };
  /** Alleen voor vandaag; leeg voor andere periodes (geen historie per paneel). */
  panelenVandaag: PaneelVandaag[];
  /** Ramen (licht per verdieping) en airco-balken in de huisillustratie. */
  huis: HuisStand;
}

/** Bespaard = zelf verbruikte zonnestroom × het Eneco-tarief van dat tijdvak. */
export function bespaardEuro(zelfVerbruikt: EnergieVandaag['zelfVerbruiktKwh']): number {
  return zelfVerbruikt.voordeel * TARIEVEN.voordeelPerKwh + zelfVerbruikt.standaard * TARIEVEN.standaardPerKwh;
}

/** Netto opbrengst per teruggeleverde kWh (vergoeding min kosten) op een moment. */
export function nettoTeruglevering(moment: Date): number {
  const t = teruglevertarief(moment);
  return t.vergoedingPerKwh - t.kostenPerKwh;
}
