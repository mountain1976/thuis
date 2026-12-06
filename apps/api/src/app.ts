import Fastify, { type FastifyInstance } from 'fastify';
import { API_PREFIX } from '@thuis/shared';
import type { AppConfig } from './config.js';
import { healthRoutes } from './routes/health.js';

export interface BuildAppOptions {
  config: AppConfig;
  logger?: boolean;
}

export async function buildApp({ config, logger = true }: BuildAppOptions): Promise<FastifyInstance> {
  const app = Fastify({
    logger: logger ? { level: config.logLevel } : false,
    // De app draait achter een Cloudflare Tunnel.
    trustProxy: true,
  });

  await app.register(
    async (api) => {
      await api.register(healthRoutes, { version: config.version, accessCheck: false });
    },
    { prefix: API_PREFIX },
  );

  return app;
}
