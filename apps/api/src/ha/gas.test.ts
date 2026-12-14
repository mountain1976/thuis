import { describe, expect, it } from 'vitest';
import Fastify from 'fastify';
import { voorbeeldBron } from '../bron.js';
import { schermRoutes } from '../routes/schermen.js';
import { HaBron } from './bron.js';
import type { HaHistorieStand, HaLezer, HaState, HaStatistiekVraag } from './client.js';
import { meterFrequentie, periodes, periodeStarts, schatDouches, weeknummer } from './gas.js';

/** 7 december 2026, 20:00 NL (wintertijd, UTC+1). */
const NU = new Date('2026-12-07T19:00:00Z');
const MIDDERNACHT = new Date('2026-12-06T23:00:00Z');
const t = (hhmm: string) => Date.parse(`2026-12-07T${hhmm}:00+01:00`);
const gas = (hhmm: string, m3: number): HaHistorieStand => ({ tijd: t(hhmm), state: String(m3), attributes: {} });
const cv = (hhmm: string, actie: string): HaHistorieStand => ({ tijd: t(hhmm), state: 'heat', attributes: { hvac_action: actie } });

/** Elke 5 minuten een stand; van 07:00 tot 07:20 een douche (0,1 m³ per 5 min = 1,2 m³/u). */
function vijfMinuten(): HaHistorieStand[] {
  const uit: HaHistorieStand[] = [];
  let m3 = 4000;
  for (let min = 6 * 60; min <= 9 * 60; min += 5) {
    const hh = String(Math.floor(min / 60)).padStart(2, '0');
    const mm = String(min % 60).padStart(2, '0');
    if (min > 7 * 60 && min <= 7 * 60 + 20) m3 += 0.1;
    else m3 += 0.005;
    uit.push(gas(`${hh}:${mm}`, Math.round(m3 * 1000) / 1000));
  }
  return uit;
}

describe('gasmeter: hoe vaak een nieuwe stand', () => {
  it('herkent elke 5 minuten', () => {
    expect(meterFrequentie(vijfMinuten())).toMatchObject({ frequentie: 'per-paar-minuten', mediaanMinuten: 5 });
  });

  it('herkent elk uur', () => {
    const h = ['06:00', '07:00', '08:00', '09:00', '10:00', '11:00'].map((x, i) => gas(x, 4000 + i * 0.3));
    expect(meterFrequentie(h)).toMatchObject({ frequentie: 'per-uur', mediaanMinuten: 60 });
  });

  it('zegt onbekend bij te weinig standen', () => {
    expect(meterFrequentie([gas('06:00', 1), gas('06:05', 1.1)]).frequentie).toBe('onbekend');
  });
});

describe('douche-schatting', () => {
  it('ziet een piek van 20 minuten terwijl de cv niet verwarmt', () => {
    const d = schatDouches(vijfMinuten(), [cv('00:00', 'idle')], MIDDERNACHT, NU);
    expect(d).toEqual([
      { van: new Date(t('07:00')).toISOString(), tot: new Date(t('07:20')).toISOString(), minuten: 20, m3: 0.4, euro: 0.56 },
    ]);
  });

  it('telt niets als de cv in die tijd de kamer verwarmt', () => {
    expect(schatDouches(vijfMinuten(), [cv('00:00', 'idle'), cv('07:05', 'heating'), cv('07:30', 'idle')], MIDDERNACHT, NU)).toEqual([]);
  });

  it('telt een korte piek (< 10 min) niet', () => {
    const h = [gas('07:00', 1), gas('07:05', 1.1), gas('07:10', 1.101), gas('07:15', 1.102), gas('07:20', 1.103)];
    expect(schatDouches(h, [], MIDDERNACHT, NU)).toEqual([]);
  });
});

describe('periodes', () => {
  it('begint 14 dagen, 12 weken (maandag) en 12 maanden terug, in NL-tijd', () => {
    const s = periodeStarts(NU);
    expect(s.dag.toISOString()).toBe('2026-11-23T23:00:00.000Z');
    expect(s.week.toISOString()).toBe('2026-09-20T22:00:00.000Z'); // ma 21 sep 2026: deze week + 11 eerdere
    expect(s.maand.toISOString()).toBe('2025-12-31T23:00:00.000Z');
  });

  it('maakt Nederlandse labels', () => {
    expect(weeknummer(2026, 12, 7)).toBe(50);
    const p = periodes([{ start: Date.parse('2026-12-06T23:00:00Z'), change: 2.345 }], 'dag');
    expect(p).toEqual([{ start: '2026-12-06T23:00:00.000Z', label: 'ma 7 dec', m3: 2.35 }]);
    expect(periodes([{ start: Date.parse('2026-11-30T23:00:00Z'), change: 70 }], 'maand')[0]!.label).toBe('dec');
    expect(periodes([{ start: Date.parse('2026-12-06T23:00:00Z'), change: 9 }], 'week')[0]!.label).toBe('wk 50');
  });
});

describe('HaBron.gas', () => {
  const STATES: HaState[] = [
    { entity_id: 'sensor.gas_meter_gasverbruik', state: '4000.5', attributes: { device_class: 'gas', unit_of_measurement: 'm³' } },
    { entity_id: 'climate.woonkamer_atag_thermostat_atag', state: 'heat', attributes: { hvac_action: 'idle' } },
  ];
  function lezer(gasHist: HaHistorieStand[]) {
    const vragen: HaStatistiekVraag[] = [];
    const historieVragen: { id: string; van: Date; tot: Date }[] = [];
    const l = {
      states: async () => STATES,
      weersverwachting: async () => [],
      statistieken: async (v: HaStatistiekVraag) => {
        vragen.push(v);
        if (v.periode === 'hour') {
          return { 'sensor.gas_meter_gasverbruik': [{ start: t('07:00'), change: 0.45 }, { start: t('18:00'), change: 0.2 }] };
        }
        return { 'sensor.gas_meter_gasverbruik': [{ start: Date.parse('2026-12-06T23:00:00Z'), change: 1.9 }] };
      },
      historie: async (id: string, van: Date, tot: Date) => {
        historieVragen.push({ id, van, tot });
        return id.startsWith('sensor.gas') ? gasHist : [cv('00:00', 'idle')];
      },
    } as unknown as HaLezer;
    return { l, vragen, historieVragen };
  }

  it('geeft vandaag in m³ en euro, per uur, pieken en de douche-schatting', async () => {
    const { l } = lezer(vijfMinuten());
    const g = await new HaBron({ lezer: l }).gas(NU);
    expect(g.sensor).toBe('sensor.gas_meter_gasverbruik');
    expect(g.vandaag).toEqual({ m3: 0.65, euro: 0.91 });
    expect(g.perUur).toHaveLength(21);
    expect(g.pieken).toEqual([{ uur: 7, m3: 0.45 }, { uur: 18, m3: 0.2 }]);
    expect(g.perDag[0]).toMatchObject({ label: 'ma 7 dec', m3: 1.9 });
    expect(g.meter.frequentie).toBe('per-paar-minuten');
    expect(g.douches).toHaveLength(1);
    expect(g.doucheUitleg).toMatch(/^Schatting:/);
  });

  it('geeft bij een meter die per uur meldt geen douche-schatting, wel pieken', async () => {
    const perUur = ['06:00', '07:00', '08:00', '09:00', '10:00', '11:00'].map((x, i) => gas(x, 4000 + i * 0.3));
    const g = await new HaBron({ lezer: lezer(perUur).l }).gas(NU);
    expect(g.douches).toBeNull();
    expect(g.doucheUitleg).toMatch(/ongeveer elk 60 minuten/);
    expect(g.pieken.length).toBeGreaterThan(0);
  });
});

describe('HaBron.gas gisteren', () => {
  const STATES: HaState[] = [
    { entity_id: 'sensor.gas_meter_gasverbruik', state: '4000.5', attributes: { device_class: 'gas', unit_of_measurement: 'm³' } },
    { entity_id: 'climate.woonkamer_atag_thermostat_atag', state: 'heat', attributes: { hvac_action: 'idle' } },
  ];

  it('geeft de hele vorige dag (00:00–24:00 NL): m³, euro, 24 uren, pieken en douches van die dag', async () => {
    const vragen: HaStatistiekVraag[] = [];
    const historieVragen: { id: string; van: Date; tot: Date }[] = [];
    const l = {
      states: async () => STATES,
      weersverwachting: async () => [],
      statistieken: async (v: HaStatistiekVraag) => {
        vragen.push(v);
        if (v.periode === 'hour') return { 'sensor.gas_meter_gasverbruik': [{ start: t('07:00'), change: 0.45 }, { start: t('18:00'), change: 0.2 }] };
        return {};
      },
      historie: async (id: string, van: Date, tot: Date) => {
        historieVragen.push({ id, van, tot });
        return id.startsWith('sensor.gas') ? vijfMinuten() : [cv('00:00', 'idle')];
      },
    } as unknown as HaLezer;
    const volgendeOchtend = new Date('2026-12-08T09:00:00Z'); // 10:00 NL; gisteren = 7 december
    const g = await new HaBron({ lezer: l }).gas(volgendeOchtend, 'gisteren');
    expect(g).toMatchObject({ periode: 'gisteren', dag: '2026-12-07', vandaag: { m3: 0.65, euro: 0.91 } });
    expect(g.perUur).toHaveLength(24);
    expect(g.pieken[0]).toEqual({ uur: 7, m3: 0.45 });
    expect(g.douches).toHaveLength(1);
    const uurVraag = vragen.find((v) => v.periode === 'hour')!;
    expect([uurVraag.start.toISOString(), uurVraag.eind?.toISOString()]).toEqual(['2026-12-06T23:00:00.000Z', '2026-12-07T23:00:00.000Z']);
    for (const h of historieVragen) {
      expect([h.van.toISOString(), h.tot.toISOString()]).toEqual(['2026-12-06T23:00:00.000Z', '2026-12-07T23:00:00.000Z']);
    }
    expect(historieVragen.map((h) => h.id).sort()).toEqual(['climate.woonkamer_atag_thermostat_atag', 'sensor.gas_meter_gasverbruik']);
  });
});

describe('HaBron.gas week, maand en jaar', () => {
  const STATES: HaState[] = [{ entity_id: 'sensor.gas_meter_gasverbruik', state: '4000.5', attributes: { device_class: 'gas', unit_of_measurement: 'm³' } }];

  it('telt per dag (week) en per maand (jaar) op; komende delen null; geen douche-schatting', async () => {
    const vragen: HaStatistiekVraag[] = [];
    const l = {
      states: async () => STATES,
      weersverwachting: async () => [],
      statistieken: async (v: HaStatistiekVraag) => {
        vragen.push(v);
        if (v.periode === 'day') {
          return { 'sensor.gas_meter_gasverbruik': [{ start: Date.parse('2026-12-06T23:00:00Z'), change: 2 }, { start: Date.parse('2026-12-07T23:00:00Z'), change: 1.5 }] };
        }
        if (v.periode === 'month') return { 'sensor.gas_meter_gasverbruik': [{ start: Date.parse('2026-11-30T23:00:00Z'), change: 80 }] };
        return {};
      },
    } as unknown as HaLezer;
    const dinsdag = new Date('2026-12-08T19:00:00Z'); // di 8 december 20:00 NL
    const week = await new HaBron({ lezer: l }).gas(dinsdag, 'week');
    expect(week).toMatchObject({ periode: 'week', dag: '2026-12-07', vandaag: { m3: 3.5 }, perUur: [], pieken: [], douches: null });
    expect(week.perPeriode!.map((p) => p.m3)).toEqual([2, 1.5, null, null, null, null, null]);
    expect(week.perPeriode![0]!.label).toBe('ma 7');
    expect(week.doucheUitleg).toMatch(/Vandaag of Gisteren/);
    expect(vragen.some((v) => v.periode === 'day' && v.start.toISOString() === '2026-12-06T23:00:00.000Z')).toBe(true);
    const jaar = await new HaBron({ lezer: l }).gas(dinsdag, 'jaar');
    expect(jaar.perPeriode).toHaveLength(12);
    expect(jaar.perPeriode![11]).toEqual({ label: 'dec', m3: 80 });
    expect(jaar.vandaag.m3).toBe(80);
  });
});

describe('GET /api/gas', () => {
  it('geeft met ?periode=gisteren de vorige dag en weigert een onbekende periode', async () => {
    const app = Fastify();
    app.decorateRequest('rol', null);
    app.addHook('onRequest', async (r) => {
      r.rol = 'beheerder';
    });
    await app.register(schermRoutes, { bron: voorbeeldBron });
    const res = await app.inject({ method: 'GET', url: '/gas?periode=gisteren' });
    expect(res.statusCode).toBe(200);
    expect(res.json<{ periode: string; perUur: unknown[] }>()).toMatchObject({ periode: 'gisteren' });
    expect(res.json<{ perUur: unknown[] }>().perUur).toHaveLength(24);
    expect((await app.inject({ method: 'GET', url: '/gas?periode=volgende-week' })).statusCode).toBe(400);
    await app.close();
  });

  it('is er niet voor gasten', async () => {
    const app = Fastify();
    app.decorateRequest('rol', null);
    app.addHook('onRequest', async (r) => {
      r.rol = 'gast';
    });
    await app.register(schermRoutes, { bron: voorbeeldBron });
    expect((await app.inject({ method: 'GET', url: '/gas' })).statusCode).toBe(403);
    await app.close();
  });
});
