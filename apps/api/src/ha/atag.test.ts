import { describe, expect, it } from 'vitest';
import { waterdrukNiveau } from '@thuis/shared';
import { cvKetel, verwarmTijden, zoekAtag } from './atag.js';
import { HaBron } from './bron.js';
import { historieUitAntwoord, type HaLezer, type HaRegisters, type HaState } from './client.js';

const s = (entity_id: string, state: string, attributes: Record<string, unknown> = {}): HaState => ({ entity_id, state, attributes });
const NU = new Date('2026-12-07T19:00:00Z'); // 20:00 NL
const CLIMATE = 'climate.woonkamer_atag_thermostat_atag';

const STATES = [
  s(CLIMATE, 'heat', { current_temperature: 19.43, temperature: 20, hvac_action: 'heating', friendly_name: 'Woonkamer Atag Thermostat Atag' }),
  s('water_heater.woonkamer_atag_thermostat_dhw', 'performance', { current_temperature: 51.6, temperature: 55, operation_mode: 'performance' }),
  s('sensor.woonkamer_atag_thermostat_ch_water_pressure', '1.62', { device_class: 'pressure', unit_of_measurement: 'bar' }),
  s('sensor.woonkamer_atag_thermostat_dhw_water_pressure', '2.9', { device_class: 'pressure', unit_of_measurement: 'bar' }),
  s('sensor.woonkamer_atag_thermostat_burning_hours', '4821.3', { unit_of_measurement: 'h' }),
  s('sensor.woonkamer_atag_thermostat_flame', '38', { unit_of_measurement: '%' }),
  s('sensor.woonkamer_atag_thermostat_outside_temperature', '6', { device_class: 'temperature' }),
  s('sensor.andere_pressure', '1013', { device_class: 'pressure' }),
];

const REG: HaRegisters = {
  gebieden: [],
  apparaten: [],
  entiteiten: [
    ...STATES.filter((x) => x.entity_id.includes('atag')).map((x) => ({ entity_id: x.entity_id, device_id: 'atag', platform: 'atag' })),
    { entity_id: 'sensor.andere_pressure', device_id: 'weer', platform: 'netatmo' },
  ],
};

describe('Atag-entiteiten', () => {
  it('vindt tapwater, cv-waterdruk (niet die van het tapwater), branderuren en vlam', () => {
    for (const reg of [REG, null]) {
      const a = zoekAtag(STATES, CLIMATE, reg)!;
      expect(a.tapwater).toBe('water_heater.woonkamer_atag_thermostat_dhw');
      expect(a.waterdruk).toBe('sensor.woonkamer_atag_thermostat_ch_water_pressure');
      expect(a.branderuren).toBe('sensor.woonkamer_atag_thermostat_burning_hours');
      expect(a.vlam).toBe('sensor.woonkamer_atag_thermostat_flame');
      expect(a.storing).toBeUndefined();
      expect(a.alle).not.toContain('sensor.andere_pressure');
    }
    expect(zoekAtag(STATES, undefined, REG)).toBeNull();
  });

  it('beoordeelt de waterdruk', () => {
    expect(waterdrukNiveau(0.8)).toBe('te-laag');
    expect(waterdrukNiveau(1.6)).toBe('goed');
    expect(waterdrukNiveau(2.8)).toBe('hoog');
  });
});

describe('verwarm-tijden uit de geschiedenis', () => {
  const t = (iso: string, actie: string) => ({ tijd: Date.parse(iso), state: 'heat', attributes: { hvac_action: actie } });
  const middernacht = new Date('2026-12-06T23:00:00Z');

  it('telt de minuten verwarmd vandaag en weet sinds wanneer hij verwarmt', () => {
    const h = [
      t('2026-12-06T22:30:00Z', 'heating'), // gisteren begonnen: telt vanaf 00:00
      t('2026-12-06T23:30:00Z', 'idle'),
      t('2026-12-07T18:35:00Z', 'heating'),
    ];
    expect(verwarmTijden(h, middernacht, NU)).toEqual({ verwarmdMin: 30 + 25, sinds: '2026-12-07T18:35:00.000Z', laatstVerwarmd: null });
  });

  it('geeft het eind van de laatste verwarmperiode als hij nu niet verwarmt', () => {
    const h = [t('2026-12-07T06:00:00Z', 'heating'), t('2026-12-07T07:10:00Z', 'idle')];
    expect(verwarmTijden(h, middernacht, NU)).toEqual({ verwarmdMin: 70, sinds: '2026-12-07T07:10:00.000Z', laatstVerwarmd: '2026-12-07T07:10:00.000Z' });
  });

  it('leest het compacte formaat van HA en neemt attributen over', () => {
    const h = historieUitAntwoord(
      { [CLIMATE]: [{ s: 'heat', a: { hvac_action: 'idle' }, lu: 1_765_134_000 }, { s: 'heat', lu: 1_765_137_600 }] },
      CLIMATE,
    );
    expect(h).toEqual([
      { tijd: 1_765_134_000_000, state: 'heat', attributes: { hvac_action: 'idle' } },
      { tijd: 1_765_137_600_000, state: 'heat', attributes: { hvac_action: 'idle' } },
    ]);
  });
});

describe('cv op Klimaat', () => {
  it('toont kamertemperatuur, setpoint, verwarmen, tapwater, waterdruk en branderuren', async () => {
    const lezer = {
      states: async () => STATES,
      statistieken: async () => ({}),
      weersverwachting: async () => [],
      registers: async () => REG,
      historie: async () => [{ tijd: Date.parse('2026-12-07T18:35:00Z'), state: 'heat', attributes: { hvac_action: 'heating' } }],
    } as unknown as HaLezer;
    const k = await new HaBron({ lezer }).klimaat(NU);
    expect(k.cv).toEqual({
      naam: 'Atag ONE',
      beschikbaar: true,
      kamerC: 19.4,
      doelC: 20,
      verwarmt: true,
      sinds: '2026-12-07T18:35:00.000Z',
      laatstVerwarmd: null,
      verwarmdVandaagMin: 25,
      tapwater: { temperatuurC: 52, doelC: 55, stand: 'performance' },
      waterdrukBar: 1.6,
      branderuren: 4821,
      vlamProcent: 38,
      storing: null,
      storingBekend: false,
      bedienen: 'uit',
    });
  });

  it('meldt niet-beschikbaar zonder waarden te verzinnen', () => {
    const a = zoekAtag([s(CLIMATE, 'unavailable')], CLIMATE, null)!;
    const cv = cvKetel(a, (id) => (id === CLIMATE ? s(CLIMATE, 'unavailable') : undefined), null);
    expect(cv).toMatchObject({ beschikbaar: false, kamerC: null, doelC: null, verwarmt: null, verwarmdVandaagMin: null, tapwater: null });
  });
});
