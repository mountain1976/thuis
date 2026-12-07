import { describe, expect, it } from 'vitest';
import Fastify from 'fastify';
import { leesHuisConfig } from '../huis.js';
import type { HaLezer, HaRegisters, HaState } from '../ha/client.js';
import { openOpslag } from '../opslag.js';
import { Auditlog } from './audit.js';
import { Bediening } from './bediening.js';
import type { Schakelaar } from './schakelclient.js';
import { serviceVoor, TOEGESTANE_SERVICES, type ServiceAanroep } from './whitelist.js';
import { auditRoutes, bedieningRoutes } from '../routes/bediening.js';

const CONFIG = leesHuisConfig(
  JSON.stringify({
    verdiepingen: { beneden: ['woonkamer'], boven: [], zolder: [] },
    bediening: { apparaten: { 'switch.tv': { bedienbaar: true }, 'light.kast': { bedienbaar: false } } },
  }),
);

const REG: HaRegisters = {
  gebieden: [{ area_id: 'woonkamer', name: 'Woonkamer' }],
  apparaten: [],
  entiteiten: ['light.bank', 'light.kast', 'switch.tv', 'switch.pomp', 'scene.avond', 'light.weg'].map((entity_id) => ({
    entity_id,
    area_id: 'woonkamer',
  })),
};

/** Nep-HA: houdt states bij; schakel() past ze aan (tenzij de lamp "dood" is). */
function nepHa(dood: string[] = []) {
  const states = new Map<string, HaState>(
    [
      { entity_id: 'light.bank', state: 'on', attributes: { brightness: 255, supported_color_modes: ['color_temp'], min_color_temp_kelvin: 2200, max_color_temp_kelvin: 6500, color_temp_kelvin: 3000 } },
      { entity_id: 'light.kast', state: 'on', attributes: {} },
      { entity_id: 'switch.tv', state: 'on', attributes: { device_class: 'outlet' } },
      { entity_id: 'switch.pomp', state: 'on', attributes: {} },
      { entity_id: 'scene.avond', state: 'unknown', attributes: {} },
      { entity_id: 'light.weg', state: 'unavailable', attributes: {} },
    ].map((s) => [s.entity_id, s as HaState]),
  );
  const aanroepen: ServiceAanroep[] = [];
  const lezer = { states: async () => [...states.values()], registers: async () => REG } as unknown as HaLezer;
  const schakelaar: Schakelaar = {
    async schakel(a) {
      aanroepen.push(a);
      if (dood.includes(a.entityId)) return;
      const s = states.get(a.entityId)!;
      if (a.service.endsWith('turn_off')) s.state = 'off';
      if (a.service.endsWith('turn_on') && !a.entityId.startsWith('scene.')) {
        s.state = 'on';
        if (a.data.brightness_pct) s.attributes.brightness = Math.round((a.data.brightness_pct / 100) * 255);
        if (a.data.color_temp_kelvin) s.attributes.color_temp_kelvin = a.data.color_temp_kelvin;
      }
    },
  };
  return { lezer, schakelaar, aanroepen, states };
}

function maak(opties: { dood?: string[]; uit?: boolean; maxPerMinuut?: number } = {}) {
  const ha = nepHa(opties.dood);
  const audit = new Auditlog(openOpslag(':memory:'));
  const bediening = new Bediening({
    lezer: ha.lezer,
    schakelaar: ha.schakelaar,
    audit,
    huis: CONFIG,
    uit: opties.uit ?? false,
    maxPerMinuut: opties.maxPerMinuut,
    slaap: async () => {},
    stapMs: 1,
    wachtMs: 3,
  });
  return { ...ha, audit, bediening };
}

describe('whitelist', () => {
  it('kent alleen de vijf toegestane services', () => {
    expect([...TOEGESTANE_SERVICES]).toEqual(['light.turn_on', 'light.turn_off', 'switch.turn_on', 'switch.turn_off', 'scene.turn_on']);
  });

  it('vertaalt acties naar services en weigert de rest', () => {
    expect(serviceVoor('light.bank', 'helderheid', 40, null)).toEqual({ service: 'light.turn_on', entityId: 'light.bank', data: { brightness_pct: 40 } });
    expect(serviceVoor('switch.tv', 'uit', undefined, null)).toMatchObject({ service: 'switch.turn_off' });
    expect(serviceVoor('scene.avond', 'activeer', undefined, null)).toMatchObject({ service: 'scene.turn_on' });
    expect(serviceVoor('lock.voordeur', 'uit', undefined, null)).toHaveProperty('fout');
    expect(serviceVoor('climate.atag', 'aan', undefined, null)).toHaveProperty('fout');
    expect(serviceVoor('switch.tv', 'helderheid', 50, null)).toHaveProperty('fout');
    expect(serviceVoor('light.bank', 'helderheid', 0, null)).toHaveProperty('fout');
    expect(serviceVoor('light.bank', 'kleurtemperatuur', 9000, [2200, 6500])).toHaveProperty('fout');
  });
});

describe('Bediening', () => {
  it('schakelt een lamp, leest de echte stand terug en schrijft het auditlog', async () => {
    const { bediening, audit } = maak();
    const u = await bediening.voer('arjan@example.com', { apparaat: 'light.bank', actie: 'helderheid', waarde: 40 });
    expect(u.gelukt).toBe(true);
    expect(u.apparaten[0]).toMatchObject({ id: 'light.bank', stand: 'aan', helderheidProcent: 40 });
    expect(audit.lijst()[0]).toMatchObject({ wie: 'arjan@example.com', apparaat: 'light.bank', actie: 'helderheid 40', oud: 'aan 100% 3000 K', nieuw: 'aan 40% 3000 K', gelukt: true });
  });

  it('meldt "reageert niet" als HA de stand niet verandert', async () => {
    const { bediening, audit } = maak({ dood: ['light.bank'] });
    const u = await bediening.voer('a', { apparaat: 'light.bank', actie: 'uit' });
    expect(u.gelukt).toBe(false);
    expect(u.melding).toMatch(/^Lamp .* reageert niet/);
    expect(u.apparaten[0]!.stand).toBe('aan');
    expect(audit.lijst()[0]).toMatchObject({ gelukt: false, oud: 'aan 100% 3000 K', nieuw: 'aan 100% 3000 K' });
  });

  it('bedient alleen wat op bedienbaar staat (ook niet via de API om te zeilen)', async () => {
    const { bediening, aanroepen } = maak();
    await expect(bediening.voer('a', { apparaat: 'switch.pomp', actie: 'uit' })).rejects.toMatchObject({ status: 403 });
    await expect(bediening.voer('a', { apparaat: 'light.kast', actie: 'uit' })).rejects.toMatchObject({ status: 403 });
    await expect(bediening.voer('a', { apparaat: 'lock.voordeur', actie: 'uit' })).rejects.toMatchObject({ status: 404 });
    await expect(bediening.voer('a', { apparaat: 'light.weg', actie: 'aan' })).rejects.toMatchObject({ status: 409 });
    expect(aanroepen).toEqual([]);
    expect((await bediening.voer('a', { apparaat: 'switch.tv', actie: 'uit' })).gelukt).toBe(true);
  });

  it('"alles uit" vraagt bevestiging en schakelt alleen bedienbare apparaten', async () => {
    const { bediening, aanroepen, states } = maak();
    await expect(bediening.ruimteUit('a', { gebied: 'woonkamer', bevestigd: false })).rejects.toMatchObject({ status: 400 });
    const u = await bediening.ruimteUit('a', { gebied: 'woonkamer', bevestigd: true });
    expect(u.gelukt).toBe(true);
    expect(aanroepen.map((a) => a.entityId).sort()).toEqual(['light.bank', 'switch.tv']);
    expect(states.get('switch.pomp')!.state).toBe('on');
    expect(states.get('light.kast')!.state).toBe('on');
  });

  it('noodstop BEDIENEN_UIT blokkeert alles', async () => {
    const { bediening, aanroepen } = maak({ uit: true });
    await expect(bediening.voer('a', { apparaat: 'light.bank', actie: 'uit' })).rejects.toMatchObject({ status: 503 });
    await expect(bediening.ruimteUit('a', { gebied: 'woonkamer', bevestigd: true })).rejects.toMatchObject({ status: 503 });
    expect(aanroepen).toEqual([]);
  });

  it('heeft een rate limit per gebruiker', async () => {
    const { bediening } = maak({ maxPerMinuut: 2 });
    await bediening.voer('a', { apparaat: 'light.bank', actie: 'uit' });
    await bediening.voer('a', { apparaat: 'light.bank', actie: 'aan' });
    await expect(bediening.voer('a', { apparaat: 'light.bank', actie: 'uit' })).rejects.toMatchObject({ status: 429 });
    expect((await bediening.voer('b', { apparaat: 'light.bank', actie: 'uit' })).gelukt).toBe(true);
  });
});

describe('routes', () => {
  async function app(rol: 'beheerder' | 'gast') {
    const m = maak();
    const a = Fastify();
    a.decorateRequest('rol', null);
    a.decorateRequest('accessUser', null);
    a.addHook('onRequest', async (r) => {
      r.rol = rol;
    });
    await a.register(bedieningRoutes, { bediening: m.bediening });
    await a.register(auditRoutes, { lijst: () => m.audit.lijst() });
    return { a, ...m };
  }

  it('gast krijgt 403 op bedienen en het auditlog, en er wordt niets geschakeld', async () => {
    const { a, aanroepen } = await app('gast');
    const r1 = await a.inject({ method: 'POST', url: '/bediening', payload: { apparaat: 'light.bank', actie: 'uit' } });
    const r2 = await a.inject({ method: 'POST', url: '/bediening/ruimte-uit', payload: { gebied: 'woonkamer', bevestigd: true } });
    const r3 = await a.inject({ method: 'GET', url: '/auditlog' });
    expect([r1.statusCode, r2.statusCode, r3.statusCode]).toEqual([403, 403, 403]);
    expect(aanroepen).toEqual([]);
    await a.close();
  });

  it('beheerder stuurt alleen apparaat en actie; een vrije service wordt genegeerd', async () => {
    const { a, aanroepen } = await app('beheerder');
    const r = await a.inject({ method: 'POST', url: '/bediening', payload: { apparaat: 'light.bank', actie: 'uit', service: 'lock.unlock' } });
    expect(r.statusCode).toBe(200);
    expect(aanroepen).toEqual([{ service: 'light.turn_off', entityId: 'light.bank', data: {} }]);
    expect((await a.inject({ method: 'POST', url: '/bediening', payload: { apparaat: 'light.bank', actie: 'ontgrendel' } })).statusCode).toBe(400);
    expect((await a.inject({ method: 'GET', url: '/auditlog' })).json()).toHaveLength(1);
    await a.close();
  });
});
