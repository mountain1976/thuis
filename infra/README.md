# infra

Hier komt de configuratie voor de omgeving waarin de thuis-app draait. Deployen hoort
nog niet bij deze mijlpaal; dit is het startpunt.

## Doelomgeving

- **Host:** Proxmox-mini-pc, met Docker in een VM of LXC.
- **Container:** `thuis-app`, gebouwd met de `Dockerfile` in de root en gestart met
  `docker compose up -d --build`. Configuratie uit `.env` naast `docker-compose.yml`.
- **Ingang:** Cloudflare Tunnel naar `http://<docker-host>:3000`, publieke hostname
  `thuis.agentic-sdw.com`.
  - Draait `cloudflared` op dezelfde host: laat `HOST_BIND=127.0.0.1`.
  - Draait `cloudflared` in een andere VM/LXC: zet `HOST_BIND` op het LAN-adres van de
    Docker-host en scherm de poort af met de Proxmox-firewall.
- **Toegang:** Cloudflare Access-applicatie op `thuis.agentic-sdw.com`, Google als
  identity provider, policy die alleen de twee beheerders toelaat. Neem het team-domein
  en de AUD-tag over in `.env` (`CF_ACCESS_TEAM_DOMAIN`, `CF_ACCESS_AUD`).
- **Home Assistant:** `192.168.1.211`, alleen vanaf het LAN bereikbaar.

## Geheimen

Alleen in `.env` op de host of in GitHub Secrets; nooit in deze map committen.
