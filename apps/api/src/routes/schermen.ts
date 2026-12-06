import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import { RECHTEN, type ApiError, type Energie, type Klimaat, type Overzicht } from '@thuis/shared';
import type { GegevensBron } from '../bron.js';

/**
 * Overzicht, Energie en Klimaat bevatten historie, logboek en de status van de zonnesturing:
 * alleen voor wie dat mag zien. Gasten krijgen straks een eigen, beperkte weergave.
 */
function magHistorieZien(request: FastifyRequest, reply: FastifyReply): boolean {
  if (request.rol && RECHTEN[request.rol].historieEnSysteem) return true;
  void reply
    .code(403)
    .send({ error: 'Forbidden', message: 'Dit scherm is alleen voor beheerders.' } satisfies ApiError);
  return false;
}

export const schermRoutes: FastifyPluginAsync<{ bron: GegevensBron }> = async (app, opts) => {
  app.get('/overzicht', async (request, reply): Promise<Overzicht | undefined> => {
    if (!magHistorieZien(request, reply)) return;
    reply.header('Cache-Control', 'no-store');
    return opts.bron.overzicht(new Date());
  });

  app.get('/energie', async (request, reply): Promise<Energie | undefined> => {
    if (!magHistorieZien(request, reply)) return;
    reply.header('Cache-Control', 'no-store');
    return opts.bron.energie(new Date());
  });

  app.get('/klimaat', async (request, reply): Promise<Klimaat | undefined> => {
    if (!magHistorieZien(request, reply)) return;
    reply.header('Cache-Control', 'no-store');
    return opts.bron.klimaat(new Date());
  });
};
