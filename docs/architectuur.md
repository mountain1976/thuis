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

## Deploy (volgende mijlpaal)

Pull request → GitHub Actions (lint, test, build) → merge → self-hosted runner op CT 101
haalt images op, doet een health-check en zet bij falen de vorige versie terug.

## Nog niet gebouwd

- Deploy naar CT 101 en de tunnelroute naar de app (nu nog een nginx-testpagina op :8080)
- Koppeling met Home Assistant
- Overzicht en Energie volgens `docs/design/schermen/` (de schermen zijn nu lege plekken in de schil)
- Gebruikerstabel, gastuitnodigingen, auditlog
- Meldingen en de regelaar (schaduwmodus)
