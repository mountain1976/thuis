import type { HaState } from './client.js';

/**
 * Welke Home Assistant-entiteit waarvoor gebruikt wordt. Wordt automatisch gezocht
 * (Enphase Envoy, DSMR, Netatmo, weer) en kan per sleutel worden overschreven met
 * HA_ENTITEITEN (JSON) in .env. Zie GET /api/koppeling voor wat er gevonden is.
 */
export interface Entiteiten {
  /** Huidige opwek zonnepanelen (W). */
  zonVermogen?: string;
  /** Totale opwek (kWh, total_increasing), voor statistieken per uur/maand. */
  zonEnergie?: string;
  /** Afname van het net nu (DSMR, kW of W). */
  netAfnameVermogen?: string;
  /** Teruglevering nu. */
  netTerugVermogen?: string;
  /** Meterstanden afname (tarief 1 en 2). */
  netAfnameEnergie: string[];
  /** Meterstanden teruglevering (tarief 1 en 2). */
  netTerugEnergie: string[];
  /** Gasmeterstand (m³). */
  gas?: string;
  /** Verwachte opwek vandaag (Forecast.Solar, kWh), als er geen verwachting per uur is. */
  zonVerwachtVandaag?: string;
  /** Vermogen per micro-omvormer, in de volgorde Dak 1–8, Plat 1–2 (zie HA_PANELEN). */
  panelen: string[];
  /** Opwek vandaag per micro-omvormer, zelfde volgorde (als HA die heeft). */
  panelenEnergie: string[];
  woonkamerTemperatuur?: string;
  woonkamerVocht?: string;
  woonkamerCo2?: string;
  slaapkamerTemperatuur?: string;
  slaapkamerVocht?: string;
  slaapkamerCo2?: string;
  buitenTemperatuur?: string;
  weer?: string;
  /** Thermostaat (Atag ONE), zodra die in Home Assistant zit. */
  cv?: string;
}

export const LIJST_SLEUTELS = ['netAfnameEnergie', 'netTerugEnergie', 'panelen', 'panelenEnergie'] as const;

type Filter = (s: HaState) => boolean;

const domein = (d: string): Filter => (s) => s.entity_id.startsWith(`${d}.`);
const klasse = (c: string): Filter => (s) => s.attributes.device_class === c;
const id = (re: RegExp): Filter => (s) => re.test(s.entity_id);
const naam = (re: RegExp): Filter => (s) => re.test(String(s.attributes.friendly_name ?? ''));
const of =
  (...f: Filter[]): Filter =>
  (s) =>
    f.some((x) => x(s));
const en =
  (...f: Filter[]): Filter =>
  (s) =>
    f.every((x) => x(s));
const niet =
  (f: Filter): Filter =>
  (s) =>
    !f(s);

function eerste(states: HaState[], ...filters: Filter[]): string | undefined {
  return states.find(en(...filters))?.entity_id;
}

function alle(states: HaState[], ...filters: Filter[]): string[] {
  return states
    .filter(en(...filters))
    .map((s) => s.entity_id)
    .sort();
}

const sensor = domein('sensor');
const envoy = of(id(/^sensor\.(\w+_)?envoy_/), naam(/\benvoy\b/i));
const meter = of(id(/electricity_meter|dsmr|p1_meter/), naam(/electricity meter|elektriciteitsmeter|p1/i));
/**
 * P1-meter (DSMR). Herkenning op apparaat (meter), device_class en woorden in id of naam,
 * Engels en Nederlands. Let op: "productie"/"geproduceerd" is teruglevering aan het net,
 * niet de zonne-opbrengst (die komt van de Envoy). Fasesensoren tellen niet mee.
 */
const fase = of(id(/phase|fase|_l[123](_|$)/), naam(/phase|fase|\bL[123]\b/i));
const woord = (re: RegExp): Filter => of(id(re), naam(re));
const afnameWoord = /consumption|delivered|electricity_used|verbruik/i;
const terugWoord = /production|returned|productie|geproduceerd/i;
const tarief = /tarif|tariff|tarief/i;
const vermogenWoord = /power|vermogen/i;

/** Vaste DSMR-id's (Nederlandse namen) als terugval als de herkenning niets vindt. */
export const P1_TERUGVAL = {
  netAfnameVermogen: 'sensor.electricity_meter_verbruikt_vermogen',
  netTerugVermogen: 'sensor.electricity_meter_geproduceerd_vermogen',
  netAfnameEnergie: ['sensor.electricity_meter_energieverbruik_tarief_1', 'sensor.electricity_meter_energieverbruik_tarief_2'],
  netTerugEnergie: ['sensor.electricity_meter_energieproductie_tarief_1', 'sensor.electricity_meter_energieproductie_tarief_2'],
} as const;

function bestaand(states: HaState[], ids: readonly string[]): string[] {
  return ids.filter((x) => states.some((s) => s.entity_id === x));
}

function lijstOf(gevonden: string[], terugval: string[]): string[] {
  return gevonden.length > 0 ? gevonden : terugval;
}

const omvormer = of(id(/^sensor\.inverter_/), naam(/^inverter\b/i));

const buitenWoord = /buiten|outdoor|outside/i;

function kamer(states: HaState[], kamerWoord: string, c: string): string | undefined {
  const re = new RegExp(kamerWoord, 'i');
  return eerste(states, sensor, klasse(c), of(id(re), naam(re)), niet(woord(buitenWoord)));
}

/**
 * Binnentemperatuur van een kamer. Nooit een buitensensor (de Atag-thermostaat in de
 * woonkamer meldt ook "outside_temperature"). Liefst dezelfde module als vocht of CO₂
 * (Netatmo), dan een andere temperatuursensor in die kamer.
 */
function kamerTemperatuur(states: HaState[], woordKamer: string, ...zelfdeModule: (string | undefined)[]): string | undefined {
  for (const ander of zelfdeModule) {
    const module = ander?.replace(/_(humidity|carbon_dioxide|co2|vochtigheid)$/, '');
    if (!module || module === ander) continue;
    const t = eerste(states, sensor, klasse('temperature'), (s) => s.entity_id.startsWith(`${module}_`), niet(woord(buitenWoord)));
    if (t) return t;
  }
  return kamer(states, woordKamer, 'temperature');
}

/** Zoekt de entiteiten in de lijst met states. */
export function zoekEntiteiten(states: HaState[]): Entiteiten {
  const panelen = alle(states, sensor, omvormer, klasse('power'));
  const panelenEnergie = panelen
    .map((p) => states.find((s) => s.entity_id === `${p}_energy_production_today` || s.entity_id === `${p}_energy_today`))
    .filter((s): s is HaState => Boolean(s))
    .map((s) => s.entity_id);

  const woonkamerVocht = kamer(states, 'woonkamer|living', 'humidity');
  const woonkamerCo2 = kamer(states, 'woonkamer|living', 'carbon_dioxide');
  const slaapkamerVocht = kamer(states, 'slaapkamer|bedroom', 'humidity');
  const slaapkamerCo2 = kamer(states, 'slaapkamer|bedroom', 'carbon_dioxide');

  return {
    zonVermogen:
      eerste(states, sensor, envoy, klasse('power'), woord(/current_power_production|power_production$|huidige_stroomproductie|huidige stroomproductie/i)) ??
      eerste(states, sensor, envoy, klasse('power'), niet(woord(/consumption|verbruik/i))),
    zonEnergie:
      // De totale (lifetime) opwek, zoals het Energie-dashboard; Nederlandse namen ook.
      eerste(states, sensor, envoy, klasse('energy'), woord(/lifetime_energy_production|totale_energieproductie|lifetime energy production|totale energieproductie/i)) ??
      eerste(states, sensor, envoy, klasse('energy'), woord(/energy_production_today|energieproductie_vandaag|energieproductie vandaag/i)),
    netAfnameVermogen:
      eerste(states, sensor, meter, klasse('power'), niet(fase), woord(vermogenWoord), woord(afnameWoord)) ??
      bestaand(states, [P1_TERUGVAL.netAfnameVermogen])[0],
    netTerugVermogen:
      eerste(states, sensor, meter, klasse('power'), niet(fase), woord(vermogenWoord), woord(terugWoord)) ??
      bestaand(states, [P1_TERUGVAL.netTerugVermogen])[0],
    netAfnameEnergie: lijstOf(
      alle(states, sensor, meter, klasse('energy'), woord(tarief), woord(afnameWoord)),
      bestaand(states, P1_TERUGVAL.netAfnameEnergie),
    ),
    netTerugEnergie: lijstOf(
      alle(states, sensor, meter, klasse('energy'), woord(tarief), woord(terugWoord)),
      bestaand(states, P1_TERUGVAL.netTerugEnergie),
    ),
    zonVerwachtVandaag: eerste(
      states,
      sensor,
      (x) => !/envoy|inverter|omvormer/i.test(`${x.entity_id} ${String(x.attributes.friendly_name ?? '')}`),
      of(id(/energy_production_today$/), id(/energieproductie_vandaag$/), naam(/(energy production|energieproductie) (today|vandaag)$/i)),
    ),
    gas: eerste(states, sensor, klasse('gas'), of(id(/gas_meter|gas_consumption/), naam(/gas/i))),
    panelen,
    panelenEnergie,
    woonkamerTemperatuur: kamerTemperatuur(states, 'woonkamer|living', woonkamerVocht, woonkamerCo2),
    woonkamerVocht,
    woonkamerCo2,
    slaapkamerTemperatuur: kamerTemperatuur(states, 'slaapkamer|bedroom', slaapkamerVocht, slaapkamerCo2),
    slaapkamerVocht,
    slaapkamerCo2,
    buitenTemperatuur: eerste(states, sensor, klasse('temperature'), woord(buitenWoord)),
    weer: eerste(states, domein('weather')),
    cv: eerste(states, domein('climate'), of(id(/atag/), naam(/atag/i))),
  };
}

/**
 * Leest HA_ENTITEITEN (JSON-object met sleutels uit Entiteiten) en HA_PANELEN
 * (komma-gescheiden entity-id's in de volgorde Dak 1–8, Plat 1–2).
 */
export function leesOverschrijvingen(json: string | undefined, panelen: string | undefined): Partial<Entiteiten> {
  const uit: Partial<Entiteiten> = {};
  if (json && json.trim() !== '') {
    let data: unknown;
    try {
      data = JSON.parse(json);
    } catch {
      throw new Error('HA_ENTITEITEN is geen geldige JSON');
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw new Error('HA_ENTITEITEN moet een JSON-object zijn, bijv. {"zonVermogen":"sensor.envoy_x"}');
    }
    for (const [sleutel, waarde] of Object.entries(data)) {
      const lijst = (LIJST_SLEUTELS as readonly string[]).includes(sleutel);
      if (lijst ? !Array.isArray(waarde) || waarde.some((w) => typeof w !== 'string') : typeof waarde !== 'string') {
        throw new Error(`HA_ENTITEITEN: ongeldige waarde voor ${sleutel}`);
      }
      (uit as Record<string, unknown>)[sleutel] = waarde;
    }
  }
  if (panelen && panelen.trim() !== '') {
    uit.panelen = panelen
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);
  }
  return uit;
}

/** Namen van de panelen: Dak 1–8 en Plat 1–2 als er tien zijn, anders Paneel 1–n. */
export function paneelNamen(aantal: number): string[] {
  if (aantal === 10) return Array.from({ length: 10 }, (_, i) => (i < 8 ? `Dak ${i + 1}` : `Plat ${i - 7}`));
  return Array.from({ length: aantal }, (_, i) => `Paneel ${i + 1}`);
}
