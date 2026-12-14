# Architectuur

Het ontwerp in [`docs/design/`](design/README.md) is leidend; dit document beschrijft hoe het
skelet daarop aansluit.

```
 Telefoon / laptop (PWA)
        │  https://thuis.agentic-sdw.com
        ▼
 Cloudflare Access ── beheerders: Google (2FA) · gasten: eenmalige code per e-mail
        │  voegt Cf-Access-Jwt-Assertion toe
        ▼
 Cloudflare Tunnel "thuis" (cloudflared in CT 101)
        │  http://192.168.1.212:8080
        ▼
 Proxmox VE 9 (192.168.1.210)
   └── CT 101 "thuis-app" (192.168.1.212, Debian 13 + Docker)
         └── container thuis-app (:3000 → host :8080)
               ├── /api/*   Fastify-API (apps/api)
               └── /*       gebouwde PWA (apps/web/dist)
        │
        ▼  WebSocket, long-lived token zonder beheerrechten (volgende mijlpaal)
 Home Assistant OS, VM 100 (http://192.168.1.211) ── P1, Enphase, Hue, Netatmo
```

De HA-interface gaat niet door de tunnel.

## Onderdelen

- **apps/api**: Fastify + TypeScript. Eén proces serveert de API onder `/api` en de
  gebouwde PWA. Configuratie via omgevingsvariabelen (zie `.env.example`). Geplande
  modules: koppeling (HA), energie, regelaar, meldingen (web-push), gebruikers en auditlog
  (SQLite).
- **apps/web**: React + Vite, installeerbaar als PWA. Schil volgens het ontwerp: zijbalk met
  hoofdmenu op de website, tabbalk op de telefoon, aparte gastweergave. Schermen:
  Overzicht, Energie, Klimaat, Zonnesturing, Verlichting (fase 2), Logboek, Beheer.
- **packages/shared**: types en constanten die API en web delen: `HealthResponse`,
  `MeResponse`, rollen en rechten, schermen/menu en de Eneco-tarieven.

## Toegangscontrole en rollen

Cloudflare Access staat vóór de hele hostname. Daarnaast controleert de API zelf de
`Cf-Access-Jwt-Assertion`-header (verdediging in de diepte).

- De token wordt geverifieerd met de publieke sleutels van
  `<CF_ACCESS_TEAM_DOMAIN>/cdn-cgi/access/certs`, met controle op issuer, audience
  (`CF_ACCESS_AUD`), verloopdatum en algoritme (RS256).
- Daarna zoekt de API de **rol** op in de eigen gebruikerslijst. Nu: `BEHEERDERS` in
  `.env`. Later: de gebruikerstabel in SQLite, met gasten en hun verloopdatum. Wie
  Access doorliet maar niet in de lijst staat, krijgt 403.
- `CF_ACCESS_ENABLED=false` zet de controle uit (alleen lokaal); iedereen is dan beheerder.
  Staat de controle aan zonder team-domein, AUD of beheerders, dan weigert de API te starten.
- `/api/health` valt bewust buiten de controle, zodat de Docker-healthcheck werkt.

| Rol | Mag zien | Mag bedienen |
| --- | --- | --- |
| Beheerder (2) | Alles | Alles, inclusief regels en gebruikersbeheer |
| Gast | Live energie, kamertemperaturen, standen van airco, cv en lampen | Niets |

## Endpoints

| Methode | Pad | Toegang | Beschrijving |
| --- | --- | --- | --- |
| GET | `/api/health` | open | Status, versie, uptime, of de toegangscontrole aanstaat |
| GET | `/api/me` | Access-token + rol | E-mailadres en rol van de ingelogde gebruiker |
| GET | `/api/overzicht` | beheerder | Overzicht: weer, kamers, stroom nu, vandaag, klimaat, zon per uur, panelen, logboek. |
| GET | `/api/energie?periode=…` (vandaag, gisteren) | beheerder | Energie: stromen nu (altijd live), de gekozen dag per uur en in totaal, waar de zon heen ging, per maand, per paneel (alleen vandaag). Onbekende periode: 400 |
| GET | `/api/klimaat` | beheerder | Klimaat: airco’s (stand, doel, waarom, overrulen) en de regels van de zonnesturing |
| GET | `/api/koppeling` | beheerder | Status van de koppeling met Home Assistant, welke entiteit waarvoor gebruikt wordt, de energiebronnen, de lampen per verdieping (`huis`) per gebied de apparaten (`ruimtes`) de zonneverwachting (`zonVerwachting`) en de Atag-entiteiten (`atag`) |
| GET | `/api/logboek` | beheerder | Logboek van de zonnesturing (nu in het geheugen), nieuwste eerst |
| GET | `/api/beheer` | beheerder (beheren) | Gebruikers (uit `BEHEERDERS`), beveiliging en koppelingen |
| GET | `/api/verlichting` | beheerder | Ruimtes (HA-gebieden) met lampen, stekkers en schakelaars; alleen lezen |
| GET | `/api/gas?periode=…` (vandaag, gisteren) | beheerder | Gas van de gekozen dag (m³, €, per uur, pieken, douche-schatting), per dag/week/maand en meterfrequentie. Onbekende periode: 400 |
| POST | `/api/bediening` | beheerder | Eén apparaat aan/uit: `{apparaat, actie: aan|uit}`; whitelist en opt-in in de API |
| POST | `/api/bediening/ruimte-uit` | beheerder | Alles uit in een ruimte, met `bevestigd: true` |
| POST | `/api/bediening/verdieping` | beheerder | Snelknop: `{ verdieping, actie }` (aan of uit), zonder bevestiging; per domein één HA-aanroep |
| POST | `/api/bediening/cv` | beheerder | Setpoint Atag ONE: `{doelC, bevestigd: true}`, 12–23 °C, stap 0,5 |
| GET | `/api/auditlog` | beheerder | Laatste 200 schrijfacties (SQLite) |
| GET | `/api/gast` | iedere rol | Beperkte gastweergave: zon nu, opgewekt vandaag, kamertemperaturen en standen; geen historie, logboek of aanwezigheid |

## Home Assistant

Met `HA_URL` en `HA_TOKEN` in `/opt/thuis/.env` halen `/api/overzicht`, `/api/energie` en
`/api/klimaat` hun gegevens live uit Home Assistant (`apps/api/src/ha/`); zonder die regels tonen
ze voorbeelddata (`bron: "voorbeeld"`). De koppeling is **alleen lezen**: één WebSocket met
`get_states`, recorder-statistieken (per 5 minuten, uur en maand) en `weather.get_forecasts`.
De entiteiten worden gezocht (Enphase Envoy, DSMR, Netatmo, weer) en zijn te overschrijven met
`HA_ENTITEITEN` en `HA_PANELEN`. Kosten en besparing per uur met de Eneco-tijdvakken.
Is Home Assistant onbereikbaar, dan antwoorden de schermroutes met 503 en een Nederlandse melding.

## Zonnesturing (schaduwmodus)

Met Home Assistant gekoppeld draait `SchaduwRegelaar` (`apps/api/src/regelaar/`) elke minuut:
meten (P1 netto, buitentemperatuur, kamers), 10 minuten middelen, beslissen met de regels uit
`REGELAAR_STANDAARD` (`packages/shared/src/zonnesturing.ts`) en loggen wat hij **zou** doen,
met de reden. Hij bedient niets: er is geen code die apparaten aanstuurt. Omdat de airco's niet
echt draaien, trekt hij per virtueel draaiende airco 900 W af van het overschot, en na elke
start of stop meet hij opnieuw 10 minuten. Het logboek staat in het geheugen (weg na een
herstart) tot de SQLite-auditlog er is.

## Deploy

Pull request → CI (lint, typecheck, test, build, Docker-rooktest) → merge naar `main` →
CI op `main` groen → workflow `Deploy` op de self-hosted runner `thuis-app` (CT 101).

`infra/deploy.sh` bouwt daar het image `thuis-app:<commit>`, start het met
`docker compose -p thuis-app` op `HOST_BIND:HOST_PORT` (192.168.1.212:8080) en wacht tot
`/api/health` `status: ok` en de nieuwe versie meldt. Lukt dat niet binnen 90 seconden,
dan zet het script de vorige versie terug en faalt de workflow. De productieconfiguratie
staat buiten de repo in `/opt/thuis/.env`; de deploy weigert als `CF_ACCESS_ENABLED` daar
uit staat. Alleen de container en images `thuis-app` worden aangeraakt, niet `cloudflared`.

## Nog niet gebouwd

- Gebruikerstabel, gastuitnodigingen, auditlog
- Meldingen; logboek bewaren in SQLite
