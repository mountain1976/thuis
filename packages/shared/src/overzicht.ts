/**
 * Gegevens voor het Overzicht (website: Main.dc.html, telefoon: App-Overzicht.dc.html)
 * en voor de zijbalk met weer en binnentemperatuur.
 *
 * Vermogens in watt, energie in kWh, temperaturen in °C. Opmaak gebeurt in de web-app.
 * `null` betekent: (nog) geen meting of apparaat niet aanwezig.
 */

/** Waar de gegevens vandaan komen: voorbeeldwaarden uit het ontwerp of live uit Home Assistant. */
export type DataBron = 'voorbeeld' | 'live';

export type WeerIcoon = 'zon' | 'half-bewolkt' | 'bewolkt' | 'regen' | 'sneeuw' | 'onweer' | 'mist' | 'nacht';

export interface WeerDag {
  /** Datum in Nederlandse tijd, JJJJ-MM-DD. */
  datum: string;
  maxC: number | null;
  minC: number | null;
}

export interface Weer {
  buitenC: number | null;
  /** Bijv. "Half bewolkt". */
  omschrijving: string;
  icoon: WeerIcoon;
  /** Verwachting voor vandaag. */
  maxC: number | null;
  minC: number | null;
  neerslagMm: number | null;
  /** De komende dagen (in het ontwerp drie). */
  verwachting: WeerDag[];
}

export type KamerId = 'woonkamer' | 'slaapkamer';

/** Wat het klimaat in een ruimte nu doet; bepaalt de kleur (oranje, blauw of neutraal). */
export type KlimaatModus = 'verwarmen' | 'koelen' | 'uit';

export interface Kamer {
  id: KamerId;
  naam: string;
  temperatuurC: number | null;
  vochtigheidProcent: number | null;
  co2Ppm: number | null;
  modus: KlimaatModus;
  /** Korte stand voor de zijbalk, bijv. "verwarmt" of "airco uit". */
  stand: string;
  /** Temperatuur van de laatste 24 uur, oud → nieuw, voor de sparkline. */
  verloop24u: number[];
}

export interface StroomNu {
  /** Opwek van de zonnepanelen. */
  zonW: number;
  /** Verbruik van het huis zonder de airco's. */
  huisW: number;
  /** Verbruik van de airco's samen; null zolang er geen airco's zijn. */
  aircoW: number | null;
  /** Naar het net (teruglevering). */
  terugleveringW: number;
  /** Van het net (afname). */
  afnameW: number;
}

export interface Vandaag {
  opgewektKwh: number;
  /** Deel van de opwek dat zelf is verbruikt, 0–100. */
  zelfverbruikProcent: number | null;
  /** Zelf verbruikt × het Eneco-tarief van dat uur. */
  bespaardEuro: number | null;
  /** Verwachte opwek voor de hele dag (Forecast.Solar); null zonder verwachting. */
  verwachtKwh: number | null;
}

export type KlimaatKaartId = 'woonkamer' | 'slaapkamer' | 'cv';

export interface KlimaatKaart {
  id: KlimaatKaartId;
  /** Bijv. "Woonkamer" of "Cv · Atag ONE". */
  titel: string;
  /** Status rechtsboven, bijv. "Verwarmt op zon". */
  status: string;
  /** Actief = oranje (verwarmen) of blauw (koelen) gemarkeerd. */
  modus: KlimaatModus;
  temperatuurC: number | null;
  doelC: number | null;
  /** Extra bij het doel, bijv. "(−1°)". */
  doelToelichting?: string;
  /** Waarom: de uitleg bij automatisch gedrag. */
  uitleg: string;
  /** Korte regel voor de telefoon, bijv. "Verwarmt op zon → 20°". */
  kort: string;
  /** Of het apparaat al bestaat en bediend kan worden (airco's zijn nog niet gekocht). */
  aanwezig: boolean;
}

export interface ZonUur {
  /** Uur van de dag, 0–23. */
  uur: number;
  /** Opgewekt in dit uur; null voor uren die nog moeten komen. */
  opgewektKwh: number | null;
  verwachtKwh: number | null;
}

export interface Paneel {
  /** Bijv. "Dak 1" of "Plat 2". */
  naam: string;
  vermogenW: number | null;
}

export interface LogRegel {
  /** ISO 8601. */
  tijd: string;
  tekst: string;
}

export type ZonnesturingStatus = 'actief' | 'schaduw' | 'gepauzeerd' | 'uit';

export interface ZonnesturingSamenvatting {
  status: ZonnesturingStatus;
  /** Bijv. "Zonnesturing actief" of "Zonnesturing in schaduwmodus". */
  tekst: string;
}

export interface Overzicht {
  bron: DataBron;
  /** Tijdstip van de gegevens, ISO 8601. */
  tijd: string;
  weer: Weer;
  kamers: Kamer[];
  stroom: StroomNu;
  vandaag: Vandaag;
  klimaat: KlimaatKaart[];
  zonPerUur: ZonUur[];
  panelen: Paneel[];
  logboek: LogRegel[];
  zonnesturing: ZonnesturingSamenvatting;
}

/** Verdeling van de zonnestroom over huis, airco en net, in procenten (samen 100). */
export function verdelingZon(stroom: StroomNu): { huis: number; airco: number; net: number } | null {
  const airco = stroom.aircoW ?? 0;
  const totaal = stroom.huisW + airco + stroom.terugleveringW;
  if (stroom.zonW <= 0 || totaal <= 0) return null;
  // Wat de zon niet dekt, komt van het net; reken alleen het zon-deel.
  const zonNaarHuis = Math.max(0, Math.min(stroom.huisW, stroom.zonW - stroom.terugleveringW - airco));
  const zonNaarAirco = Math.max(0, Math.min(airco, stroom.zonW - stroom.terugleveringW));
  const zon = zonNaarHuis + zonNaarAirco + stroom.terugleveringW;
  if (zon <= 0) return null;
  const huis = Math.round((zonNaarHuis / zon) * 100);
  const aircoP = Math.round((zonNaarAirco / zon) * 100);
  return { huis, airco: aircoP, net: 100 - huis - aircoP };
}
