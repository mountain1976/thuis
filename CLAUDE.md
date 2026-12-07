# CLAUDE.md

Afspraken voor iedereen (mens of AI) die aan de thuis-app werkt.

## Wat is dit

Thuis-app voor huisautomatisering. Home Assistant (`http://192.168.1.211`, standaard
webpoort) leest de apparaten uit (P1-meter, Enphase, Hue, Netatmo) en bewaart de
meethistorie. Onze backend (`apps/api`) praat met Home Assistant; de frontend (`apps/web`)
is een PWA. Alles draait als Docker-container `thuis-app` in CT 101 (`192.168.1.212`,
Debian 13 + Docker) op de Proxmox-mini-pc en is bereikbaar via de Cloudflare Tunnel
`thuis` op `thuis.agentic-sdw.com`, afgeschermd met Cloudflare Access.

Zie `docs/architectuur.md` voor het overzicht.

## Ontwerp (leidend)

**Lees eerst [`docs/design/README.md`](docs/design/README.md).** Daar staan de
ontwerpregels, rollen, tarieven, de regels van de zonnesturing en de bouwvolgorde.

- De schermen in [`docs/design/schermen/`](docs/design/schermen/) zijn **leidend voor het
  uiterlijk**: schermindeling, kleuren, maten, typografie en de SVG van de huisillustratie.
  Bouw een scherm altijd na met het bijbehorende `.dc.html`-bestand ernaast.
  - Website: `Main.dc.html` (Overzicht), `Energie.dc.html`.
  - Telefoon: `App-Overzicht`, `App-Energie`, `App-Woonkamer`, `App-Beheer`, `App-Gast`.
- De `.dc.html`-bestanden zijn referentie uit een ontwerptool. Neem structuur en CSS over in
  React-componenten; attributen als `sc-for`, `data-props`, `<x-dc>` en `<helmet>` horen
  niet in de app. Getallen in de schermen zijn voorbeeldwaarden.
- Ontwerptokens (kleuren, radii, lettertypen) staan als CSS-variabelen in
  `apps/web/src/styles.css`. Voeg nieuwe kleuren daar toe, niet los in componenten.
- **Kleur heeft betekenis:** amber = zon, oranje = verwarmen, blauw = koelen,
  groen = teruglevering of in orde. Gebruik ze nergens anders voor.
- Elke automatische actie toont waarom ("overschot 1.240 W > 800 W"); overrulen gaat voor
  en de app toont tot wanneer.
- Aanraakdoelen minimaal 44 px; de website werkt ook op telefoonbreedte; animaties
  respecteren `prefers-reduced-motion`.
- Lettertypen (Inter, Space Grotesk) zijn zelf gehost via `@fontsource`; laad niets van
  Google Fonts.
- Wijkt het ontwerp af van wat technisch kan of verstandig is: overleg, wijk niet stilletjes af.

## Structuur

| Map | Inhoud |
| --- | --- |
| `apps/api` | Node + Fastify + TypeScript. Serveert `/api/*` en in productie ook de gebouwde PWA. |
| `apps/web` | React + Vite, installeerbaar als PWA. Schil met zijbalk (website) en tabbalk (telefoon). |
| `packages/shared` | Types en constanten die API en web delen: rollen (`rollen.ts`), schermen en menu (`schermen.ts`), Eneco-tarieven (`tarieven.ts`). |
| `docs/design/` | Ontwerp: README en schermen (leidend). |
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
5. **Veiligheid en rollen.**
   - De Cloudflare Access-controle (`CF_ACCESS_ENABLED`) staat in productie altijd aan.
     Uitzetten is alleen voor lokale ontwikkeling.
   - Na de Access-controle zoekt de API de rol op in de eigen gebruikerslijst
     (nu `BEHEERDERS` in `.env`, later de gebruikerstabel). Onbekend = 403.
   - Rollen: **beheerder** (2, alles) en **gast** (alleen kijken, verloopt). Gasten zien
     geen aanwezigheid, historie, logboek of systeemstatus en kunnen niets bedienen.
     Controleer dit in de API, niet alleen in de interface (`RECHTEN` in `packages/shared`).
   - Nieuwe API-routes horen in de beschermde scope in `apps/api/src/app.ts`; alleen
     `/api/health` staat bewust buiten de controle.
   - De service worker cachet nooit `/api/*` of `/cdn-cgi/*`.
6. **Tarieven en kosten.** Gebruik altijd `packages/shared/src/tarieven.ts`. Reken per uur
   met de Eneco-tijdvakken, niet met de tarieftellers van de slimme meter. Na
   1-1-2027 geldt geen saldering meer.
7. **Bouwvolgorde** volgens `docs/design/README.md`. Deployen gaat alleen via de workflow
   `Deploy` (merge naar `main`; zie `infra/README.md`). Nog niet doen zonder overleg:
   het aansturen van apparaten (Hue, Atag, Daikin) en de zonnesturing buiten schaduwmodus.
   De Home Assistant-koppeling is alleen-lezen (`apps/api/src/ha/client.ts`): voeg daar
   geen service-aanroepen toe die iets schakelen. Schakelen (lampen, stekkers, scènes) gaat alleen
   via `apps/api/src/bediening/` met de whitelist van services en de opt-in in `huis.json`.
