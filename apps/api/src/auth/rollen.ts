import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ApiError, Rol } from '@thuis/shared';

declare module 'fastify' {
  interface FastifyRequest {
    /** Rol van de ingelogde gebruiker; gezet door registerRolGuard. */
    rol: Rol | null;
  }
}

/**
 * Bepaalt de rol bij een e-mailadres.
 *
 * Tijdelijk: de beheerders staan in BEHEERDERS (.env). Zodra de gebruikerstabel
 * (SQLite, mijlpaal 4) er is, komen beheerders én gasten (met verloopdatum) daaruit.
 * Onbekende adressen krijgen geen rol, ook als Cloudflare Access ze doorliet.
 */
export function rolVoorEmail(email: string | null, beheerders: readonly string[]): Rol | null {
  if (!email) return null;
  return beheerders.includes(email.trim().toLowerCase()) ? 'beheerder' : null;
}

/**
 * Zoekt na de Access-controle de rol op. Zonder Access-controle (alleen lokaal)
 * is iedereen beheerder.
 */
export function registerRolGuard(
  scope: FastifyInstance,
  opts: { accessCheck: boolean; beheerders: readonly string[] },
): void {
  scope.addHook('onRequest', async (request: FastifyRequest, reply: FastifyReply) => {
    if (!opts.accessCheck) {
      request.rol = 'beheerder';
      return;
    }
    const rol = rolVoorEmail(request.accessUser?.email ?? null, opts.beheerders);
    if (!rol) {
      request.log.warn('Ingelogd via Cloudflare Access, maar niet in de gebruikerslijst');
      return reply
        .code(403)
        .send({ error: 'Forbidden', message: 'Je hebt geen toegang tot deze app.' } satisfies ApiError);
    }
    request.rol = rol;
  });
}
