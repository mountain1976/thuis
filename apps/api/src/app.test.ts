import { afterEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { HealthResponse } from '@thuis/shared';
import { buildApp } from './app.js';
import { loadConfig } from './config.js';

let app: FastifyInstance | undefined;

afterEach(async () => {
  await app?.close();
  app = undefined;
});

describe('GET /api/health', () => {
  it('geeft status ok met versie en uptime', async () => {
    app = await buildApp({ config: loadConfig({ APP_VERSION: '1.2.3', CF_ACCESS_ENABLED: 'false' }), logger: false });

    const res = await app.inject({ method: 'GET', url: '/api/health' });

    expect(res.statusCode).toBe(200);
    const body = res.json<HealthResponse>();
    expect(body.status).toBe('ok');
    expect(body.version).toBe('1.2.3');
    expect(body.uptimeSeconds).toBeGreaterThanOrEqual(0);
    expect(() => new Date(body.time).toISOString()).not.toThrow();
  });

  it('geeft 404 voor onbekende API-routes', async () => {
    app = await buildApp({ config: loadConfig({ CF_ACCESS_ENABLED: 'false' }), logger: false });
    const res = await app.inject({ method: 'GET', url: '/api/bestaat-niet' });
    expect(res.statusCode).toBe(404);
  });
});

describe('loadConfig', () => {
  it('gebruikt standaardwaarden', () => {
    const config = loadConfig({ CF_ACCESS_ENABLED: 'false' });
    expect(config.port).toBe(3000);
    expect(config.host).toBe('0.0.0.0');
  });

  it('weigert een ongeldige poort', () => {
    expect(() => loadConfig({ PORT: 'abc', CF_ACCESS_ENABLED: 'false' })).toThrow(/PORT/);
  });
});
