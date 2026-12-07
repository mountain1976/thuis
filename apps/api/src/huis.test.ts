import { describe, expect, it } from 'vitest';
import { aircoBalk } from '@thuis/shared';
import { HaBron } from './ha/bron.js';
import type { HaLezer, HaRegisters, HaState } from './ha/client.js';
import { laadHuisConfig, leesHuisConfig, verdiepingVan, type HuisConfig } from './huis.js';

const CONFIG: HuisConfig = leesHuisConfig(
  JSON.stringify({
    verdiepingen: { beneden: ['Woonkamer', 'keuken'], boven: ['slaapkamer', 'hal'], zolder: ['zolder'] },
    aircos: { woonkamer: 'climate.daikin_woonkamer', slaapkamer: 'climate.daikin_slaapkamer' },
  }),
);

const st = (entity_id: string, state: string, attributes: Record<string, unknown> = {}): HaState => ({ entity_id, state, attributes });

const REGISTERS: HaRegisters = {
  gebieden: [
    { area_id: 'woonkamer', name: 'Woonkamer' },
    { area_id: 'slaapkamer', name: 'Slaapkamer' },
    { area_id: 'zolder', name: 'Zolder' },
    { area_id: 'garage', name: 'Garage' },
  ],
  apparaten: [{ id: 'hue-1', area_id: 'woonkamer' }],
  entiteiten: [
    { entity_id: 'light.bank', device_id: 'hue-1' },
    { entity_id: 'light.plafond_slaapkamer', area_id: 'slaapkamer' },
    { entity_id: 'light.zolder', area_id: 'zolder' },
    { entity_id: 'light.garage', area_id: 'garage' },
  ],
};

function nep(states: HaState[], registers?: () => Promise<HaRegisters>): HaLezer {
  return {
    states: async () => states,
    statistieken: async () => ({}),
    weersverwachting: async () => [],
    ...(registers ? { registers } : {}),
  };
}

describe('huisconfiguratie', () => {
  it('leest het meegeleverde huis.json', () => {
    const c = laadHuisConfig(undefined);
    expect(c.verdiepingen.boven).toEqual(['slaapkamer', 'hal']);
    expect(c.verdiepingen.zolder).toEqual(['zolder']);
    expect(c.aircos).toEqual({ woonkamer: null, slaapkamer: null });
  });

  it('koppelt een gebied op naam of id aan een verdieping, hoofdletters maken niet uit', () => {
    expect(verdiepingVan(CONFIG, { id: 'abc123', naam: 'Keuken' })).toBe('beneden');
    expect(verdiepingVan(CONFIG, { id: 'hal', naam: 'Overloop' })).toBe('boven');
    expect(verdiepingVan(CONFIG, { id: 'garage', naam: 'Garage' })).toBeNull();
  });

  it('weigert een kapotte configuratie', () => {
    expect(() => leesHuisConfig('{kapot')).toThrow(/geen geldige JSON/);
    expect(() => leesHuisConfig('{"verdiepingen":{"beneden":"woonkamer"}}')).toThrow(/beneden/);
    expect(() => leesHuisConfig('{"verdiepingen":{},"aircos":{"woonkamer":"light.x"}}')).toThrow(/climate/);
  });
});

describe('airco-balk', () => {
  it('volgt hvac_action, met hvac_mode als terugval', () => {
    expect(aircoBalk('heat', { hvac_action: 'heating' })).toBe('verwarmen');
    expect(aircoBalk('cool', { hvac_action: 'cooling' })).toBe('koelen');
    expect(aircoBalk('heat', { hvac_action: 'idle' })).toBeNull();
    expect(aircoBalk('cool')).toBe('koelen');
    expect(aircoBalk('heat')).toBe('verwarmen');
    expect(aircoBalk('off', { hvac_action: 'heating' })).toBeNull();
    expect(aircoBalk(undefined)).toBeNull();
  });
});

describe('stand van het huis uit Home Assistant', () => {
  const states = [
    st('light.bank', 'on'),
    st('light.plafond_slaapkamer', 'off'),
    st('light.zolder', 'off'),
    st('light.garage', 'on'),
    st('light.zonder_gebied', 'on'),
    st('climate.daikin_woonkamer', 'heat', { hvac_action: 'heating' }),
    st('climate.daikin_slaapkamer', 'cool'),
  ];

  it('licht per verdieping via de gebieden, airco-balken uit huis.json', async () => {
    const bron = new HaBron({ lezer: nep(states, async () => REGISTERS), huis: CONFIG });
    expect(await bron.huisStand(new Date())).toEqual({
      licht: { beneden: true, boven: false, zolder: false },
      airco: { woonkamer: 'verwarmen', slaapkamer: 'koelen' },
    });
    const k = await bron.huisKoppeling();
    expect(k.verdiepingen.beneden).toEqual([{ lamp: 'light.bank', gebied: 'Woonkamer', aan: true }]);
    expect(k.zonderVerdieping.map((l) => l.lamp)).toEqual(['light.garage', 'light.zonder_gebied']);
  });

  it('zonder airco in huis.json: geen balk, ook al is er een climate-entiteit', async () => {
    const zonder = { ...CONFIG, aircos: { woonkamer: null, slaapkamer: null } };
    const bron = new HaBron({ lezer: nep(states, async () => REGISTERS), huis: zonder });
    expect((await bron.huisStand(new Date())).airco).toEqual({ woonkamer: null, slaapkamer: null });
  });

  it('zonder gebieden blijft het licht onbekend (ramen donker)', async () => {
    const bron = new HaBron({ lezer: nep(states), huis: CONFIG });
    expect((await bron.huisStand(new Date())).licht).toEqual({ beneden: null, boven: null, zolder: null });
    expect((await bron.huisKoppeling()).fout).toBe('gebieden niet beschikbaar');
  });
});
