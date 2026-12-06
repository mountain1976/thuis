import { relative, resolve, sep } from 'node:path';
import fastifyStatic from '@fastify/static';
import type { FastifyInstance } from 'fastify';
import { API_PREFIX, type ApiError } from '@thuis/shared';

/** Bestanden die de browser altijd opnieuw moet controleren (PWA-updates). */
const NIET_CACHEN = new Set(['/index.html', '/sw.js', '/registerSW.js', '/manifest.webmanifest']);

/**
 * Serveert de gebouwde PWA. Onbekende paden buiten /api krijgen index.html
 * (SPA-fallback); onbekende /api-paden een JSON-404.
 */
export async function registerWeb(app: FastifyInstance, distDir: string): Promise<void> {
  const root = resolve(distDir);

  await app.register(fastifyStatic, {
    root,
    wildcard: false,
    // Cache-headers zetten we zelf in setHeaders.
    cacheControl: false,
    setHeaders(res, path) {
      const rel = '/' + relative(root, path).split(sep).join('/');
      if (NIET_CACHEN.has(rel)) {
        res.header('Cache-Control', 'no-cache');
      } else if (rel.startsWith('/assets/')) {
        res.header('Cache-Control', 'public, max-age=31536000, immutable');
      }
    },
  });

  app.setNotFoundHandler((request, reply) => {
    const isApi = request.url === API_PREFIX || request.url.startsWith(`${API_PREFIX}/`);
    if (isApi || request.method !== 'GET') {
      return reply.code(404).send({ error: 'Not Found', message: 'Niet gevonden.' } satisfies ApiError);
    }
    return reply.header('Cache-Control', 'no-cache').sendFile('index.html');
  });
}
