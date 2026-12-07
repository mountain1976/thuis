import { afterEach, describe, expect, it } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Beheer } from '@thuis/shared';
import { buildApp } from '../app.js';
import { loadConfig } from '../config.js';
import { HaBron } from '../ha/bron.js';
import type { HaLezer } from '../ha/client.js';
import { beheerRoutes } from './beheer.js';

let app: FastifyInstance | undefined;

afterEach(async () => {
  await app?.close();
  app = undefined;
});

async function metRol(rol: 'beheerder' | 'gast', opties: Partial<Parameters<typeof beheerRoutes>[1]> = {}) {
  app = Fastify();
  app.decorateRequest('rol', null);
  app.addHook('onRequest', async (request) => {
    request.rol = rol;
  });
  await app.register(beheerRoutes, { accessCheck: true, beheerders: ['a@example.com', 'b@example.com'], ha: null, ...opties });
  return app;
}

const nepHa = (states: { entity_id: string; state: string; attributes?: Record<string, unknown> }[]): HaLezer => ({
  states: async () => states.map((s) => ({ attributes: {}, ...s })),
  statistieken: async () => ({}),
  weersverwachting: async () => [],
});

describe('GET /api/beheer', () => {
  it('toont de beheerders en eerlijke status zonder Home Assistant', async () => {
    await metRol('beheerder');
    const res = await app!.inject({ method: 'GET', url: '/beheer', headers: { 'cf-ray': 'abc-AMS' } });
    expect(res.statusCode).toBe(200);
    const body = res.json<Beheer>();
    expect(body.gebruikers.map((g) => g.email)).toEqual(['a@example.com', 'b@example.com']);
    expect(body.beveiliging).toEqual([
      { naam: 'Cloudflare Access', waarde: 'Aan', toon: 'ok' },
      { naam: 'Tunnel naar mini pc', waarde: 'Verbonden', toon: 'ok' },
      { naam: 'Open poorten in router', waarde: 'Niet gecontroleerd', toon: 'onbekend' },
      { naam: 'Laatste back-up', waarde: 'Nog niet ingericht', toon: 'let-op' },
      { naam: 'Home Assistant', waarde: 'Niet gekoppeld · voorbeelddata', toon: 'let-op' },
    ]);
    expect(body.koppelingen).toEqual([]);
  });

  it('toont koppelingen en een klaarstaande update uit Home Assistant', async () => {
    const ha = new HaBron({
      lezer: nepHa([
        { entity_id: 'sensor.envoy_1_current_power_production', state: '0', attributes: { device_class: 'power' } },
        { entity_id: 'sensor.electricity_meter_power_consumption', state: '0.3', attributes: { device_class: 'power' } },
        { entity_id: 'update.home_assistant_core_update', state: 'on' },
      ]),
    });
    await metRol('beheerder', { ha });
    const body = (await app!.inject({ method: 'GET', url: '/beheer' })).json<Beheer>();
    expect(body.beveiliging.at(-1)).toEqual({ naam: 'Home Assistant', waarde: 'Update klaar', toon: 'let-op' });
    expect(body.koppelingen.map((k) => [k.naam, k.waarde])).toEqual([
      ['Enphase Envoy', 'Lokaal · 0 panelen'],
      ['P1-meter', 'Lokaal'],
      ['Netatmo', 'Niet gevonden'],
      ['Weer', 'Niet gevonden'],
      ['Daikin · Onecta', 'Nog geen airco’s'],
      ['Atag ONE', 'Nog niet in Home Assistant'],
    ]);
  });

  it('weigert een gast', async () => {
    await metRol('gast');
    expect((await app!.inject({ method: 'GET', url: '/beheer' })).statusCode).toBe(403);
  });

  it('zit in de beschermde scope van de app', async () => {
    app = await buildApp({ config: loadConfig({ CF_ACCESS_ENABLED: 'false' }), logger: false });
    const res = await app.inject({ method: 'GET', url: '/api/beheer' });
    expect(res.statusCode).toBe(200);
    expect(res.json<Beheer>().beveiliging[0]).toEqual({ naam: 'Cloudflare Access', waarde: 'Uit (alleen lokaal)', toon: 'let-op' });
  });
});
