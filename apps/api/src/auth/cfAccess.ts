import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ApiError } from '@thuis/shared';

/** Header die Cloudflare Access aan elk doorgestuurd verzoek toevoegt. */
export const ACCESS_HEADER = 'cf-access-jwt-assertion';

export interface AccessUser {
  email: string | null;
  sub: string | null;
}

declare module 'fastify' {
  interface FastifyRequest {
    accessUser: AccessUser | null;
  }
}

export type AccessVerifier = (token: string) => Promise<AccessUser>;

export interface AccessVerifierOptions {
  /** Bijv. https://<team>.cloudflareaccess.com */
  teamDomain: string;
  /** Application Audience (AUD) tag van de Access-applicatie. */
  audience: string;
  /** Alleen voor tests: vervangt het ophalen van de sleutels bij Cloudflare. */
  keys?: JWTVerifyGetKey;
}

export function createAccessVerifier({ teamDomain, audience, keys }: AccessVerifierOptions): AccessVerifier {
  const getKey = keys ?? createRemoteJWKSet(new URL('/cdn-cgi/access/certs', teamDomain));

  return async (token) => {
    const { payload } = await jwtVerify(token, getKey, {
      issuer: teamDomain,
      audience,
      algorithms: ['RS256'],
    });
    return {
      email: typeof payload.email === 'string' ? payload.email : null,
      sub: payload.sub ?? null,
    };
  };
}

const unauthorized = (reply: FastifyReply, message: string) =>
  reply.code(401).send({ error: 'Unauthorized', message } satisfies ApiError);

/**
 * Controleert de Cf-Access-Jwt-Assertion-header op elk verzoek binnen `scope`
 * (een Fastify-instantie of een ingekapselde sub-scope).
 */
export function registerAccessGuard(scope: FastifyInstance, verify: AccessVerifier): void {
  scope.addHook('onRequest', async (request: FastifyRequest, reply: FastifyReply) => {
    const token = request.headers[ACCESS_HEADER];
    if (typeof token !== 'string' || token === '') {
      return unauthorized(reply, 'Geen Cloudflare Access-token meegestuurd.');
    }
    try {
      request.accessUser = await verify(token);
    } catch (err) {
      request.log.warn({ err: (err as Error).message }, 'Ongeldige Cloudflare Access-token');
      return unauthorized(reply, 'Ongeldige of verlopen Cloudflare Access-token.');
    }
  });
}
