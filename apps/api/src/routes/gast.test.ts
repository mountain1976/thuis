import { afterEach, describe, expect, it } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import { voorbeeldOverzicht, type GastWeergave } from '@thuis/shared';
import { voorbeeldBron } from '../bron.js';
import { gastRoutes, naarGast } from './gast.js';

let app: FastifyInstance | undefined;
afterEach(async () => {
  await app?.close();
  app = undefined;
});

describe('naarGast', () => {
  it('geeft alleen huidige waarden en standen, zoals App-Gast', () => {
    expect(naarGast(voorbeeldOverzicht(new Date('2026-04-15T11:42:00Z')))).toEqual({
      zonW: 2840,
      opgewektVandaagKwh: 14.2,
      ruimtes: [
        { naam: 'Woonkamer', temperatuurC: 19.4, stand: 'Airco verwarmt · doel 20°', modus: 'verwarmen' },
        { naam: 'Slaapkamer', temperatuurC: 17.8, stand: 'Airco uit', modus: 'uit' },
        { naam: 'Cv', temperatuurC: 19.4, stand: 'Ketel uit · doel 19°', modus: 'uit' },
      ],
      geldigTot: null,
    });
  });

  it('lekt geen historie, logboek of uitleg van de zonnesturing', () => {
    const json = JSON.stringify(naarGast(voorbeeldOverzicht(new Date())));
    for (const woord of ['verloop', 'logboek', 'Gestart', 'overschot', 'Back-up', 'Partner', 'zonnesturing']) {
      expect(json).not.toContain(woord);
    }
  });
});

describe('GET /api/gast', () => {
  it('is bereikbaar voor een gast', async () => {
    app = Fastify();
    app.decorateRequest('rol', null);
    app.addHook('onRequest', async (request) => {
      request.rol = 'gast';
    });
    await app.register(gastRoutes, { bron: voorbeeldBron });
    const res = await app.inject({ method: 'GET', url: '/gast' });
    expect(res.statusCode).toBe(200);
    expect(res.json<GastWeergave>().zonW).toBe(2840);
  });
});

describe('gasten en verlichting', () => {
  it('geeft een gast nooit brandende ramen of lampen: verlichting verraadt of er iemand thuis is', async () => {
    // Ook als de energiegegevens licht aan melden, zit er niets van in de gastweergave.
    const bron = {
      ...voorbeeldBron,
      energie: async (nu: Date) => ({
        ...(await voorbeeldBron.energie(nu)),
        huis: { licht: { beneden: true, boven: true, zolder: true }, airco: { woonkamer: 'verwarmen' as const, slaapkamer: null } },
      }),
    };
    app = Fastify();
    app.decorateRequest('rol', null);
    app.addHook('onRequest', async (request) => {
      request.rol = 'gast';
    });
    await app.register(gastRoutes, { bron });
    const body = (await app.inject({ method: 'GET', url: '/gast' })).json<GastWeergave>();
    expect(Object.keys(body).sort()).toEqual(['geldigTot', 'opgewektVandaagKwh', 'ruimtes', 'zonW']);
    const json = JSON.stringify(body);
    for (const woord of ['licht', 'raam', 'ramen', 'light.', 'lamp', 'huis', 'beneden', 'boven', 'zolder']) {
      expect(json).not.toContain(woord);
    }
  });
});
