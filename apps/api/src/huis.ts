import { readFileSync } from 'node:fs';
import { LUCHT_STANDAARD, VERDIEPINGEN, type LuchtGrenzen, type Verdieping } from '@thuis/shared';

/**
 * Configuratie van de huisillustratie (apps/api/huis.json, of het bestand in HUIS_CONFIG):
 * welke HA-gebieden bij welke verdieping horen en welke climate-entiteit de airco van een
 * kamer is. Een gebied toevoegen kan zonder codewijziging.
 */
export interface HuisConfig {
  /** Gebiedsnamen of -id's per verdieping, in kleine letters. */
  verdiepingen: Record<Verdieping, string[]>;
  aircos: { woonkamer: string | null; slaapkamer: string | null };
  /** Opt-in per apparaat voor bedienen vanuit de app. */
  bediening: BedieningConfig;
  /** Drempels voor CO2 en luchtvochtigheid (scherm Klimaat). */
  lucht: LuchtGrenzen;
}

export const STANDAARD_HUIS_CONFIG = new URL('../huis.json', import.meta.url);

export function leesHuisConfig(json: string, bron = 'huis.json'): HuisConfig {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error(`${bron} is geen geldige JSON`);
  }
  const d = data as {
    verdiepingen?: Record<string, unknown>;
    aircos?: Record<string, unknown>;
    bediening?: unknown;
    lucht?: unknown;
  };
  if (!d || typeof d !== 'object' || typeof d.verdiepingen !== 'object' || d.verdiepingen === null) {
    throw new Error(`${bron}: "verdiepingen" ontbreekt`);
  }
  const verdiepingen = {} as Record<Verdieping, string[]>;
  for (const v of VERDIEPINGEN) {
    const lijst = d.verdiepingen[v] ?? [];
    if (!Array.isArray(lijst) || lijst.some((x) => typeof x !== 'string')) {
      throw new Error(`${bron}: verdiepingen.${v} moet een lijst met gebiedsnamen zijn`);
    }
    verdiepingen[v] = lijst.map((x: string) => x.trim().toLowerCase()).filter(Boolean);
  }
  const airco = (kamer: 'woonkamer' | 'slaapkamer'): string | null => {
    const w = d.aircos?.[kamer] ?? null;
    if (w === null) return null;
    if (typeof w !== 'string' || !w.startsWith('climate.')) {
      throw new Error(`${bron}: aircos.${kamer} moet null of een climate-entiteit zijn`);
    }
    return w;
  };
  return {
    verdiepingen,
    aircos: { woonkamer: airco('woonkamer'), slaapkamer: airco('slaapkamer') },
    bediening: leesBediening(d.bediening, bron),
    lucht: leesLucht(d.lucht, bron),
  };
}

/** Leest de configuratie van schijf: HUIS_CONFIG of apps/api/huis.json. */
export function laadHuisConfig(pad: string | undefined): HuisConfig {
  const bestand = pad && pad.trim() !== '' ? pad : STANDAARD_HUIS_CONFIG;
  let tekst: string;
  try {
    tekst = readFileSync(bestand, 'utf8');
  } catch (err) {
    throw new Error(`Huisconfiguratie niet te lezen (${String(bestand)}): ${(err as Error).message}`, { cause: err });
  }
  return leesHuisConfig(tekst, String(bestand));
}

/** Verdieping van een gebied (op id of naam), of null. */
export function verdiepingVan(config: HuisConfig, gebied: { id: string; naam: string }): Verdieping | null {
  const sleutels = [gebied.id.toLowerCase(), gebied.naam.toLowerCase()];
  for (const v of VERDIEPINGEN) {
    if (config.verdiepingen[v].some((g) => sleutels.includes(g))) return v;
  }
  return null;
}

/**
 * Welke apparaten de app mag bedienen (opt-in). Standaard alleen lampen;
 * stekkers en schakelaars alleen als ze per apparaat op bedienbaar staan. "overig"
 * (ventilator, rolluik) kan nooit: daar staat geen service voor op de whitelist.
 */
export interface BedieningConfig {
  standaard: Record<'lamp' | 'stekker' | 'schakelaar', boolean>;
  /** Per entity-id: bedienbaar ja/nee; gaat voor de standaard. */
  apparaten: Record<string, boolean>;
}

export const STANDAARD_BEDIENING: BedieningConfig = {
  standaard: { lamp: true, stekker: false, schakelaar: false },
  apparaten: {},
};

function leesBediening(d: unknown, bron: string): BedieningConfig {
  if (d === undefined || d === null) return STANDAARD_BEDIENING;
  if (typeof d !== 'object') throw new Error(`${bron}: "bediening" moet een object zijn`);
  const b = d as { standaard?: Record<string, unknown>; apparaten?: Record<string, unknown> };
  const standaard = { ...STANDAARD_BEDIENING.standaard };
  for (const [k, v] of Object.entries(b.standaard ?? {})) {
    // Scènes bedient de app niet meer; een oude "scene"-regel negeren we.
    if (k === 'scene') continue;
    if (!(k in standaard)) throw new Error(`${bron}: bediening.standaard.${k} bestaat niet`);
    if (typeof v !== 'boolean') throw new Error(`${bron}: bediening.standaard.${k} moet true of false zijn`);
    standaard[k as keyof typeof standaard] = v;
  }
  const apparaten: Record<string, boolean> = {};
  for (const [id, v] of Object.entries(b.apparaten ?? {})) {
    const waarde = typeof v === 'object' && v !== null ? (v as { bedienbaar?: unknown }).bedienbaar : v;
    if (typeof waarde !== 'boolean') throw new Error(`${bron}: bediening.apparaten["${id}"].bedienbaar moet true of false zijn`);
    apparaten[id] = waarde;
  }
  return { standaard, apparaten };
}

/** Of de app dit apparaat mag bedienen volgens huis.json. */
export function isBedienbaar(config: HuisConfig | undefined, id: string, soort: string): boolean {
  if (soort !== 'lamp' && soort !== 'stekker' && soort !== 'schakelaar') return false;
  const b = config?.bediening ?? STANDAARD_BEDIENING;
  return b.apparaten[id] ?? b.standaard[soort];
}

/** Drempels voor CO2 en luchtvochtigheid ("lucht" in huis.json); ontbreekt iets, dan de standaard. */
function leesLucht(d: unknown, bron: string): LuchtGrenzen {
  if (d === undefined || d === null) return LUCHT_STANDAARD;
  if (typeof d !== 'object') throw new Error(`${bron}: "lucht" moet een object zijn`);
  const l = d as { co2?: Record<string, unknown>; vocht?: Record<string, unknown> };
  const getal = (groep: 'co2' | 'vocht', sleutel: string, standaard: number): number => {
    const w = l[groep]?.[sleutel];
    if (w === undefined) return standaard;
    if (typeof w !== 'number' || !Number.isFinite(w)) throw new Error(`${bron}: lucht.${groep}.${sleutel} moet een getal zijn`);
    return w;
  };
  const s = LUCHT_STANDAARD;
  const g: LuchtGrenzen = {
    co2: {
      schaalMin: getal('co2', 'schaalMin', s.co2.schaalMin),
      schaalMax: getal('co2', 'schaalMax', s.co2.schaalMax),
      uitstekendTot: getal('co2', 'uitstekendTot', s.co2.uitstekendTot),
      letOpTot: getal('co2', 'letOpTot', s.co2.letOpTot),
    },
    vocht: { comfortMin: getal('vocht', 'comfortMin', s.vocht.comfortMin), comfortMax: getal('vocht', 'comfortMax', s.vocht.comfortMax) },
  };
  const c = g.co2;
  if (!(c.schaalMin < c.uitstekendTot && c.uitstekendTot < c.letOpTot && c.letOpTot < c.schaalMax)) {
    throw new Error(`${bron}: lucht.co2 moet oplopen: schaalMin < uitstekendTot < letOpTot < schaalMax`);
  }
  if (!(0 <= g.vocht.comfortMin && g.vocht.comfortMin < g.vocht.comfortMax && g.vocht.comfortMax <= 100)) {
    throw new Error(`${bron}: lucht.vocht moet 0 ≤ comfortMin < comfortMax ≤ 100 zijn`);
  }
  return g;
}
