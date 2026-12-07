import { describe, expect, it } from 'vitest';
import { LUCHT_STANDAARD } from '@thuis/shared';
import { leesHuisConfig } from '../huis.js';
import { HaBron } from './bron.js';
import type { HaLezer, HaState, HaStatistiekVraag } from './client.js';

const NU = new Date('2026-04-15T11:42:00Z');
const s = (entity_id: string, state: string, attributes: Record<string, unknown> = {}): HaState => ({ entity_id, state, attributes });

const STATES = [
  s('sensor.woonkamer_weather_station_temperature', '19.43', { device_class: 'temperature', friendly_name: 'Woonkamer Temperatuur' }),
  s('sensor.woonkamer_weather_station_carbon_dioxide', '823', { device_class: 'carbon_dioxide' }),
  s('sensor.woonkamer_weather_station_humidity', '48', { device_class: 'humidity' }),
  s('sensor.slaapkamer_additional_indoor_module_temperature', 'unavailable', { device_class: 'temperature', friendly_name: 'Slaapkamer Temperatuur' }),
  s('sensor.slaapkamer_additional_indoor_module_carbon_dioxide', '1520', { device_class: 'carbon_dioxide' }),
  s('sensor.slaapkamer_additional_indoor_module_humidity', 'unavailable', { device_class: 'humidity' }),
  s('weather.thuis', 'partlycloudy', { temperature: 11.2 }),
];

describe('Klimaat: binnenlucht uit Home Assistant', () => {
  it('geeft per kamer temperatuur, CO2, vocht en 24 uur gemiddelden; geen meting = null', async () => {
    const vragen: HaStatistiekVraag[] = [];
    const lezer = {
      states: async () => STATES,
      weersverwachting: async () => [],
      statistieken: async (v: HaStatistiekVraag) => {
        vragen.push(v);
        return {
          'sensor.woonkamer_weather_station_carbon_dioxide': [
            { start: Date.parse('2026-04-15T09:00:00Z'), mean: 700.4 },
            { start: Date.parse('2026-04-15T10:00:00Z'), mean: 812.6 },
          ],
          'sensor.woonkamer_weather_station_humidity': [{ start: Date.parse('2026-04-15T10:00:00Z'), mean: 47.6 }],
        };
      },
    } as unknown as HaLezer;
    const k = await new HaBron({ lezer }).klimaat(NU);
    expect(k.lucht.buiten.buitenC).toBe(11.2);
    expect(k.lucht.grenzen).toEqual(LUCHT_STANDAARD);
    const [woon, slaap] = k.lucht.kamers;
    expect(woon).toMatchObject({ kamer: 'woonkamer', temperatuurC: 19.4, co2Ppm: 823, vochtigheidProcent: 48 });
    expect(woon!.historie).toEqual([
      { tijd: '2026-04-15T09:00:00.000Z', temperatuurC: null, co2Ppm: 700, vochtigheidProcent: null },
      { tijd: '2026-04-15T10:00:00.000Z', temperatuurC: null, co2Ppm: 813, vochtigheidProcent: 48 },
    ]);
    expect(slaap).toMatchObject({ kamer: 'slaapkamer', temperatuurC: null, co2Ppm: 1520, vochtigheidProcent: null });
    const vraag = vragen.find((v) => v.ids.includes('sensor.woonkamer_weather_station_carbon_dioxide'))!;
    expect(vraag).toMatchObject({ periode: 'hour', soorten: ['mean'] });
    expect(vraag.start.toISOString()).toBe('2026-04-14T11:42:00.000Z');
  });

  it('neemt de drempels uit huis.json en weigert drempels in de verkeerde volgorde', () => {
    const basis = { verdiepingen: { beneden: [], boven: [], zolder: [] } };
    expect(leesHuisConfig(JSON.stringify(basis)).lucht).toEqual(LUCHT_STANDAARD);
    expect(leesHuisConfig(JSON.stringify({ ...basis, lucht: { co2: { uitstekendTot: 900 } } })).lucht.co2.uitstekendTot).toBe(900);
    expect(() => leesHuisConfig(JSON.stringify({ ...basis, lucht: { co2: { letOpTot: 900 } } }))).toThrow(/oplopen/);
    expect(() => leesHuisConfig(JSON.stringify({ ...basis, lucht: { vocht: { comfortMin: 70 } } }))).toThrow(/comfortMin/);
  });
});
