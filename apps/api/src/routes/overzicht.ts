import type { FastifyPluginAsync } from 'fastify';
import { RECHTEN, type ApiError, type Overzicht } from '@thuis/shared';

/** Levert de gegevens voor het Overzicht: voorbeelddata of (later) live uit Home Assistant. */
export interface OverzichtBron {
  overzicht(nu: Date): Promise<Overzicht>;
}

export const overzichtRoutes: FastifyPluginAsync<{ bron: OverzichtBron }> = async (app, opts) => {
  app.get('/overzicht', async (request, reply): Promise<Overzicht | ApiError> => {
    // Het overzicht bevat historie, logboek en de status van de zonnesturing:
    // alleen voor wie dat mag zien. Gasten krijgen straks een eigen, beperkte weergave.
    if (!request.rol || !RECHTEN[request.rol].historieEnSysteem) {
      return reply.code(403).send({ error: 'Forbidden', message: 'Dit overzicht is alleen voor beheerders.' });
    }
    reply.header('Cache-Control', 'no-store');
    return opts.bron.overzicht(new Date());
  });
};
