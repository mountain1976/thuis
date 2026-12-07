/**
 * Gegevens voor het scherm Energie (website: Energie.dc.html, telefoon: App-Energie.dc.html).
 * Vermogens in watt, energie in kWh. `null` = geen meting of apparaat niet aanwezig.
 */

import type { HuisStand } from './huis.js';
import type { DataBron, KamerId, StroomNu } from './overzicht.js';
import { TARIEVEN, teruglevertarief } from './tarieven.js';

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
  uur: number;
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
  stroom: StroomNu;
  /** Per airco; leeg zolang er geen airco's zijn. */
  aircos: AircoNu[];
  gasM3PerUur: number | null;
  /** Wat de zonnesturing nu overweegt, bijv. "slaapkamer start bij nog 700 W extra". */
  zonnesturing: string | null;
  vandaag: EnergieVandaag;
  verwachtTotaalKwh: number | null;
  perUur: EnergieUur[];
  zonBestemming: ZonBestemming;
  perMaand: { jaar: number; maanden: MaandOpbrengst[] };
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
