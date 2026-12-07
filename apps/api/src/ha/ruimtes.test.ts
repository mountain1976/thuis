import { describe, expect, it } from 'vitest';
import Fastify from 'fastify';
import { leesHuisConfig } from '../huis.js';
import { voorbeeldBron } from '../bron.js';
import { schermRoutes } from '../routes/schermen.js';
import type { HaRegisters, HaState } from './client.js';
import { apparatenPerGebied, koppelingPerGebied } from './ruimtes.js';

const st = (entity_id: string, state: string, attributes: Record<string, unknown> = {}): HaState => ({ entity_id, state, attributes });

const CONFIG = leesHuisConfig(
  JSON.stringify({ verdiepingen: { beneden: ['woonkamer', 'keuken'], boven: ['slaapkamer', 'hal'], zolder: ['zolder'] } }),
);

const REG: HaRegisters = {
  gebieden: [
    { area_id: 'woonkamer', name: 'Woonkamer' },
    { area_id: 'slaapkamer', name: 'Slaapkamer' },
    { area_id: 'garage', name: 'Garage' },
  ],
  apparaten: [
    { id: 'hue-bank', area_id: 'woonkamer' },
    { id: 'stekker-1', area_id: 'woonkamer' },
  ],
  entiteiten: [
    { entity_id: 'light.bank', device_id: 'hue-bank' },
    { entity_id: 'switch.tv', device_id: 'stekker-1' },
    { entity_id: 'sensor.tv_vermogen', device_id: 'stekker-1' },
    { entity_id: 'switch.tv_led', device_id: 'stekker-1', entity_category: 'config' },
    { entity_id: 'light.nachtlamp', area_id: 'slaapkamer' },
    { entity_id: 'scene.woonkamer_avond', area_id: 'woonkamer' },
    { entity_id: 'switch.pomp', area_id: 'garage' },
  ],
};

const STATES = [
  st('light.bank', 'on', { friendly_name: 'Lamp bank', brightness: 153, color_temp_kelvin: 2700, supported_color_modes: ['color_temp'], min_color_temp_kelvin: 2200, max_color_temp_kelvin: 6500 }),
  st('switch.tv', 'on', { friendly_name: 'Stekker tv', device_class: 'outlet' }),
  st('sensor.tv_vermogen', '84.4', { device_class: 'power', unit_of_measurement: 'W' }),
  st('switch.tv_led', 'on'),
  st('light.nachtlamp', 'unavailable', { friendly_name: 'Nachtlamp' }),
  st('scene.woonkamer_avond', '2026-12-07T20:00:00Z', { friendly_name: 'Avond' }),
  st('switch.pomp', 'off', { friendly_name: 'Pomp' }),
  st('light.los', 'off', { friendly_name: 'Losse lamp' }),
  st('sensor.temperatuur', '20'),
];

describe('apparaten per gebied', () => {
  const ruimtes = apparatenPerGebied(STATES, REG, CONFIG);

  it('groepeert per gebied, sorteert op verdieping en herkent de soort', () => {
    expect(ruimtes.map((r) => [r.naam, r.verdieping])).toEqual([
      ['Woonkamer', 'beneden'],
      ['Slaapkamer', 'boven'],
      ['Garage', null],
      ['Zonder ruimte', null],
    ]);
    expect(ruimtes[0]!.apparaten).toEqual([
      { id: 'light.bank', naam: 'Lamp bank', soort: 'lamp', stand: 'aan', helderheidProcent: 60, kleurtemperatuurK: 2700, vermogenW: null, bedienbaar: true, dimbaar: true, kleurtemperatuurBereikK: [2200, 6500] },
      { id: 'switch.tv', naam: 'Stekker tv', soort: 'stekker', stand: 'aan', helderheidProcent: null, kleurtemperatuurK: null, vermogenW: 84, bedienbaar: false, dimbaar: false, kleurtemperatuurBereikK: null },
      { id: 'scene.woonkamer_avond', naam: 'Avond', soort: 'scene', stand: null, helderheidProcent: null, kleurtemperatuurK: null, vermogenW: null, bedienbaar: true, dimbaar: false, kleurtemperatuurBereikK: null },
    ]);
  });

  it('meldt in de koppeling per gebied wat niet beschikbaar is', () => {
    const k = koppelingPerGebied(ruimtes);
    expect(k[1]).toEqual({
      gebied: 'slaapkamer',
      naam: 'Slaapkamer',
      verdieping: 'boven',
      apparaten: [{ id: 'light.nachtlamp', soort: 'lamp', stand: 'niet beschikbaar' }],
      nietBeschikbaar: ['light.nachtlamp'],
    });
  });
});

describe('GET /api/verlichting', () => {
  it('is er niet voor gasten: verlichting verraadt of er iemand thuis is', async () => {
    const app = Fastify();
    app.decorateRequest('rol', null);
    app.addHook('onRequest', async (request) => {
      request.rol = 'gast';
    });
    await app.register(schermRoutes, { bron: voorbeeldBron });
    expect((await app.inject({ method: 'GET', url: '/verlichting' })).statusCode).toBe(403);
    await app.close();
  });
});
