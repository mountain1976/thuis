import { afterEach, describe, expect, it } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import {
  bespaardEuro,
  nettoTeruglevering,
  verdelingZon,
  voorbeeldEnergie,
  voorbeeldOverzicht,
  type Energie,
  type Klimaat,
  type Overzicht,
} from '@thuis/shared';
import { buildApp } from '../app.js';
import { voorbeeldBron } from '../bron.js';
import { loadConfig } from '../config.js';
import { schermRoutes } from './schermen.js';

let app: FastifyInstance | undefined;

afterEach(async () => {
  await app?.close();
  app = undefined;
});

async function lokaleApp(bron = voorbeeldBron) {
  return buildApp({ config: loadConfig({ CF_ACCESS_ENABLED: 'false' }), logger: false, bron });
}

describe('GET /api/overzicht', () => {
  it('geeft standaard de voorbeelddata uit het ontwerp', async () => {
    app = await lokaleApp();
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
    app = await lokaleApp({
      ...voorbeeldBron,
      overzicht: async () => ({ ...voorbeeldOverzicht(new Date()), bron: 'live' }),
    });
    const res = await app.inject({ method: 'GET', url: '/api/overzicht' });
    expect(res.json<Overzicht>().bron).toBe('live');
  });
});

describe('GET /api/energie', () => {
  it('geeft de voorbeelddata uit het ontwerp', async () => {
    app = await lokaleApp();
    const res = await app.inject({ method: 'GET', url: '/api/energie' });
    expect(res.statusCode).toBe(200);
    const body = res.json<Energie>();
    expect(body.vandaag.opgewektKwh).toBe(14.2);
    expect(body.perUur).toHaveLength(16);
    expect(body.perMaand.maanden).toHaveLength(12);
    expect(body.periode).toBe('vandaag');
  });

  it('geeft met ?periode=gisteren 24 uur van de vorige dag, zonder verwachting en panelen', async () => {
    app = await lokaleApp();
    const res = await app.inject({ method: 'GET', url: '/api/energie?periode=gisteren' });
    expect(res.statusCode).toBe(200);
    const body = res.json<Energie>();
    expect(body.periode).toBe('gisteren');
    expect(body.perUur.map((u) => u.uur)).toEqual(Array.from({ length: 24 }, (_, i) => i));
    expect(body.perUur.every((u) => u.verwachtKwh === null)).toBe(true);
    expect(body.verwachtTotaalKwh).toBeNull();
    expect(body.panelenVandaag).toEqual([]);
    // Stroom nu blijft live, ook voor gisteren.
    expect(body.stroom.zonW).toBe(2840);
  });

  it('weigert een onbekende periode met 400 en een Nederlandse melding', async () => {
    app = await lokaleApp();
    const res = await app.inject({ method: 'GET', url: '/api/energie?periode=morgen' });
    expect(res.statusCode).toBe(400);
    expect(res.json<{ message: string }>().message).toMatch(/vandaag, gisteren, week, maand of jaar/);
  });
});

describe('GET /api/klimaat', () => {
  it('geeft de airco’s en de regels van de zonnesturing', async () => {
    app = await lokaleApp();
    const res = await app.inject({ method: 'GET', url: '/api/klimaat' });
    expect(res.statusCode).toBe(200);
    const body = res.json<Klimaat>();
    expect(body.aircos.map((a) => a.naam)).toEqual(['Airco woonkamer', 'Airco slaapkamer']);
    expect(body.regels.ruimtes.woonkamer).toEqual({ prioriteit: 1, verwarmenTotC: 20, koelenTotC: 23, startOverschotW: 800 });
  });
});

describe('GET /api/logboek', () => {
  it('geeft het logboek, nieuwste eerst', async () => {
    app = await lokaleApp();
    const res = await app.inject({ method: 'GET', url: '/api/logboek' });
    expect(res.statusCode).toBe(200);
    const body = res.json<{ tijd: string; tekst: string }[]>();
    expect(body[0]?.tekst).toBe('Zonnesturing startte airco woonkamer · verwarmen naar 20°');
    expect(body).toHaveLength(4);
  });
});

describe('rechten', () => {
  it.each(['/overzicht', '/energie', '/klimaat', '/logboek'])('weigert een gast op %s (geen historie of logboek)', async (url) => {
    app = Fastify();
    app.decorateRequest('rol', null);
    app.addHook('onRequest', async (request) => {
      request.rol = 'gast';
    });
    await app.register(schermRoutes, { bron: voorbeeldBron });
    const res = await app.inject({ method: 'GET', url });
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

describe('besparing en teruglevering', () => {
  it('rekent bespaard zoals in het ontwerp: 6,6 × voordeel + 1,6 × standaard = € 2,03', () => {
    expect(bespaardEuro(voorbeeldEnergie(new Date()).vandaag.zelfVerbruiktKwh)).toBeCloseTo(2.03, 2);
  });

  it('netto teruglevering daalt na het einde van de saldering', () => {
    expect(nettoTeruglevering(new Date('2026-06-01T12:00:00Z'))).toBeCloseTo(0.01, 3);
    expect(nettoTeruglevering(new Date('2027-06-01T12:00:00Z'))).toBeCloseTo(0.02955, 5);
  });
});
