import type { CvKetel } from '@thuis/shared';
import { getal } from './berekening.js';
import type { HaHistorieStand, HaRegisters, HaState } from './client.js';

/**
 * Atag ONE (cv-ketel en thermostaat), alleen lezen. De HA-integratie "atag" levert:
 * een climate-entiteit (kamertemperatuur, setpoint, hvac_action), een water_heater
 * (warm tapwater) en sensoren (o.a. waterdruk, branderuren, vlam, buitentemperatuur).
 * We zoeken ze op het apparaat van de thermostaat (registers) of op "atag" in de naam.
 */

export interface AtagEntiteiten {
  climate: string;
  tapwater?: string;
  tapwaterTemperatuur?: string;
  waterdruk?: string;
  branderuren?: string;
  vlam?: string;
  storing?: string;
  /** Alle entiteiten van de Atag (voor /api/koppeling). */
  alle: string[];
}

const naamVan = (s: HaState) => `${s.entity_id} ${String(s.attributes.friendly_name ?? '')}`;

export function zoekAtag(states: HaState[], climate: string | undefined, reg: HaRegisters | null): AtagEntiteiten | null {
  if (!climate) return null;
  const regels = new Map((reg?.entiteiten ?? []).map((e) => [e.entity_id, e]));
  const apparaat = regels.get(climate)?.device_id ?? null;
  const vanAtag = (s: HaState) => {
    const r = regels.get(s.entity_id);
    if (r?.platform) return r.platform === 'atag';
    if (apparaat && r?.device_id) return r.device_id === apparaat;
    return /atag/i.test(naamVan(s));
  };
  const eigen = states.filter(vanAtag);
  const zoek = (f: (s: HaState) => boolean) => eigen.find(f)?.entity_id;
  const sensor = (s: HaState) => s.entity_id.startsWith('sensor.');
  return {
    climate,
    tapwater: zoek((s) => s.entity_id.startsWith('water_heater.')),
    tapwaterTemperatuur: zoek((s) => sensor(s) && /dhw.*temp|tapwater.*temp|warm.?water.*temp/i.test(naamVan(s))),
    waterdruk: zoek(
      (s) =>
        sensor(s) &&
        !/dhw|tapwater/i.test(naamVan(s)) &&
        (/(ch_)?water_?pressure|waterdruk/i.test(naamVan(s)) || s.attributes.device_class === 'pressure'),
    ),
    branderuren: zoek((s) => sensor(s) && /burning|brand(er)?uren|branduren/i.test(naamVan(s))),
    vlam: zoek((s) => sensor(s) && /flame|vlam/i.test(naamVan(s))),
    storing: zoek((s) => /error|storing|fault|fout/i.test(naamVan(s))),
    alle: eigen.map((s) => s.entity_id).sort(),
  };
}

const MIN = 60_000;

/**
 * Verwarm-tijden uit de geschiedenis van de climate-entiteit (hvac_action):
 * minuten verwarmd sinds `vanaf`, sinds wanneer de huidige stand geldt, en het eind
 * van de laatste verwarmperiode.
 */
export function verwarmTijden(
  historie: HaHistorieStand[],
  vanaf: Date,
  nu: Date,
): { verwarmdMin: number; sinds: string | null; laatstVerwarmd: string | null } {
  const begin = vanaf.getTime();
  const eind = nu.getTime();
  const verwarmt = (h: HaHistorieStand) => h.attributes.hvac_action === 'heating';
  let totaal = 0;
  let sinds: number | null = null;
  let laatst: number | null = null;
  let vorige: boolean | null = null;
  for (let i = 0; i < historie.length; i++) {
    const h = historie[i]!;
    const v = verwarmt(h);
    const van = Math.max(begin, h.tijd);
    const tot = Math.min(eind, historie[i + 1]?.tijd ?? eind);
    if (v && tot > van) totaal += tot - van;
    if (v !== vorige) {
      if (vorige === true) laatst = h.tijd;
      sinds = h.tijd;
      vorige = v;
    }
  }
  if (vorige === true) laatst = null; // verwarmt nu nog
  return {
    verwarmdMin: Math.round(totaal / MIN),
    sinds: sinds === null ? null : new Date(Math.max(sinds, 0)).toISOString(),
    laatstVerwarmd: laatst === null ? null : new Date(laatst).toISOString(),
  };
}

/** Stand van de cv voor het scherm Klimaat. */
export function cvKetel(
  a: AtagEntiteiten,
  s: (id?: string) => HaState | undefined,
  tijden: ReturnType<typeof verwarmTijden> | null,
  bedienen: CvKetel['bedienen'] = 'uit',
): CvKetel {
  const c = s(a.climate);
  const beschikbaar = !!c && c.state !== 'unavailable' && c.state !== 'unknown';
  const attr = (st: HaState | undefined, k: string) => {
    const w = st?.attributes[k];
    return typeof w === 'number' && Number.isFinite(w) ? w : null;
  };
  const actie = c?.attributes.hvac_action;
  const verwarmt = !beschikbaar || typeof actie !== 'string' ? null : actie === 'heating';
  const tw = s(a.tapwater);
  const twTemp = attr(tw, 'current_temperature') ?? getal(s(a.tapwaterTemperatuur));
  const storingState = s(a.storing);
  const storing =
    storingState && !['unavailable', 'unknown', 'off', 'none', 'geen', '0', 'ok', ''].includes(storingState.state.toLowerCase())
      ? storingState.state
      : null;
  const rond = (n: number | null, d: number) => (n === null ? null : Math.round(n * 10 ** d) / 10 ** d);
  return {
    naam: 'Atag ONE',
    beschikbaar,
    kamerC: beschikbaar ? rond(attr(c, 'current_temperature'), 1) : null,
    doelC: beschikbaar ? rond(attr(c, 'temperature'), 1) : null,
    verwarmt,
    sinds: tijden?.sinds ?? null,
    laatstVerwarmd: tijden?.laatstVerwarmd ?? null,
    verwarmdVandaagMin: tijden?.verwarmdMin ?? null,
    tapwater:
      tw || a.tapwaterTemperatuur
        ? {
            temperatuurC: rond(twTemp, 0),
            doelC: rond(attr(tw, 'temperature'), 0),
            stand: tw && tw.state !== 'unavailable' ? String(tw.attributes.operation_mode ?? tw.state) : null,
          }
        : null,
    waterdrukBar: rond(getal(s(a.waterdruk)), 1),
    branderuren: rond(getal(s(a.branderuren)), 0),
    vlamProcent: rond(getal(s(a.vlam)), 0),
    storing,
    storingBekend: !!a.storing,
    bedienen,
  };
}
