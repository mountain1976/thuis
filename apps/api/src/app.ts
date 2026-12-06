import Fastify, { type FastifyInstance } from 'fastify';
import { API_PREFIX, voorbeeldOverzicht } from '@thuis/shared';
import type { AppConfig } from './config.js';
import { createAccessVerifier, registerAccessGuard, type AccessVerifier } from './auth/cfAccess.js';
import { registerRolGuard } from './auth/rollen.js';
import { healthRoutes } from './routes/health.js';
import { meRoutes } from './routes/me.js';
import { overzichtRoutes, type OverzichtBron } from './routes/overzicht.js';
import { registerWeb } from './web.js';

export interface BuildAppOptions {
  config: AppConfig;
  logger?: boolean;
  /** Alleen voor tests: eigen verifier in plaats van de Cloudflare-sleutels. */
  accessVerifier?: AccessVerifier;
  /** Bron voor het Overzicht; standaard de voorbeelddata uit het ontwerp. */
  overzichtBron?: OverzichtBron;
}

const voorbeeldBron: OverzichtBron = { overzicht: async (nu) => voorbeeldOverzicht(nu) };

export async function buildApp({
  config,
  logger = true,
  accessVerifier,
  overzichtBron,
}: BuildAppOptions): Promise<FastifyInstance> {
  const app = Fastify({
    logger: logger ? { level: config.logLevel } : false,
    // De app draait achter een Cloudflare Tunnel.
    trustProxy: true,
  });

  const accessCheck = config.access.enabled;
  const verify = accessCheck
    ? (accessVerifier ??
      createAccessVerifier({ teamDomain: config.access.teamDomain, audience: config.access.audience }))
    : null;
  if (!accessCheck) {
    app.log.warn('Cloudflare Access-controle staat UIT (CF_ACCESS_ENABLED=false).');
  }

  app.decorateRequest('accessUser', null);
  app.decorateRequest('rol', null);

  await app.register(
    async (api) => {
      // Health blijft zonder token bereikbaar, zodat de Docker-healthcheck werkt.
      // Van buitenaf staat de hele hostname toch al achter Cloudflare Access.
      await api.register(healthRoutes, { version: config.version, accessCheck });

      await api.register(async (protectedApi) => {
        if (verify) registerAccessGuard(protectedApi, verify);
        // Daarna de rol uit de eigen gebruikerslijst (beheerder of gast).
        registerRolGuard(protectedApi, { accessCheck, beheerders: config.beheerders });
        await protectedApi.register(meRoutes, { accessCheck });
        await protectedApi.register(overzichtRoutes, { bron: overzichtBron ?? voorbeeldBron });
      });
    },
    { prefix: API_PREFIX },
  );

  if (config.webDistDir) {
    await registerWeb(app, config.webDistDir);
  }

  return app;
}
