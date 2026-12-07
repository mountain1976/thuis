/** Gegevens voor het scherm Klimaat (telefoon: App-Woonkamer.dc.html). */

import type { DataBron, KamerId } from './overzicht.js';
import type { CvKetel } from './cv.js';
import type { Binnenklimaat } from './lucht.js';
import type { Regelaarinstellingen } from './zonnesturing.js';

export type AircoModus = 'warm' | 'koel' | 'auto' | 'uit';

export interface AircoDetail {
  kamer: KamerId;
  /** Bijv. "Airco woonkamer". */
  naam: string;
  /** Bijv. "Daikin Perfera FTXM35R". */
  model: string;
  modus: AircoModus;
  doelC: number | null;
  /** Temperatuur in de kamer (Netatmo). */
  nuC: number | null;
  vochtigheidProcent: number | null;
  vermogenW: number | null;
  /** Bijv. "Verwarmt op zon". */
  status: string;
  zonnesturingAan: boolean;
  /** Waarom de airco aan of uit staat. */
  waarom: string;
  /** Tot wanneer iemand de zonnesturing heeft overruled (ISO 8601), of null. */
  overruledTot: string | null;
  /** Opmerking over de koppeling, bijv. de limieten van Onecta. */
  koppeling: string | null;
}

export interface Klimaat {
  bron: DataBron;
  tijd: string;
  /** Leeg zolang er geen airco's zijn. */
  aircos: AircoDetail[];
  /** Kamers met hun temperatuur, ook zonder airco. */
  kamers: { kamer: KamerId; naam: string; nuC: number | null; vochtigheidProcent: number | null }[];
  regels: Regelaarinstellingen;
  /** True zolang de regelaar alleen rekent en logt. */
  schaduwmodus: boolean;
  /** Temperatuur, CO2 en luchtvochtigheid per kamer, en buiten (Netatmo, weer). */
  lucht: Binnenklimaat;
  /** Cv-ketel (Atag ONE), alleen lezen; null = geen thermostaat in HA. */
  cv: CvKetel | null;
}
