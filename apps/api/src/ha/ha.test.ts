import { afterEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { Energie, Overzicht } from '@thuis/shared';
import { buildApp } from '../app.js';
import { loadConfig } from '../config.js';
import type { KoppelingStatus } from '../routes/koppeling.js';
import { energiePerUur, urenVoorGrafiek, vandaagUitUren, watt } from './berekening.js';
import { HaBron } from './bron.js';
import {
  energieBronnenUitPrefs,
  HaWebSocketClient,
  websocketUrl,
  type HaLezer,
  type HaState,
  type HaStatistiekPunt,
  type HaStatistiekVraag,
} from './client.js';
import { leesOverschrijvingen, P1_TERUGVAL, paneelNamen, zoekEntiteiten } from './entiteiten.js';
import { beginJaar, middernacht } from './tijd.js';

const s = (entity_id: string, state: string, attributes: Record<string, unknown> = {}): HaState => ({
  entity_id,
  state,
  attributes,
});

const INVERTERS = ['122301000001', '122301000002', '122301000003'];

/** States zoals Enphase Envoy, DSMR en Netatmo ze in Home Assistant aanmaken. */
const STATES: HaState[] = [
  s('sensor.envoy_122300000000_current_power_production', '2840', { device_class: 'power', unit_of_measurement: 'W' }),
  s('sensor.envoy_122300000000_current_power_consumption', '1500', { device_class: 'power', unit_of_measurement: 'W' }),
  s('sensor.envoy_122300000000_energy_production_today', '14.2', { device_class: 'energy', unit_of_measurement: 'kWh' }),
  s('sensor.envoy_122300000000_lifetime_energy_production', '12.3', { device_class: 'energy', unit_of_measurement: 'MWh' }),
  ...INVERTERS.flatMap((n, i) => [
    s(`sensor.inverter_${n}`, String(280 + i), { device_class: 'power', unit_of_measurement: 'W' }),
    s(`sensor.inverter_${n}_energy_production_today`, String(1400 + i), { device_class: 'energy', unit_of_measurement: 'Wh' }),
  ]),
  s('sensor.electricity_meter_power_consumption', '0.0', { device_class: 'power', unit_of_measurement: 'kW' }),
  s('sensor.electricity_meter_power_production', '1.27', { device_class: 'power', unit_of_measurement: 'kW' }),
  s('sensor.electricity_meter_energy_consumption_tarif_1', '1000', { device_class: 'energy' }),
  s('sensor.electricity_meter_energy_consumption_tarif_2', '2000', { device_class: 'energy' }),
  s('sensor.electricity_meter_energy_production_tarif_1', '500', { device_class: 'energy' }),
  s('sensor.electricity_meter_energy_production_tarif_2', '600', { device_class: 'energy' }),
  s('sensor.gas_meter_gas_consumption', '3000', { device_class: 'gas' }),
  s('sensor.woonkamer_temperature', '19.4', { device_class: 'temperature', friendly_name: 'Woonkamer Temperatuur' }),
  s('sensor.woonkamer_humidity', '48', { device_class: 'humidity' }),
  s('sensor.woonkamer_co2', '640', { device_class: 'carbon_dioxide' }),
  s('sensor.slaapkamer_temperature', '17.8', { device_class: 'temperature' }),
  s('sensor.slaapkamer_humidity', '55', { device_class: 'humidity' }),
  s('sensor.buiten_temperature', '11.2', { device_class: 'temperature' }),
  s('weather.forecast_home', 'partlycloudy', { temperature: 12 }),
  s('light.woonkamer', 'on', {}),
];

/** 15 april 2026, 13:42 in Nederland. */
const NU = new Date('2026-04-15T11:42:00Z');
const uurStart = (uurNl: number) => Date.UTC(2026, 3, 15, uurNl - 2); // zomertijd: UTC+2

class NepHa implements HaLezer {
  vragen: HaStatistiekVraag[] = [];
  energieBronnen?: HaLezer['energieBronnen'];
  zonVerwachting?: HaLezer['zonVerwachting'];
  constructor(private readonly kapot = false) {}
  async states() {
    if (this.kapot) throw new Error('verbinding geweigerd');
    return STATES;
  }
  async statistieken(v: HaStatistiekVraag): Promise<Record<string, HaStatistiekPunt[]>> {
    this.vragen.push(v);
    if (v.periode === 'hour' && v.soorten.includes('change')) {
      return {
        'sensor.envoy_122300000000_lifetime_energy_production': [
          { start: uurStart(9), change: 1.0 }, // standaardtarief
          { start: uurStart(12), change: 3.0 }, // voordeeltarief
        ],
        'sensor.electricity_meter_energy_production_tarif_2': [{ start: uurStart(12), change: 1.5 }],
        'sensor.electricity_meter_energy_consumption_tarif_1': [{ start: uurStart(7), change: 0.4 }],
      };
    }
    if (v.periode === 'hour') {
      return { 'sensor.woonkamer_temperature': [18.9, 18.7, 19.0].map((mean, i) => ({ start: uurStart(10 + i), mean })) };
    }
    if (v.periode === 'month') {
      return {
        'sensor.envoy_122300000000_lifetime_energy_production': [
          { start: Date.UTC(2025, 11, 31, 23), change: 105.4 }, // januari (NL)
          { start: Date.UTC(2026, 2, 31, 22), change: 300 }, // april (NL, zomertijd)
        ],
      };
    }
    return {};
  }
  async weersverwachting() {
    return [
      { datetime: '2026-04-15T10:00:00Z', condition: 'partlycloudy', temperature: 14, templow: 6, precipitation: 0 },
      { datetime: '2026-04-16T10:00:00Z', temperature: 13, templow: 5 },
      { datetime: '2026-04-17T10:00:00Z', temperature: 12, templow: 7 },
      { datetime: '2026-04-18T10:00:00Z', temperature: 9, templow: 4 },
      { datetime: '2026-04-19T10:00:00Z', temperature: 10, templow: 3 },
    ];
  }
}

describe('entiteiten zoeken', () => {
  it('vindt Envoy, DSMR, Netatmo en het weer', () => {
    const e = zoekEntiteiten(STATES);
    expect(e.zonVermogen).toBe('sensor.envoy_122300000000_current_power_production');
    expect(e.zonEnergie).toBe('sensor.envoy_122300000000_lifetime_energy_production');
    expect(e.netAfnameVermogen).toBe('sensor.electricity_meter_power_consumption');
    expect(e.netTerugVermogen).toBe('sensor.electricity_meter_power_production');
    expect(e.netAfnameEnergie).toEqual([
      'sensor.electricity_meter_energy_consumption_tarif_1',
      'sensor.electricity_meter_energy_consumption_tarif_2',
    ]);
    expect(e.netTerugEnergie).toHaveLength(2);
    expect(e.panelen).toEqual(INVERTERS.map((n) => `sensor.inverter_${n}`));
    expect(e.panelenEnergie).toHaveLength(3);
    expect(e.woonkamerTemperatuur).toBe('sensor.woonkamer_temperature');
    expect(e.woonkamerCo2).toBe('sensor.woonkamer_co2');
    expect(e.slaapkamerCo2).toBeUndefined();
    expect(e.buitenTemperatuur).toBe('sensor.buiten_temperature');
    expect(e.weer).toBe('weather.forecast_home');
    expect(e.cv).toBeUndefined();
  });

  /** DSMR met Nederlandse namen, zoals op CT 101 (december 2026). */
  const kw = (naam: string) => ({ device_class: 'power', unit_of_measurement: 'kW', friendly_name: naam });
  const kwh = { device_class: 'energy', unit_of_measurement: 'kWh' };
  const NL_P1: HaState[] = [
    s('sensor.electricity_meter_verbruikt_vermogen', '0.312', kw('Electricity Meter Verbruikt vermogen')),
    s('sensor.electricity_meter_geproduceerd_vermogen', '1.554', kw('Electricity Meter Geproduceerd vermogen')),
    s('sensor.electricity_meter_verbruikt_vermogen_fase_l1', '0.1', kw('Electricity Meter Verbruikt vermogen fase L1')),
    s('sensor.electricity_meter_energieverbruik_tarief_1', '4123.4', kwh),
    s('sensor.electricity_meter_energieverbruik_tarief_2', '3890.1', kwh),
    s('sensor.electricity_meter_energieproductie_tarief_1', '1502.7', kwh),
    s('sensor.electricity_meter_energieproductie_tarief_2', '3311.0', kwh),
    s('sensor.electricity_meter_actief_tarief', '1', { device_class: 'enum' }),
  ];
  const metNlP1 = () => [...STATES.filter((x) => !x.entity_id.startsWith('sensor.electricity_meter_')), ...NL_P1];

  it('vindt de P1-meter met Nederlandse namen, zonder fasesensoren of de zon te verwarren', () => {
    const e = zoekEntiteiten(metNlP1());
    expect(e.netAfnameVermogen).toBe('sensor.electricity_meter_verbruikt_vermogen');
    expect(e.netTerugVermogen).toBe('sensor.electricity_meter_geproduceerd_vermogen');
    expect(e.netAfnameEnergie).toEqual([
      'sensor.electricity_meter_energieverbruik_tarief_1',
      'sensor.electricity_meter_energieverbruik_tarief_2',
    ]);
    expect(e.netTerugEnergie).toEqual([
      'sensor.electricity_meter_energieproductie_tarief_1',
      'sensor.electricity_meter_energieproductie_tarief_2',
    ]);
    expect(e.zonVermogen).toBe('sensor.envoy_122300000000_current_power_production');
  });

  it('valt terug op de vaste DSMR-id’s als device_class ontbreekt', () => {
    const e = zoekEntiteiten(NL_P1.map((x) => ({ ...x, attributes: {} })));
    expect(e.netAfnameVermogen).toBe(P1_TERUGVAL.netAfnameVermogen);
    expect(e.netTerugVermogen).toBe(P1_TERUGVAL.netTerugVermogen);
    expect(e.netAfnameEnergie).toEqual(P1_TERUGVAL.netAfnameEnergie);
    expect(e.netTerugEnergie).toEqual(P1_TERUGVAL.netTerugEnergie);
  });

  it('rekent het overschot van de Nederlandse P1-sensoren om van kW naar W', async () => {
    const lezer = new NepHa();
    lezer.states = async () => metNlP1();
    const m = await new HaBron({ lezer }).meting(NU);
    expect(m.nettoW).toBeCloseTo(1554 - 312);
    expect(m.verwachtKomendeUrenKwh).toBeNull();
    lezer.zonVerwachting = async () => ({ '2026-04-15T11:00:00Z': 1600, '2026-04-15T12:00:00Z': 1400 });
    expect((await new HaBron({ lezer }).meting(NU)).verwachtKomendeUrenKwh).toBe(3);
  });

  it('neemt voor een kamer nooit de buitentemperatuur van de thermostaat', () => {
    const t = (id: string, naam: string) => s(id, '10', { device_class: 'temperature', friendly_name: naam });
    const e = zoekEntiteiten([
      t('sensor.woonkamer_atag_thermostat_outside_temperature', 'Woonkamer Atag Thermostat Outside temperature'),
      t('sensor.woonkamer_atag_thermostat_temperature', 'Woonkamer Atag Thermostat Temperature'),
      t('sensor.woonkamer_weather_station_temperature', 'Woonkamer Weather Station Temperatuur'),
      s('sensor.woonkamer_weather_station_humidity', '48', { device_class: 'humidity' }),
      s('sensor.woonkamer_weather_station_carbon_dioxide', '640', { device_class: 'carbon_dioxide' }),
      t('sensor.slaapkamer_additional_indoor_module_temperature', 'Slaapkamer Temperatuur'),
      s('sensor.slaapkamer_additional_indoor_module_humidity', '55', { device_class: 'humidity' }),
    ]);
    expect(e.woonkamerTemperatuur).toBe('sensor.woonkamer_weather_station_temperature');
    expect(e.slaapkamerTemperatuur).toBe('sensor.slaapkamer_additional_indoor_module_temperature');
    expect(e.buitenTemperatuur).toBe('sensor.woonkamer_atag_thermostat_outside_temperature');
  });

  it('leest overschrijvingen en weigert onzin', () => {
    expect(leesOverschrijvingen('{"zonVermogen":"sensor.x"}', 'sensor.a, sensor.b')).toEqual({
      zonVermogen: 'sensor.x',
      panelen: ['sensor.a', 'sensor.b'],
    });
    expect(() => leesOverschrijvingen('{kapot', undefined)).toThrow(/geen geldige JSON/);
    expect(() => leesOverschrijvingen('{"panelen":"sensor.a"}', undefined)).toThrow(/panelen/);
  });

  it('noemt tien panelen Dak 1–8 en Plat 1–2', () => {
    expect(paneelNamen(10)).toEqual(['Dak 1', 'Dak 2', 'Dak 3', 'Dak 4', 'Dak 5', 'Dak 6', 'Dak 7', 'Dak 8', 'Plat 1', 'Plat 2']);
    expect(paneelNamen(2)).toEqual(['Paneel 1', 'Paneel 2']);
  });
});

describe('berekening', () => {
  it('rekent kW van de P1-meter om naar W', () => {
    expect(watt(s('sensor.p', '1.27', { unit_of_measurement: 'kW' }))).toBeCloseTo(1270);
    expect(watt(s('sensor.p', 'unavailable'))).toBeNull();
  });

  it('rekent zelfverbruik en besparing per Eneco-tijdvak', () => {
    const uren = energiePerUur(
      {
        zon: [{ start: uurStart(9), change: 1 }, { start: uurStart(12), change: 3 }],
        terug: [{ start: uurStart(12), change: 1.5 }],
        af: [{ start: uurStart(7), change: 0.4 }],
      },
      { zon: ['zon'], afname: ['af'], terug: ['terug'] },
    );
    expect(vandaagUitUren(uren)).toEqual({
      opgewektKwh: 4,
      verbruiktKwh: 2.9,
      teruggeleverdKwh: 1.5,
      vanNetKwh: 0.4,
      zelfverbruikProcent: 63,
      zelfvoorzienendProcent: 86,
      zelfVerbruiktKwh: { voordeel: 1.5, standaard: 1 },
    });
  });

  it('komt op de cijfers van het Energie-dashboard (ma 7 dec, 18:00)', () => {
    const dag = Date.parse('2026-12-06T23:00:00Z'); // 00:00 in Nederland
    const uur = (u: number) => dag + u * 3_600_000;
    const uren = energiePerUur(
      {
        zon: [
          { start: uur(9), change: 0.42 },
          { start: uur(11), change: 1.65 },
          { start: uur(13), change: 2.3 },
        ],
        af: [
          { start: uur(0), change: 2.1 },
          { start: uur(8), change: 1.1 },
          { start: uur(17), change: 3.0 },
        ],
        terug: [{ start: uur(13), change: 2.3 }],
      },
      { zon: ['zon'], afname: ['af'], terug: ['terug'] },
    );
    const v = vandaagUitUren(uren);
    expect([v.opgewektKwh, v.vanNetKwh, v.teruggeleverdKwh, v.verbruiktKwh]).toEqual([4.37, 6.2, 2.3, 8.27]);
    expect(v.zelfverbruikProcent).toBe(47);
    expect(v.zelfvoorzienendProcent).toBe(25);
  });

  it('toont de uurgrafiek van 00:00 tot nu, zonder verwachting', () => {
    const uren = new Map([[9, { opwek: 0.42, afname: 0.3, terug: 0 }]]);
    const g = urenVoorGrafiek(uren, 18);
    expect(g.map((u) => u.uur)).toEqual(Array.from({ length: 19 }, (_, i) => i));
    expect(g[9]).toEqual({ uur: 9, opgewektKwh: 0.42, verbruiktKwh: 0.72, verwachtKwh: null });
    expect(g.every((u) => u.verwachtKwh === null)).toBe(true);
  });

  it('leest de bronnen uit de energie-instellingen van HA', () => {
    expect(
      energieBronnenUitPrefs({
        energy_sources: [
          {
            type: 'grid',
            flow_from: [{ stat_energy_from: 'sensor.af_1' }, { stat_energy_from: 'sensor.af_2' }],
            flow_to: [{ stat_energy_to: 'sensor.terug_1' }],
          },
          { type: 'solar', stat_energy_from: 'sensor.dak_envoy_1_totale_energieproductie' },
          { type: 'gas', stat_energy_from: 'sensor.gas' },
        ],
      }),
    ).toEqual({ zon: ['sensor.dak_envoy_1_totale_energieproductie'], afname: ['sensor.af_1', 'sensor.af_2'], terug: ['sensor.terug_1'] });
    expect(energieBronnenUitPrefs(null)).toEqual({ zon: [], afname: [], terug: [] });
  });

  it('kent middernacht en 1 januari in Nederlandse tijd', () => {
    expect(middernacht(NU).toISOString()).toBe('2026-04-14T22:00:00.000Z');
    expect(middernacht(new Date('2026-12-06T23:30:00Z')).toISOString()).toBe('2026-12-06T23:00:00.000Z');
    expect(beginJaar(NU).toISOString()).toBe('2025-12-31T23:00:00.000Z');
  });
});

describe('HaBron', () => {
  it('maakt het overzicht uit live waarden', async () => {
    const ha = new NepHa();
    const o: Overzicht = await new HaBron({ lezer: ha }).overzicht(NU);
    expect(o.bron).toBe('live');
    expect(o.stroom).toEqual({ zonW: 2840, huisW: 1570, aircoW: null, terugleveringW: 1270, afnameW: 0 });
    expect(o.vandaag.opgewektKwh).toBe(4);
    expect(o.vandaag.zelfverbruikProcent).toBe(63);
    expect(o.vandaag.bespaardEuro).toBeCloseTo(1.5 * 0.23722 + 1 * 0.29138, 2);
    expect(o.weer).toMatchObject({ buitenC: 11.2, omschrijving: 'Half bewolkt', maxC: 14, minC: 6 });
    expect(o.weer.verwachting.map((d) => d.datum)).toEqual(['2026-04-16', '2026-04-17', '2026-04-18']);
    expect(o.kamers[0]).toMatchObject({ naam: 'Woonkamer', temperatuurC: 19.4, co2Ppm: 640, verloop24u: [18.9, 18.7, 19, 19.4] });
    expect(o.klimaat.map((k) => k.status)).toEqual(['Geen airco', 'Geen airco']);
    expect(o.panelen.map((p) => p.naam)).toEqual(['Paneel 1', 'Paneel 2', 'Paneel 3']);
    expect(o.zonnesturing.status).toBe('schaduw');
    expect(o.zonPerUur.find((u) => u.uur === 12)?.opgewektKwh).toBe(3);
    // Van 00:00 tot het huidige uur (13:42 NL), geen verwachting.
    expect(o.zonPerUur.map((u) => u.uur)).toEqual(Array.from({ length: 14 }, (_, i) => i));
    expect(o.zonPerUur.every((u) => u.verwachtKwh === null)).toBe(true);
    // Vraagt statistieken vanaf middernacht (NL) in kWh.
    const energie = ha.vragen.find((v) => v.soorten.includes('change'));
    expect(energie?.periode).toBe('hour');
    expect(energie?.start.toISOString()).toBe('2026-04-14T22:00:00.000Z');
  });

  it('maakt Energie met opbrengst per maand en per paneel', async () => {
    const e: Energie = await new HaBron({ lezer: new NepHa() }).energie(NU);
    expect(e.aircos).toEqual([]);
    expect(e.perMaand.jaar).toBe(2026);
    expect(e.perMaand.maanden.map((m) => m.kwh)).toEqual([105, null, null, 300, null, null, null, null, null, null, null, null]);
    expect(e.panelenVandaag).toEqual([
      { naam: 'Paneel 1', kwh: 1.4 },
      { naam: 'Paneel 2', kwh: 1.4 },
      { naam: 'Paneel 3', kwh: 1.4 },
    ]);
    expect(e.zonBestemming).toEqual({ aircoWoonkamerKwh: null, aircoSlaapkamerKwh: null, huisKwh: 2.5, netKwh: 1.5 });
  });

  it('maakt Energie voor gisteren: 00:00–24:00 NL per uur, totalen, geen verwachting of panelen', async () => {
    const ha = new NepHa();
    const morgenochtend = new Date('2026-04-16T09:00:00Z'); // 11:00 NL; gisteren = 15 april
    const e = await new HaBron({ lezer: ha }).energie(morgenochtend, 'gisteren');
    const vraag = ha.vragen.find((v) => v.soorten.includes('change') && v.periode === 'hour')!;
    expect(vraag.start.toISOString()).toBe('2026-04-14T22:00:00.000Z');
    expect(vraag.eind?.toISOString()).toBe('2026-04-15T22:00:00.000Z');
    expect(e).toMatchObject({ periode: 'gisteren', dag: '2026-04-15', heeftGegevens: true, verwachtTotaalKwh: null, panelenVandaag: [] });
    expect(e.perUur).toHaveLength(24);
    expect(e.perUur[12]).toMatchObject({ opgewektKwh: 3, verwachtKwh: null });
    expect(e.vandaag).toMatchObject({ opgewektKwh: 4, teruggeleverdKwh: 1.5, vanNetKwh: 0.4 });
    // Stroom nu blijft live.
    expect(e.stroom).toEqual((await new HaBron({ lezer: new NepHa() }).energie(morgenochtend)).stroom);
  });

  it('maakt Energie voor deze week: vanaf maandag 00:00 NL, per dag ma–zo, totalen en bespaard per tijdvak', async () => {
    const ha = new NepHa();
    const donderdag = new Date('2026-04-16T09:00:00Z'); // do 16 april 11:00 NL
    const e = await new HaBron({ lezer: ha }).energie(donderdag, 'week');
    const vraag = ha.vragen.find((v) => v.soorten.includes('change') && v.periode === 'hour')!;
    expect(vraag.start.toISOString()).toBe('2026-04-12T22:00:00.000Z'); // ma 13 april 00:00 NL
    expect(e).toMatchObject({ periode: 'week', dag: '2026-04-13', stap: 'dag', heeftGegevens: true, verwachtTotaalKwh: null, panelenVandaag: [] });
    expect(e.perUur.map((u) => u.label)).toEqual(['ma 13', 'di 14', 'wo 15', 'do 16', 'vr 17', 'za 18', 'zo 19']);
    // Alles in de fixture valt op woensdag 15 april.
    expect(e.perUur[2]).toMatchObject({ opgewektKwh: 4, verbruiktKwh: 2.9 });
    expect(e.perUur[0]).toMatchObject({ opgewektKwh: 0, verbruiktKwh: 0 });
    // Dagen die nog moeten komen: geen staaf.
    expect(e.perUur[4]).toMatchObject({ opgewektKwh: null, verbruiktKwh: null });
    expect(e.vandaag).toMatchObject({ opgewektKwh: 4, teruggeleverdKwh: 1.5, vanNetKwh: 0.4, zelfVerbruiktKwh: { voordeel: 1.5, standaard: 1 } });
  });

  it('maakt Energie voor deze maand (per dag) en dit jaar (per maand)', async () => {
    const nu = new Date('2026-04-16T09:00:00Z');
    const ha = new NepHa();
    const maand = await new HaBron({ lezer: ha }).energie(nu, 'maand');
    expect(ha.vragen.find((v) => v.soorten.includes('change') && v.periode === 'hour')!.start.toISOString()).toBe('2026-03-31T22:00:00.000Z');
    expect(maand.perUur).toHaveLength(30);
    expect(maand.perUur[14]).toMatchObject({ label: '15', opgewektKwh: 4 });
    const ha2 = new NepHa();
    const jaar = await new HaBron({ lezer: ha2 }).energie(nu, 'jaar');
    expect(ha2.vragen.find((v) => v.soorten.includes('change') && v.periode === 'hour')!.start.toISOString()).toBe('2025-12-31T23:00:00.000Z');
    expect(jaar).toMatchObject({ dag: '2026-01-01', stap: 'maand' });
    expect(jaar.perUur.map((u) => u.label)).toEqual(['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec']);
    expect(jaar.perUur[3]).toMatchObject({ opgewektKwh: 4 });
    expect(jaar.perUur[4]!.opgewektKwh).toBeNull();
  });

  it('rekent gisteren goed uit op de dag dat de zomertijd begon (23 uur)', async () => {
    const ha = new NepHa();
    await new HaBron({ lezer: ha }).energie(new Date('2026-03-30T10:00:00Z'), 'gisteren');
    const vraag = ha.vragen.find((v) => v.soorten.includes('change') && v.periode === 'hour')!;
    expect(vraag.start.toISOString()).toBe('2026-03-28T23:00:00.000Z');
    expect(vraag.eind?.toISOString()).toBe('2026-03-29T22:00:00.000Z');
  });

  it('meldt heeftGegevens: false als HA voor gisteren niets heeft', async () => {
    const ha = new NepHa();
    const orig = ha.statistieken.bind(ha);
    ha.statistieken = async (v) => (v.periode === 'hour' && v.soorten.includes('change') ? {} : orig(v));
    const e = await new HaBron({ lezer: ha }).energie(new Date('2026-04-16T09:00:00Z'), 'gisteren');
    expect(e.heeftGegevens).toBe(false);
  });

  it('gebruikt de bronnen van het Energie-dashboard en uurstatistieken vanaf 00:00 NL', async () => {
    const ha = new NepHa();
    ha.energieBronnen = async () => ({
      zon: ['sensor.envoy_122300000000_lifetime_energy_production'],
      afname: ['sensor.electricity_meter_energy_consumption_tarif_1'],
      terug: ['sensor.electricity_meter_energy_production_tarif_2'],
    });
    const bron = new HaBron({ lezer: ha });
    const winter = new Date('2026-12-07T17:00:00Z'); // 18:00 in Nederland
    await bron.energie(winter);
    const vraag = ha.vragen.find((v) => v.soorten.includes('change') && v.periode === 'hour')!;
    expect(vraag.start.toISOString()).toBe('2026-12-06T23:00:00.000Z');
    expect(vraag.eind?.toISOString()).toBe('2026-12-07T17:00:00.000Z');
    expect(vraag.ids).toEqual([
      'sensor.envoy_122300000000_lifetime_energy_production',
      'sensor.electricity_meter_energy_consumption_tarif_1',
      'sensor.electricity_meter_energy_production_tarif_2',
    ]);
    expect((await bron.energieBronnen(winter)).herkomst).toBe('energie-dashboard');
  });

  it('vindt de totale opwek van een Envoy met Nederlandse namen', () => {
    const e = zoekEntiteiten([
      s('sensor.dak_envoy_482327036751_huidige_stroomproductie', '0', { device_class: 'power', unit_of_measurement: 'W' }),
      s('sensor.dak_envoy_482327036751_energieproductie_vandaag', '4.37', { device_class: 'energy', unit_of_measurement: 'kWh' }),
      s('sensor.dak_envoy_482327036751_totale_energieproductie', '12.3', { device_class: 'energy', unit_of_measurement: 'MWh' }),
    ]);
    expect(e.zonVermogen).toBe('sensor.dak_envoy_482327036751_huidige_stroomproductie');
    expect(e.zonEnergie).toBe('sensor.dak_envoy_482327036751_totale_energieproductie');
  });

  it('gebruikt opgegeven panelen in plaats van de gevonden', async () => {
    const bron = new HaBron({
      lezer: new NepHa(),
      overschrijvingen: { panelen: [`sensor.inverter_${INVERTERS[2]}`, `sensor.inverter_${INVERTERS[0]}`] },
    });
    const e = await bron.entiteiten();
    expect(e.panelen).toEqual([`sensor.inverter_${INVERTERS[2]}`, `sensor.inverter_${INVERTERS[0]}`]);
    expect(e.panelenEnergie).toEqual([
      `sensor.inverter_${INVERTERS[2]}_energy_production_today`,
      `sensor.inverter_${INVERTERS[0]}_energy_production_today`,
    ]);
  });
});

describe('client', () => {
  it('maakt de WebSocket-url uit HA_URL', () => {
    expect(websocketUrl('http://192.168.1.211')).toBe('ws://192.168.1.211/api/websocket');
    expect(websocketUrl('https://ha.example.com/')).toBe('wss://ha.example.com/api/websocket');
  });

  it('vraagt alleen een weersverwachting op voor weer-entiteiten', async () => {
    const client = new HaWebSocketClient('http://127.0.0.1:9', 'test');
    await expect(client.weersverwachting('light.woonkamer')).rejects.toThrow(/Geen weer-entiteit/);
  });
});

describe('koppeling in de app', () => {
  let app: FastifyInstance | undefined;
  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  it('weigert HA_URL zonder HA_TOKEN', () => {
    expect(() => loadConfig({ CF_ACCESS_ENABLED: 'false', HA_URL: 'http://192.168.1.211' })).toThrow(/HA_TOKEN/);
  });

  it('meldt zonder Home Assistant dat de schermen voorbeelddata tonen', async () => {
    app = await buildApp({ config: loadConfig({ CF_ACCESS_ENABLED: 'false' }), logger: false });
    const res = await app.inject({ method: 'GET', url: '/api/koppeling' });
    expect(res.json<KoppelingStatus>()).toEqual({
      bron: 'voorbeeld',
      haUrl: null,
      verbonden: false,
      fout: null,
      entiteiten: null,
      energieBronnen: null,
      huis: null,
      ruimtes: null,
      ruimtesFout: null,
      zonVerwachting: null,
      atag: null,
    });
  });

  it('geeft 503 met uitleg als Home Assistant niet bereikbaar is', async () => {
    app = await buildApp({
      config: loadConfig({ CF_ACCESS_ENABLED: 'false' }),
      logger: false,
      bron: new HaBron({ lezer: new NepHa(true) }),
    });
    const res = await app.inject({ method: 'GET', url: '/api/overzicht' });
    expect(res.statusCode).toBe(503);
    expect(res.json<{ message: string }>().message).toBe('Home Assistant is niet bereikbaar: verbinding geweigerd');
  });
});
