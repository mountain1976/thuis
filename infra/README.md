# infra

Hier komt de configuratie voor de omgeving waarin de thuis-app draait. Deployen hoort
nog niet bij deze mijlpaal; dit is het startpunt. Actuele installatie: zie
[`docs/design/README.md`](../docs/design/README.md#huidige-installatie-6-december-2026).

## Doelomgeving

| Onderdeel | Adres |
| --- | --- |
| Proxmox VE 9 (GMKtec NucBox G10) | `192.168.1.210:8006` |
| Home Assistant OS (VM 100) | `http://192.168.1.211` (standaard webpoort, niet 8123) |
| CT 101 `thuis-app` (Debian 13 + Docker, cloudflared) | `192.168.1.212` |
| Publiek | `https://thuis.agentic-sdw.com` |

- **Container:** `thuis-app`, gebouwd met de `Dockerfile` in de root en gestart met
  `docker compose up -d --build` in CT 101. Configuratie uit `.env` naast `docker-compose.yml`.
- **Ingang:** de tunnelroute van tunnel `thuis` wijst naar `http://192.168.1.212:8080`
  (nu nog een tijdelijke nginx-testpagina). Zet in `.env` `HOST_BIND=192.168.1.212` en
  `HOST_PORT=8080` en stop nginx, of pas de tunnelroute aan naar een andere poort.
- **Toegang:** Cloudflare Access-applicatie op `thuis.agentic-sdw.com`.
  - Beheerders: Google als identity provider, met tweestapsverificatie.
  - Gasten (later): eenmalige code per e-mail (One-time PIN), met een verlopende policy.
  - Neem team-domein en AUD-tag over in `.env` (`CF_ACCESS_TEAM_DOMAIN`, `CF_ACCESS_AUD`)
    en zet de beheerders in `BEHEERDERS`.
- **Home Assistant:** alleen vanaf het LAN bereikbaar, niet via de tunnel.

## Geheimen

Alleen in `.env` op de host of in GitHub Secrets; nooit in deze map committen.
