# thuis

Thuisautomatisering: een eigen app bovenop Home Assistant, als PWA bereikbaar via
`thuis.agentic-sdw.com` (achter Cloudflare Access).

## Snel starten

Vereist: Node 24 (zie `.nvmrc`).

```sh
npm ci
cp .env.example .env        # en vul in
npm run build
```

Lokaal ontwikkelen (zonder Cloudflare Access):

```sh
# terminal 1 (PowerShell: $env:CF_ACCESS_ENABLED="false"; npm run dev:api)
CF_ACCESS_ENABLED=false npm run dev:api
# terminal 2
npm run dev:web             # http://localhost:5173
```

Met Docker:

```sh
docker compose up --build   # http://localhost:3000
```

## Meer lezen

- [`CLAUDE.md`](CLAUDE.md): afspraken en commando's
- [`docs/architectuur.md`](docs/architectuur.md): hoe de onderdelen samenhangen
- [`infra/README.md`](infra/README.md): Proxmox, Docker en Cloudflare
