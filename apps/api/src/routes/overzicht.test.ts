import { afterEach, describe, expect, it } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import { verdelingZon, voorbeeldOverzicht, type Overzicht } from '@thuis/shared';
import { buildApp } from '../app.js';
import { loadConfig } from '../config.js';
import { overzichtRoutes } from './overzicht.js';

let app: FastifyInstance | undefined;

afterEach(async () => {
  await app?.close();
  app = undefined;
});

describe('GET /api/overzicht', () => {
  it('geeft standaard de voorbeelddata uit het ontwerp', async () => {
    app = await buildApp({ config: loadConfig({ CF_ACCESS_ENABLED: 'false' }), logger: false });
    const res = await app.inject({ method: 'GET', url: '/api/overzicht' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const body = res.json<Overzicht>();
    expect(body.bron).toBe('voorbeeld');
    expect(body.stroom.zonW).toBe(2840);
    expect(body.kamers.map((k) => k.naam)).toEqual(['Woonkamer', 'Slaapkamer']);
    expect(body.panelen).toHaveLength(10);
  });

  it('gebruikt een andere bron als die is meegegeven', async () => {
    const live: Overzicht = { ...voorbeeldOverzicht(new Date()), bron: 'live' };
    app = await buildApp({
      config: loadConfig({ CF_ACCESS_ENABLED: 'false' }),
      logger: false,
      overzichtBron: { overzicht: async () => live },
    });
    const res = await app.inject({ method: 'GET', url: '/api/overzicht' });
    expect(res.json<Overzicht>().bron).toBe('live');
  });

  it('weigert een gast (geen historie of logboek)', async () => {
    app = Fastify();
    app.decorateRequest('rol', null);
    app.addHook('onRequest', async (request) => {
      request.rol = 'gast';
    });
    await app.register(overzichtRoutes, { bron: { overzicht: async (nu) => voorbeeldOverzicht(nu) } });
    const res = await app.inject({ method: 'GET', url: '/overzicht' });
    expect(res.statusCode).toBe(403);
  });
});

describe('verdelingZon', () => {
  it('verdeelt de zonnestroom zoals in het ontwerp (22 / 33 / 45)', () => {
    expect(verdelingZon({ zonW: 2840, huisW: 620, aircoW: 950, terugleveringW: 1270, afnameW: 0 })).toEqual({
      huis: 22,
      airco: 33,
      net: 45,
    });
  });

  it('rekent alleen het zon-deel als het huis meer vraagt dan de zon levert', () => {
    expect(verdelingZon({ zonW: 500, huisW: 800, aircoW: null, terugleveringW: 0, afnameW: 300 })).toEqual({
      huis: 100,
      airco: 0,
      net: 0,
    });
  });

  it('geeft null zonder zon', () => {
    expect(verdelingZon({ zonW: 0, huisW: 400, aircoW: null, terugleveringW: 0, afnameW: 400 })).toBeNull();
  });
});
