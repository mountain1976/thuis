import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import { BEDIEN_ACTIES, RECHTEN, VERDIEPINGEN, type Verdieping, type ApiError, type BedienActie, type BedienUitkomst } from '@thuis/shared';
import type { AuditRegel } from '../bediening/audit.js';
import { BedienFout, type Bediening } from '../bediening/bediening.js';

const ACTIES: readonly BedienActie[] = BEDIEN_ACTIES;

function magBedienen(request: FastifyRequest, reply: FastifyReply): boolean {
  if (request.rol && RECHTEN[request.rol].bedienen) return true;
  void reply.code(403).send({ error: 'Forbidden', message: 'Alleen beheerders kunnen iets bedienen.' } satisfies ApiError);
  return false;
}

function wie(request: FastifyRequest): string {
  return request.accessUser?.email ?? 'lokaal (Access uit)';
}

async function antwoord<T extends { gelukt: boolean }>(
  reply: FastifyReply,
  werk: () => Promise<T>,
  echteStand: (u: T) => boolean = () => true,
): Promise<T | undefined> {
  reply.header('Cache-Control', 'no-store');
  try {
    const uitkomst = await werk();
    // Mislukt = geen stille mislukking: 502 met de echte stand en een melding.
    if (!uitkomst.gelukt && echteStand(uitkomst)) void reply.code(502);
    return uitkomst;
  } catch (err) {
    if (err instanceof BedienFout) {
      void reply.code(err.status).send({ error: 'Bedienen', message: err.message } satisfies ApiError);
      return;
    }
    void reply.code(502).send({ error: 'Bedienen', message: `Home Assistant: ${(err as Error).message}` } satisfies ApiError);
    return;
  }
}

/**
 * Bedienen (alleen beheerders). De browser stuurt alleen een apparaat en een actie; de API
 * kiest de service (whitelist) en controleert de opt-in in huis.json. Geen vrije
 * service-aanroepen. Noodstop: BEDIENEN_UIT=true.
 */
export const bedieningRoutes: FastifyPluginAsync<{ bediening: Bediening | null }> = async (app, opts) => {
  app.post('/bediening', async (request, reply) => {
    if (!magBedienen(request, reply)) return;
    if (!opts.bediening) return reply.code(503).send({ error: 'Bedienen', message: 'Bedienen kan alleen met Home Assistant gekoppeld.' });
    const body = (request.body ?? {}) as { apparaat?: unknown; actie?: unknown };
    if (typeof body.apparaat !== 'string' || !ACTIES.includes(body.actie as BedienActie)) {
      return reply.code(400).send({ error: 'Bedienen', message: 'Stuur een apparaat en een actie (aan of uit).' });
    }
    const verzoek = { apparaat: body.apparaat, actie: body.actie as BedienActie };
    return antwoord(reply, () => opts.bediening!.voer(wie(request), verzoek), (u: BedienUitkomst) => u.apparaten.length > 0);
  });

  app.post('/bediening/ruimte-uit', async (request, reply) => {
    if (!magBedienen(request, reply)) return;
    if (!opts.bediening) return reply.code(503).send({ error: 'Bedienen', message: 'Bedienen kan alleen met Home Assistant gekoppeld.' });
    const body = (request.body ?? {}) as { gebied?: unknown; bevestigd?: unknown };
    if (typeof body.gebied !== 'string') return reply.code(400).send({ error: 'Bedienen', message: 'Stuur een ruimte.' });
    return antwoord(
      reply,
      () => opts.bediening!.ruimteUit(wie(request), { gebied: body.gebied as string, bevestigd: body.bevestigd === true }),
      (u: BedienUitkomst) => u.apparaten.length > 0,
    );
  });

  // Snelknop per verdieping: alleen { verdieping, actie }; de API kiest zelf de apparaten.
  app.post('/bediening/verdieping', async (request, reply) => {
    if (!magBedienen(request, reply)) return;
    if (!opts.bediening) return reply.code(503).send({ error: 'Bedienen', message: 'Bedienen kan alleen met Home Assistant gekoppeld.' });
    const body = (request.body ?? {}) as { verdieping?: unknown; actie?: unknown };
    if (!VERDIEPINGEN.includes(body.verdieping as Verdieping) || !ACTIES.includes(body.actie as BedienActie)) {
      return reply.code(400).send({ error: 'Bedienen', message: 'Stuur een verdieping (beneden, boven of zolder) en een actie (aan of uit).' });
    }
    const verzoek = { verdieping: body.verdieping as Verdieping, actie: body.actie as BedienActie };
    return antwoord(reply, () => opts.bediening!.verdieping(wie(request), verzoek), (u: BedienUitkomst) => u.apparaten.length > 0);
  });

  // Setpoint van de Atag ONE: alleen { doelC, bevestigd }; de API kiest de entiteit zelf.
  app.post('/bediening/cv', async (request, reply) => {
    if (!magBedienen(request, reply)) return;
    if (!opts.bediening) return reply.code(503).send({ error: 'Bedienen', message: 'Bedienen kan alleen met Home Assistant gekoppeld.' });
    const body = (request.body ?? {}) as { doelC?: unknown; bevestigd?: unknown };
    if (typeof body.doelC !== 'number') return reply.code(400).send({ error: 'Bedienen', message: 'Stuur een temperatuur.' });
    return antwoord(reply, () => opts.bediening!.cvInstellen(wie(request), { doelC: body.doelC as number, bevestigd: body.bevestigd === true }));
  });
};

/** Auditlog lezen: alleen beheerders (historie). */
export const auditRoutes: FastifyPluginAsync<{ lijst: () => AuditRegel[] }> = async (app, opts) => {
  app.get('/auditlog', async (request, reply) => {
    if (!request.rol || !RECHTEN[request.rol].historieEnSysteem) {
      return reply.code(403).send({ error: 'Forbidden', message: 'Het auditlog is alleen voor beheerders.' });
    }
    reply.header('Cache-Control', 'no-store');
    return opts.lijst();
  });
};
