import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: ['favicon.svg', 'icons/apple-touch-icon-180.png'],
      manifest: {
        name: 'Thuis',
        short_name: 'Thuis',
        description: 'Ons huis in één oogopslag',
        lang: 'nl',
        dir: 'ltr',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        theme_color: '#f4f5f1',
        background_color: '#f4f5f1',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Alleen de app-schil (js, css, iconen, lettertypen) uit de cache. index.html zit er
        // bewust niet in en er is geen navigateFallback: een pagina-aanvraag gaat altijd eerst
        // naar het netwerk, zodat Cloudflare Access bij een verlopen sessie naar de login kan
        // doorverwijzen. Alleen als het netwerk echt weg is, komt de laatst bewaarde pagina uit
        // de cache (offline). Doorverwijzingen worden nooit bewaard (alleen status 200).
        // /api/ en /cdn-cgi/ komen nooit uit de cache.
        globPatterns: ['**/*.{js,css,svg,png,webmanifest,woff2}'],
        navigateFallback: null,
        runtimeCaching: [
          {
            urlPattern: ({ request, url }) =>
              request.mode === 'navigate' && !url.pathname.startsWith('/api/') && !url.pathname.startsWith('/cdn-cgi/'),
            handler: 'NetworkFirst',
            options: {
              cacheName: 'paginas',
              networkTimeoutSeconds: 10,
              cacheableResponse: { statuses: [200] },
              expiration: { maxEntries: 5 },
            },
          },
        ],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  resolve: {
    alias: {
      // Bron van shared gebruiken: geen aparte build nodig voor web of tests.
      '@thuis/shared': fileURLToPath(new URL('../../packages/shared/src/index.ts', import.meta.url)),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:3000',
    },
  },
  test: {
    environment: 'jsdom',
  },
});
