import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import { RECHTEN, isEnergiePeriode, type ApiError, type Energie, type Klimaat, type LogRegel, type Overzicht, type Verlichting, type Gas } from '@thuis/shared';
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

/** Haalt de gegevens op; is Home Assistant niet bereikbaar, dan 503 met een Nederlandse melding. */
async function lever<T>(request: FastifyRequest, reply: FastifyReply, haal: () => Promise<T>): Promise<T | undefined> {
  if (!magHistorieZien(request, reply)) return;
  reply.header('Cache-Control', 'no-store');
  try {
    return await haal();
  } catch (err) {
    request.log.warn({ err: (err as Error).message }, 'Gegevens ophalen uit Home Assistant mislukt');
    void reply.code(503).send({
      error: 'Service Unavailable',
      message: `Home Assistant is niet bereikbaar: ${(err as Error).message}`,
    } satisfies ApiError);
    return;
  }
}

export const schermRoutes: FastifyPluginAsync<{ bron: GegevensBron }> = async (app, opts) => {
  app.get('/overzicht', (request, reply): Promise<Overzicht | undefined> =>
    lever(request, reply, () => opts.bron.overzicht(new Date())),
  );
  // ?periode=vandaag (standaard) of ?periode=gisteren. Alleen lezen.
  app.get('/energie', async (request, reply): Promise<Energie | undefined> => {
    const periode = (request.query as { periode?: unknown } | undefined)?.periode ?? 'vandaag';
    if (!isEnergiePeriode(periode)) {
      void reply.code(400).send({ error: 'Bad Request', message: 'Onbekende periode: gebruik vandaag, gisteren, week, maand of jaar.' } satisfies ApiError);
      return;
    }
    return lever(request, reply, () => opts.bron.energie(new Date(), periode));
  });
  app.get('/klimaat', (request, reply): Promise<Klimaat | undefined> =>
    lever(request, reply, () => opts.bron.klimaat(new Date())),
  );
  // Verlichting verraadt aanwezigheid: alleen wie historie en aanwezigheid mag zien.
  app.get('/verlichting', (request, reply): Promise<Verlichting | undefined> =>
    lever(request, reply, () => opts.bron.verlichting(new Date())),
  );
  // Gas verraadt aanwezigheid (douchen): alleen beheerders.
  // ?periode=vandaag (standaard) of ?periode=gisteren, net als /energie.
  app.get('/gas', async (request, reply): Promise<Gas | undefined> => {
    const periode = (request.query as { periode?: unknown } | undefined)?.periode ?? 'vandaag';
    if (!isEnergiePeriode(periode)) {
      void reply.code(400).send({ error: 'Bad Request', message: 'Onbekende periode: gebruik vandaag, gisteren, week, maand of jaar.' } satisfies ApiError);
      return;
    }
    return lever(request, reply, () => opts.bron.gas(new Date(), periode));
  });
  app.get('/logboek', (request, reply): Promise<LogRegel[] | undefined> =>
    lever(request, reply, () => opts.bron.logboek(new Date())),
  );
};
