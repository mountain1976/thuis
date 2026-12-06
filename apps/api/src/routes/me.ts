import type { FastifyPluginAsync } from 'fastify';
import type { MeResponse } from '@thuis/shared';

export const meRoutes: FastifyPluginAsync<{ accessCheck: boolean }> = async (app, opts) => {
  app.get('/me', async (request): Promise<MeResponse> => ({
    email: request.accessUser?.email ?? null,
    // De rol-guard laat niemand zonder rol door; 'gast' is alleen een veilige terugval.
    rol: request.rol ?? 'gast',
    accessCheck: opts.accessCheck,
  }));
};
