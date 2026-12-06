# infra

Configuratie en notities voor de omgeving waarin de thuis-app draait. Actuele installatie:
zie [`docs/design/README.md`](../docs/design/README.md#huidige-installatie-6-december-2026).

## Doelomgeving

| Onderdeel | Adres |
| --- | --- |
| Proxmox VE 9 (GMKtec NucBox G10) | `192.168.1.210:8006` |
| Home Assistant OS (VM 100) | `http://192.168.1.211` (standaard webpoort, niet 8123) |
| CT 101 `thuis-app` (Debian 13 + Docker, cloudflared, GitHub-runner) | `192.168.1.212` |
| Publiek | `https://thuis.agentic-sdw.com` |

- **Ingang:** de tunnelroute van tunnel `thuis` wijst naar `http://192.168.1.212:8080`.
  De container `cloudflared` draait los van de app en wordt door de deploy niet aangeraakt.
- **Toegang:** Cloudflare Access-applicatie op `thuis.agentic-sdw.com`.
  - Beheerders: Google als identity provider, met tweestapsverificatie.
  - Gasten (later): eenmalige code per e-mail (One-time PIN), met een verlopende policy.
- **Home Assistant:** alleen vanaf het LAN bereikbaar, niet via de tunnel.

## Deploy

Elke push naar `main` waarvan de CI groen is, start de workflow
[`Deploy`](../.github/workflows/deploy.yml) op de self-hosted runner `thuis-app`
(gebruiker `runner`, lid van de groep `docker`). Die roept [`deploy.sh`](deploy.sh) aan:

1. image `thuis-app:<commit>` bouwen;
2. starten met `docker compose -p thuis-app` op `HOST_BIND:HOST_PORT` uit `/opt/thuis/.env`;
3. `/api/health` moet binnen 90 s `status: ok` en de nieuwe versie melden;
4. lukt dat niet, dan wordt de vorige versie teruggezet en faalt de workflow.

De deploy weigert als `CF_ACCESS_ENABLED` in `/opt/thuis/.env` uit staat. Handmatig opnieuw
deployen: Actions → Deploy → *Run workflow* (op `main`).

Handmatig terugzetten op CT 101 (als gebruiker `runner`, in de checkout
`~/actions-runner/_work/thuis/thuis` of een andere kopie van de repo):

```sh
docker image ls thuis-app                       # beschikbare versies
THUIS_IMAGE=thuis-app:<versie> THUIS_ENV_FILE=/opt/thuis/.env \
  docker compose -p thuis-app --env-file /opt/thuis/.env up -d --no-build --force-recreate
```

## Productie-.env (`/opt/thuis/.env`)

Staat buiten de werkmap van de runner, zodat een checkout hem nooit overschrijft. Eenmalig
als root aanmaken:

```sh
install -d -o root -g runner -m 750 /opt/thuis
install -o root -g runner -m 640 /dev/null /opt/thuis/.env
nano /opt/thuis/.env
```

`runner` mag het bestand lezen, niet wijzigen. Welke regels erin horen, staat in
[`.env.example`](../.env.example). Voor productie: `HOST_BIND=192.168.1.212`,
`HOST_PORT=8080` en `CF_ACCESS_ENABLED=true`.

## Geheimen

Alleen in `/opt/thuis/.env` op de host of in GitHub Secrets; nooit in deze map committen.
