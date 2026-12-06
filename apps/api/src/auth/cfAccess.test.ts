import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair, type CryptoKey } from 'jose';
import type { HealthResponse, MeResponse } from '@thuis/shared';
import { buildApp } from '../app.js';
import { loadConfig } from '../config.js';
import { ACCESS_HEADER, createAccessVerifier, type AccessVerifier } from './cfAccess.js';

const TEAM = 'https://thuis-test.cloudflareaccess.com';
const AUD = 'test-aud-tag';

let privateKey: CryptoKey;
let otherKey: CryptoKey;
let verifier: AccessVerifier;
let app: FastifyInstance | undefined;

beforeAll(async () => {
  const pair = await generateKeyPair('RS256');
  privateKey = pair.privateKey;
  otherKey = (await generateKeyPair('RS256')).privateKey;
  const jwk = { ...(await exportJWK(pair.publicKey)), kid: 'test', alg: 'RS256' };
  verifier = createAccessVerifier({
    teamDomain: TEAM,
    audience: AUD,
    keys: createLocalJWKSet({ keys: [jwk] }),
  });
});

afterEach(async () => {
  await app?.close();
  app = undefined;
});

function sign(
  overrides: { aud?: string; iss?: string; exp?: string | number; key?: CryptoKey; email?: string } = {},
): Promise<string> {
  return new SignJWT({ email: overrides.email ?? 'beheerder@example.com' })
    .setProtectedHeader({ alg: 'RS256', kid: 'test' })
    .setSubject('user-1')
    .setIssuer(overrides.iss ?? TEAM)
    .setAudience(overrides.aud ?? AUD)
    .setIssuedAt()
    .setExpirationTime(overrides.exp ?? '5m')
    .sign(overrides.key ?? privateKey);
}

async function appWithAccess(): Promise<FastifyInstance> {
  const config = loadConfig({
    CF_ACCESS_ENABLED: 'true',
    CF_ACCESS_TEAM_DOMAIN: TEAM,
    CF_ACCESS_AUD: AUD,
    BEHEERDERS: 'Beheerder@Example.com, partner@example.com',
  });
  return buildApp({ config, logger: false, accessVerifier: verifier });
}

describe('Cloudflare Access-controle aan', () => {
  it('laat /api/health zonder token door', async () => {
    app = await appWithAccess();
    const res = await app.inject({ method: 'GET', url: '/api/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json<HealthResponse>().accessCheck).toBe(true);
  });

  it('weigert een verzoek zonder token', async () => {
    app = await appWithAccess();
    const res = await app.inject({ method: 'GET', url: '/api/me' });
    expect(res.statusCode).toBe(401);
    expect(res.json()).toMatchObject({ error: 'Unauthorized' });
  });

  it('accepteert een geldige token en geeft het e-mailadres', async () => {
    app = await appWithAccess();
    const res = await app.inject({
      method: 'GET',
      url: '/api/me',
      headers: { [ACCESS_HEADER]: await sign() },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json<MeResponse>()).toEqual({ email: 'beheerder@example.com', rol: 'beheerder', accessCheck: true });
  });

  it.each([
    ['verkeerde audience', () => ({ aud: 'andere-app' })],
    ['verkeerde issuer', () => ({ iss: 'https://kwaadwillend.cloudflareaccess.com' })],
    ['verlopen token', () => ({ exp: Math.floor(Date.now() / 1000) - 60 })],
    ['verkeerde sleutel', () => ({ key: otherKey })],
  ] as const)('weigert een token met %s', async (_name, overrides) => {
    app = await appWithAccess();
    const res = await app.inject({
      method: 'GET',
      url: '/api/me',
      headers: { [ACCESS_HEADER]: await sign(overrides()) },
    });
    expect(res.statusCode).toBe(401);
  });

  it('weigert een geldige token van iemand die niet in de gebruikerslijst staat', async () => {
    app = await appWithAccess();
    const res = await app.inject({
      method: 'GET',
      url: '/api/me',
      headers: { [ACCESS_HEADER]: await sign({ email: 'onbekend@example.com' }) },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json()).toMatchObject({ error: 'Forbidden' });
  });

  it('weigert rommel in de header', async () => {
    app = await appWithAccess();
    const res = await app.inject({
      method: 'GET',
      url: '/api/me',
      headers: { [ACCESS_HEADER]: 'geen-jwt' },
    });
    expect(res.statusCode).toBe(401);
  });
});

describe('Cloudflare Access-controle uit', () => {
  it('laat verzoeken zonder token door', async () => {
    app = await buildApp({ config: loadConfig({ CF_ACCESS_ENABLED: 'false' }), logger: false });
    const res = await app.inject({ method: 'GET', url: '/api/me' });
    expect(res.statusCode).toBe(200);
    expect(res.json<MeResponse>()).toEqual({ email: null, rol: 'beheerder', accessCheck: false });
  });
});

describe('configuratie', () => {
  it('staat standaard aan en eist dan team-domein en AUD', () => {
    expect(() => loadConfig({})).toThrow(/CF_ACCESS_TEAM_DOMAIN/);
  });

  it('normaliseert het team-domein', () => {
    const config = loadConfig({ CF_ACCESS_TEAM_DOMAIN: 'thuis.cloudflareaccess.com/', CF_ACCESS_AUD: 'x', BEHEERDERS: 'a@example.com' });
    expect(config.access.teamDomain).toBe('https://thuis.cloudflareaccess.com');
  });

  it('eist BEHEERDERS als de controle aanstaat', () => {
    expect(() => loadConfig({ CF_ACCESS_TEAM_DOMAIN: TEAM, CF_ACCESS_AUD: AUD })).toThrow(/BEHEERDERS/);
  });

  it('weigert een onduidelijke waarde voor CF_ACCESS_ENABLED', () => {
    expect(() => loadConfig({ CF_ACCESS_ENABLED: 'misschien' })).toThrow(/CF_ACCESS_ENABLED/);
  });
});
