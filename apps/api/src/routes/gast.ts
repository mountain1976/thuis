import type { FastifyPluginAsync } from 'fastify';
import type { ApiError, GastWeergave, Overzicht } from '@thuis/shared';
import type { GegevensBron } from '../bron.js';

/**
 * Zet het overzicht om naar wat een gast mag zien. Alles wat historie, logboek of
 * uitleg van de zonnesturing is, valt weg; alleen huidige waarden en standen blijven.
 */
export function naarGast(o: Overzicht): GastWeergave {
  return {
    zonW: o.stroom.zonW,
    opgewektVandaagKwh: o.vandaag.opgewektKwh,
    ruimtes: o.klimaat.map((k) => {
      const doel = k.doelC !== null ? ` · doel ${Math.round(k.doelC * 10) / 10}°` : '';
      let stand: string;
      if (k.id === 'cv') stand = `${k.status}${doel}`;
      else if (!k.aanwezig) stand = 'Geen airco';
      else if (k.modus === 'verwarmen') stand = `Airco verwarmt${doel}`;
      else if (k.modus === 'koelen') stand = `Airco koelt${doel}`;
      else stand = 'Airco uit';
      return {
        naam: k.id === 'cv' ? 'Cv' : k.titel,
        temperatuurC: k.temperatuurC,
        stand,
        modus: k.modus,
      };
    }),
    // Komt met de gebruikerstabel (verlopende gasttoegang).
    geldigTot: null,
  };
}

/** GET /api/gast: de beperkte weergave. Voor iedereen met een rol (beheerders kunnen meekijken). */
export const gastRoutes: FastifyPluginAsync<{ bron: GegevensBron }> = async (app, opts) => {
  app.get('/gast', async (request, reply): Promise<GastWeergave | ApiError> => {
    reply.header('Cache-Control', 'no-store');
    try {
      return naarGast(await opts.bron.overzicht(new Date()));
    } catch (err) {
      request.log.warn({ err: (err as Error).message }, 'Gastweergave ophalen mislukt');
      return reply.code(503).send({ error: 'Service Unavailable', message: 'De gegevens zijn nu niet beschikbaar.' });
    }
  });
};
