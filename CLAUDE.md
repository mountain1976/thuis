# CLAUDE.md

Afspraken voor iedereen (mens of AI) die aan de thuis-app werkt.

## Wat is dit

Thuis-app voor huisautomatisering. Home Assistant (192.168.1.211) leest de apparaten uit
(P1-meter, Enphase, Hue, Netatmo). Onze backend (`apps/api`) praat met Home Assistant; de
frontend (`apps/web`) is een PWA. Alles draait als één Docker-container `thuis-app` op de
Proxmox-mini-pc en is bereikbaar via een Cloudflare Tunnel op `thuis.agentic-sdw.com`,
afgeschermd met Cloudflare Access (Google-login, twee beheerders).

Zie `docs/architectuur.md` voor het overzicht.

## Structuur

| Map | Inhoud |
| --- | --- |
| `apps/api` | Node + Fastify + TypeScript. Serveert `/api/*` en in productie ook de gebouwde PWA. |
| `apps/web` | React + Vite, installeerbaar als PWA. |
| `packages/shared` | Types en constanten die API en web delen. |
| `infra/` | Notities en (later) configuratie voor Proxmox, Docker en Cloudflare. |
| `docs/` | Architectuur en beslissingen. |
| `.github/workflows/` | CI: lint, typecheck, test, build en Docker-rooktest. |

## Commando's

```sh
npm ci                 # installeren
npm run dev:api        # API op :3000 (zet CF_ACCESS_ENABLED=false in je omgeving)
npm run dev:web        # web op :5173, /api wordt doorgestuurd naar :3000
npm run lint
npm run typecheck
npm test
npm run build
docker compose up --build   # container thuis-app, leest .env
```

## Afspraken

1. **Nederlands in de interface.** Alle tekst die een gebruiker ziet (UI, foutmeldingen in
   API-antwoorden, logregels voor beheerders) is Nederlands. Code-identifiers mogen Engels
   of Nederlands zijn; wees binnen een bestand consistent.
2. **Geheimen alleen in `.env` of GitHub Secrets.** Nooit in code, tests, commits, issues of
   PR-beschrijvingen. `.env` wordt nooit gecommit; voeg nieuwe variabelen toe aan
   `.env.example` met een lege waarde en uitleg.
3. **Kleine PR's.** Eén onderwerp per PR, kleine commits met een duidelijke boodschap
   (`feat(api): …`, `fix(web): …`, `docs: …`, `ci: …`, `build: …`, `chore: …`). Werk op een
   branch, nooit direct op `main`.
4. **Tests.** Nieuwe functionaliteit en bugfixes krijgen tests (Vitest). CI moet groen zijn
   voor een merge: lint, typecheck, test, build en de Docker-rooktest.
5. **Veiligheid.**
   - De Cloudflare Access-controle (`CF_ACCESS_ENABLED`) staat in productie altijd aan.
     Uitzetten is alleen voor lokale ontwikkeling.
   - Nieuwe API-routes horen in de beschermde scope in `apps/api/src/app.ts`; alleen
     `/api/health` staat bewust buiten de controle.
   - De service worker cachet nooit `/api/*` of `/cdn-cgi/*`.
6. **Nog niet doen zonder overleg:** deployen naar de mini-pc, de Home Assistant-koppeling
   en de zonnesturing. Dit zijn aparte mijlpalen.
