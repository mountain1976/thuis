import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from './app.js';
import { loadConfig } from './config.js';

let dist: string;
let app: FastifyInstance | undefined;

beforeAll(() => {
  dist = mkdtempSync(join(tmpdir(), 'thuis-web-'));
  mkdirSync(join(dist, 'assets'));
  writeFileSync(join(dist, 'index.html'), '<!doctype html><title>Thuis</title>');
  writeFileSync(join(dist, 'sw.js'), '// sw');
  writeFileSync(join(dist, 'assets', 'app-123.js'), 'console.log(1)');
});

afterAll(() => rmSync(dist, { recursive: true, force: true }));

afterEach(async () => {
  await app?.close();
  app = undefined;
});

const start = async () =>
  (app = await buildApp({
    config: loadConfig({ CF_ACCESS_ENABLED: 'false', WEB_DIST_DIR: dist }),
    logger: false,
  }));

describe('statische web-app', () => {
  it('serveert index.html op /', async () => {
    const res = await (await start()).inject({ method: 'GET', url: '/' });
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain('<title>Thuis</title>');
  });

  it('valt terug op index.html voor app-routes', async () => {
    const res = await (await start()).inject({ method: 'GET', url: '/instellingen' });
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain('<title>Thuis</title>');
  });

  it('geeft een JSON-404 voor onbekende API-routes', async () => {
    const res = await (await start()).inject({ method: 'GET', url: '/api/onbekend' });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ error: 'Not Found' });
  });

  it('laat de service worker niet cachen en assets wel', async () => {
    const a = await start();
    const sw = await a.inject({ method: 'GET', url: '/sw.js' });
    expect(sw.headers['cache-control']).toBe('no-cache');
    const asset = await a.inject({ method: 'GET', url: '/assets/app-123.js' });
    expect(asset.headers['cache-control']).toContain('immutable');
  });

  it('blijft de API gewoon bedienen', async () => {
    const res = await (await start()).inject({ method: 'GET', url: '/api/health' });
    expect(res.statusCode).toBe(200);
  });
});
