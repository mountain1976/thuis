# Architectuur

```
 Telefoon / laptop (PWA)
        │  https://thuis.agentic-sdw.com
        ▼
 Cloudflare Access ── Google-login, alleen de twee beheerders
        │  voegt Cf-Access-Jwt-Assertion toe
        ▼
 Cloudflare Tunnel (cloudflared)
        │
        ▼
 Proxmox-mini-pc ── Docker-container "thuis-app" (:3000)
        │   ├── /api/*   Fastify-API (apps/api)
        │   └── /*       gebouwde PWA (apps/web/dist)
        │
        ▼  (volgende mijlpaal)
 Home Assistant 192.168.1.211 ── P1-meter, Enphase, Hue, Netatmo
```

## Onderdelen

- **apps/api**: Fastify + TypeScript. Eén proces serveert de API onder `/api` en de
  gebouwde PWA. Configuratie via omgevingsvariabelen (zie `.env.example`).
- **apps/web**: React + Vite. Installeerbaar als PWA via `vite-plugin-pwa`; de service
  worker cachet alleen de app-schil.
- **packages/shared**: types die API en web delen, zoals `HealthResponse`.

## Toegangscontrole

Cloudflare Access staat vóór de hele hostname. Daarnaast controleert de API zelf de
`Cf-Access-Jwt-Assertion`-header (verdediging in de diepte: wie de tunnel omzeilt, bijv.
vanaf het lokale netwerk, komt er zonder geldige token niet in).

- De token wordt geverifieerd met de publieke sleutels van
  `<CF_ACCESS_TEAM_DOMAIN>/cdn-cgi/access/certs`, met controle op issuer, audience
  (`CF_ACCESS_AUD`), verloopdatum en algoritme (RS256).
- `CF_ACCESS_ENABLED=false` zet de controle uit (alleen voor lokale ontwikkeling). Staat
  hij aan zonder team-domein of AUD, dan weigert de API te starten.
- `/api/health` valt bewust buiten de controle, zodat de Docker-healthcheck werkt. Het
  antwoord bevat geen gevoelige gegevens.
- `GET /api/me` geeft het e-mailadres uit de token terug; handig om de koppeling te testen.

## Endpoints

| Methode | Pad | Toegang | Beschrijving |
| --- | --- | --- | --- |
| GET | `/api/health` | open | Status, versie, uptime, of de toegangscontrole aanstaat |
| GET | `/api/me` | Access-token | E-mailadres van de ingelogde beheerder |

## Nog niet gebouwd

- Deployment naar de mini-pc
- Koppeling met Home Assistant (`HA_URL`, `HA_TOKEN` staan al als commentaar in `.env.example`)
- Zonnesturing
