import { SOORT_VOLGORDE, type Apparaat, type ApparaatSoort, type Ruimte } from '@thuis/shared';
import { isBedienbaar, verdiepingVan, type HuisConfig } from '../huis.js';
import { getal, watt } from './berekening.js';
import type { HaRegisters, HaState } from './client.js';

/**
 * Apparaten per HA-gebied, alleen lezen: lampen, stekkers en schakelaars en
 * andere bedienbare apparaten (ventilator, rolluik). Instellingen van apparaten
 * (entity_category), verborgen en uitgeschakelde entiteiten tellen niet mee.
 */

const DOMEINEN: Record<string, ApparaatSoort> = {
  light: 'lamp',
  switch: 'schakelaar',
  fan: 'overig',
  cover: 'overig',
};

const STEKKER_NAAM = /stekker|stopcontact|plug|outlet|smart ?plug/i;

function soortVan(st: HaState): ApparaatSoort | null {
  const domein = st.entity_id.split('.')[0]!;
  const soort = DOMEINEN[domein];
  if (!soort) return null;
  if (soort === 'schakelaar') {
    const naam = String(st.attributes.friendly_name ?? st.entity_id);
    if (st.attributes.device_class === 'outlet' || STEKKER_NAAM.test(naam) || STEKKER_NAAM.test(st.entity_id)) return 'stekker';
  }
  return soort;
}

/**
 * Lampgroep in plaats van een echte lamp: een Hue-ruimte of -zone (`is_hue_group`) of een
 * HA-lichtgroep (attribuut `entity_id` met de leden). Die laten we weg: anders telt de hele
 * ruimte als extra lamp ("3 van 2 aan"). "Alles uit" zet de losse lampen uit, en daarmee de groep.
 */
export function isLampGroep(st: HaState): boolean {
  if (!st.entity_id.startsWith('light.')) return false;
  return st.attributes.is_hue_group === true || Array.isArray(st.attributes.entity_id);
}

function standVan(st: HaState): Apparaat['stand'] {
  if (st.state === 'unavailable' || st.state === 'unknown') return 'niet beschikbaar';
  if (st.entity_id.startsWith('cover.')) return st.state === 'closed' ? 'uit' : 'aan';
  return st.state === 'on' ? 'aan' : 'uit';
}

export function apparatenPerGebied(states: HaState[], reg: HaRegisters, config: HuisConfig | undefined): Ruimte[] {
  const gebieden = new Map(reg.gebieden.map((g) => [g.area_id, g]));
  const apparaten = new Map(reg.apparaten.map((a) => [a.id, a]));
  const entiteiten = new Map(reg.entiteiten.map((e) => [e.entity_id, e]));
  const stateVan = new Map(states.map((s) => [s.entity_id, s]));

  // Vermogenssensor per apparaat (voor stekkers).
  const vermogenPerApparaat = new Map<string, HaState>();
  for (const e of reg.entiteiten) {
    if (!e.device_id || !e.entity_id.startsWith('sensor.')) continue;
    const st = stateVan.get(e.entity_id);
    if (st?.attributes.device_class === 'power' && !vermogenPerApparaat.has(e.device_id)) vermogenPerApparaat.set(e.device_id, st);
  }

  const perGebied = new Map<string | null, Apparaat[]>();
  for (const st of states) {
    const soort = soortVan(st);
    if (!soort || isLampGroep(st)) continue;
    const regel = entiteiten.get(st.entity_id);
    if (regel?.entity_category || regel?.hidden_by || regel?.disabled_by) continue;
    const apparaat = regel?.device_id ? apparaten.get(regel.device_id) : undefined;
    const gebiedId = regel?.area_id ?? apparaat?.area_id ?? null;
    const stand = standVan(st);
    const aan = stand === 'aan';
    const helderheid = getal({ ...st, state: String(st.attributes.brightness ?? '') });
    const vermogen = regel?.device_id ? vermogenPerApparaat.get(regel.device_id) : undefined;
    const vermogenW = vermogen ? watt(vermogen) : null;
    const lijst = perGebied.get(gebiedId) ?? [];
    lijst.push({
      id: st.entity_id,
      naam: String(st.attributes.friendly_name ?? regel?.name ?? regel?.original_name ?? st.entity_id),
      soort,
      stand,
      helderheidProcent: soort === 'lamp' && aan && helderheid !== null ? Math.round((helderheid / 255) * 100) : null,
      vermogenW: vermogenW === null ? null : Math.round(vermogenW),
      bedienbaar: isBedienbaar(config, st.entity_id, soort),
    });
    perGebied.set(gebiedId, lijst);
  }

  const volgorde = (a: Apparaat, b: Apparaat) =>
    SOORT_VOLGORDE.indexOf(a.soort) - SOORT_VOLGORDE.indexOf(b.soort) || a.naam.localeCompare(b.naam, 'nl');
  const ruimtes: Ruimte[] = [...perGebied].map(([gebiedId, lijst]) => {
    const g = gebiedId ? gebieden.get(gebiedId) : undefined;
    return {
      gebied: gebiedId,
      naam: g?.name ?? (gebiedId ?? 'Zonder ruimte'),
      verdieping: g && config ? verdiepingVan(config, { id: g.area_id, naam: g.name }) : null,
      apparaten: lijst.sort(volgorde),
    };
  });
  const vOrde = ['beneden', 'boven', 'zolder', null];
  return ruimtes.sort(
    (a, b) =>
      Number(a.gebied === null) - Number(b.gebied === null) ||
      vOrde.indexOf(a.verdieping) - vOrde.indexOf(b.verdieping) ||
      a.naam.localeCompare(b.naam, 'nl'),
  );
}

/** Samenvatting voor /api/koppeling: per gebied de apparaten, hun soort en wat niet beschikbaar is. */
export interface GebiedKoppeling {
  gebied: string | null;
  naam: string;
  verdieping: string | null;
  apparaten: { id: string; soort: ApparaatSoort; stand: Apparaat['stand'] }[];
  nietBeschikbaar: string[];
}

export function koppelingPerGebied(ruimtes: Ruimte[]): GebiedKoppeling[] {
  return ruimtes.map((r) => ({
    gebied: r.gebied,
    naam: r.naam,
    verdieping: r.verdieping,
    apparaten: r.apparaten.map((a) => ({ id: a.id, soort: a.soort, stand: a.stand })),
    nietBeschikbaar: r.apparaten.filter((a) => a.stand === 'niet beschikbaar').map((a) => a.id),
  }));
}
