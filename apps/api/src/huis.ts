import { readFileSync } from 'node:fs';
import { VERDIEPINGEN, type Verdieping } from '@thuis/shared';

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
}

export const STANDAARD_HUIS_CONFIG = new URL('../huis.json', import.meta.url);

export function leesHuisConfig(json: string, bron = 'huis.json'): HuisConfig {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error(`${bron} is geen geldige JSON`);
  }
  const d = data as { verdiepingen?: Record<string, unknown>; aircos?: Record<string, unknown>; bediening?: unknown };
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
 * Welke apparaten de app mag bedienen (opt-in). Standaard alleen lampen en scènes;
 * stekkers en schakelaars alleen als ze per apparaat op bedienbaar staan. "overig"
 * (ventilator, rolluik) kan nooit: daar staat geen service voor op de whitelist.
 */
export interface BedieningConfig {
  standaard: Record<'lamp' | 'scene' | 'stekker' | 'schakelaar', boolean>;
  /** Per entity-id: bedienbaar ja/nee; gaat voor de standaard. */
  apparaten: Record<string, boolean>;
}

export const STANDAARD_BEDIENING: BedieningConfig = {
  standaard: { lamp: true, scene: true, stekker: false, schakelaar: false },
  apparaten: {},
};

function leesBediening(d: unknown, bron: string): BedieningConfig {
  if (d === undefined || d === null) return STANDAARD_BEDIENING;
  if (typeof d !== 'object') throw new Error(`${bron}: "bediening" moet een object zijn`);
  const b = d as { standaard?: Record<string, unknown>; apparaten?: Record<string, unknown> };
  const standaard = { ...STANDAARD_BEDIENING.standaard };
  for (const [k, v] of Object.entries(b.standaard ?? {})) {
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
  if (soort !== 'lamp' && soort !== 'scene' && soort !== 'stekker' && soort !== 'schakelaar') return false;
  const b = config?.bediening ?? STANDAARD_BEDIENING;
  return b.apparaten[id] ?? b.standaard[soort];
}
