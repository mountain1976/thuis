import type { FastifyPluginAsync } from 'fastify';
import { RECHTEN, ROL_LABEL, type ApiError, type Beheer, type StatusRegel } from '@thuis/shared';
import type { HaBron } from '../ha/bron.js';

export interface BeheerRouteOpties {
  accessCheck: boolean;
  beheerders: readonly string[];
  ha: HaBron | null;
}

/**
 * GET /api/beheer: gebruikers, beveiliging en koppelingen. Alleen echte gegevens:
 * wat de app niet kan weten (open poorten, back-up) staat er eerlijk als onbekend.
 * Alleen voor wie mag beheren (RECHTEN.beheren).
 */
export const beheerRoutes: FastifyPluginAsync<BeheerRouteOpties> = async (app, opts) => {
  app.get('/beheer', async (request, reply): Promise<Beheer | ApiError> => {
    if (!request.rol || !RECHTEN[request.rol].beheren) {
      return reply.code(403).send({ error: 'Forbidden', message: 'Beheer is alleen voor beheerders.' });
    }
    reply.header('Cache-Control', 'no-store');

    const viaTunnel = typeof request.headers['cf-ray'] === 'string';
    const beveiliging: StatusRegel[] = [
      opts.accessCheck
        ? { naam: 'Cloudflare Access', waarde: 'Aan', toon: 'ok' }
        : { naam: 'Cloudflare Access', waarde: 'Uit (alleen lokaal)', toon: 'let-op' },
      viaTunnel
        ? { naam: 'Tunnel naar mini pc', waarde: 'Verbonden', toon: 'ok' }
        : { naam: 'Tunnel naar mini pc', waarde: 'Niet via de tunnel', toon: 'onbekend' },
      { naam: 'Open poorten in router', waarde: 'Niet gecontroleerd', toon: 'onbekend' },
      { naam: 'Laatste back-up', waarde: 'Nog niet ingericht', toon: 'let-op' },
    ];

    const koppelingen: StatusRegel[] = [];
    if (!opts.ha) {
      beveiliging.push({ naam: 'Home Assistant', waarde: 'Niet gekoppeld · voorbeelddata', toon: 'let-op' });
    } else {
      try {
        const status = await opts.ha.status();
        beveiliging.push(
          status.updateKlaar
            ? { naam: 'Home Assistant', waarde: 'Update klaar', toon: 'let-op' }
            : { naam: 'Home Assistant', waarde: 'Verbonden', toon: 'ok' },
        );
        const e = status.entiteiten;
        const regel = (naam: string, gevonden: boolean, waarde: string): StatusRegel =>
          gevonden ? { naam, waarde, toon: 'ok' } : { naam, waarde: 'Niet gevonden', toon: 'let-op' };
        koppelingen.push(
          regel('Enphase Envoy', Boolean(e.zonVermogen), `Lokaal · ${e.panelen.length} panelen`),
          regel('P1-meter', Boolean(e.netAfnameVermogen || e.netTerugVermogen), 'Lokaal'),
          regel('Netatmo', Boolean(e.woonkamerTemperatuur || e.slaapkamerTemperatuur), 'Cloud'),
          regel('Weer', Boolean(e.weer), e.weer ?? ''),
          { naam: 'Daikin · Onecta', waarde: 'Nog geen airco’s', toon: 'onbekend' },
          e.cv
            ? { naam: 'Atag ONE', waarde: 'In Home Assistant · alleen lezen', toon: 'ok' }
            : { naam: 'Atag ONE', waarde: 'Nog niet in Home Assistant', toon: 'onbekend' },
        );
      } catch (err) {
        beveiliging.push({ naam: 'Home Assistant', waarde: `Niet bereikbaar: ${(err as Error).message}`, toon: 'let-op' });
      }
    }

    return {
      gebruikers: opts.beheerders.map((email) => ({
        email,
        rol: 'beheerder',
        toelichting: `${ROL_LABEL.beheerder} · via Google (Cloudflare Access)`,
      })),
      beveiliging,
      koppelingen,
    };
  });
};
