import type { FastifyPluginAsync } from 'fastify';
import type { HealthResponse } from '@thuis/shared';

export interface HealthRouteOptions {
  version: string;
  accessCheck: boolean;
}

export const healthRoutes: FastifyPluginAsync<HealthRouteOptions> = async (app, opts) => {
  app.get('/health', async (): Promise<HealthResponse> => ({
    status: 'ok',
    version: opts.version,
    uptimeSeconds: Math.round(process.uptime()),
    time: new Date().toISOString(),
    accessCheck: opts.accessCheck,
  }));
};
