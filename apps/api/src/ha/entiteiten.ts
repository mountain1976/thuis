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
const envoy = of(id(/^sensor\.envoy_/), naam(/^envoy\b/i));
const meter = of(id(/electricity_meter|dsmr|p1_meter/), naam(/electricity meter|elektriciteitsmeter|p1/i));
const omvormer = of(id(/^sensor\.inverter_/), naam(/^inverter\b/i));

function kamer(states: HaState[], woord: string, c: string): string | undefined {
  const re = new RegExp(woord, 'i');
  return eerste(states, sensor, klasse(c), of(id(re), naam(re)));
}

/** Zoekt de entiteiten in de lijst met states. */
export function zoekEntiteiten(states: HaState[]): Entiteiten {
  const panelen = alle(states, sensor, omvormer, klasse('power'));
  const panelenEnergie = panelen
    .map((p) => states.find((s) => s.entity_id === `${p}_energy_production_today` || s.entity_id === `${p}_energy_today`))
    .filter((s): s is HaState => Boolean(s))
    .map((s) => s.entity_id);

  return {
    zonVermogen:
      eerste(states, sensor, envoy, klasse('power'), id(/current_power_production|power_production$/)) ??
      eerste(states, sensor, envoy, klasse('power'), niet(id(/consumption/))),
    zonEnergie:
      eerste(states, sensor, envoy, klasse('energy'), id(/lifetime_energy_production/)) ??
      eerste(states, sensor, envoy, klasse('energy'), id(/energy_production_today/)),
    netAfnameVermogen: eerste(states, sensor, meter, klasse('power'), id(/power_consumption$|power_delivered$/)),
    netTerugVermogen: eerste(states, sensor, meter, klasse('power'), id(/power_production$|power_returned$/)),
    netAfnameEnergie: alle(states, sensor, meter, klasse('energy'), id(/energy_consumption_tarif_\d|electricity_used_tariff_\d/)),
    netTerugEnergie: alle(states, sensor, meter, klasse('energy'), id(/energy_production_tarif_\d|electricity_returned_tariff_\d/)),
    gas: eerste(states, sensor, klasse('gas'), of(id(/gas_meter|gas_consumption/), naam(/gas/i))),
    panelen,
    panelenEnergie,
    woonkamerTemperatuur: kamer(states, 'woonkamer|living', 'temperature'),
    woonkamerVocht: kamer(states, 'woonkamer|living', 'humidity'),
    woonkamerCo2: kamer(states, 'woonkamer|living', 'carbon_dioxide'),
    slaapkamerTemperatuur: kamer(states, 'slaapkamer|bedroom', 'temperature'),
    slaapkamerVocht: kamer(states, 'slaapkamer|bedroom', 'humidity'),
    slaapkamerCo2: kamer(states, 'slaapkamer|bedroom', 'carbon_dioxide'),
    buitenTemperatuur: kamer(states, 'buiten|outdoor|outside', 'temperature'),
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
