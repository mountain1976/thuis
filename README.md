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

## Lokaal bekijken (Windows PowerShell)

Lokaal staat de **Cloudflare Access-controle uit**: je zet hem zelf uit met
`CF_ACCESS_ENABLED=false`. Zonder die regel weigert de API te starten (dan ontbreken
team-domein, AUD en `BEHEERDERS`). Met de controle uit ben je automatisch **beheerder**
en zie je het volledige menu; in de zijbalk staat "Lokale ontwikkeling" in plaats van een
e-mailadres. De dev-API leest `.env` niet; alleen de variabele hieronder telt.

Eenmalig, in de map `thuis`:

```powershell
npm ci
npm run build -w @thuis/shared   # de API gebruikt de gebouwde versie van packages/shared
```

Let op: er is **geen** `npm run dev`. Gebruik `npm run dev:api` en `npm run dev:web`.

#### Op de achtergrond starten (beide in één keer)

Vanuit PowerShell in de map `thuis` (na de eenmalige stap hierboven). Dit opent twee
geminimaliseerde vensters, "thuis API :3000" en "thuis web :5173":

```powershell
Start-Process pwsh -WorkingDirectory . -WindowStyle Minimized -ArgumentList '-NoExit','-Command','$Host.UI.RawUI.WindowTitle=''thuis API :3000''; $env:CF_ACCESS_ENABLED=''false''; npm run dev:api'
Start-Process pwsh -WorkingDirectory . -WindowStyle Minimized -ArgumentList '-NoExit','-Command','$Host.UI.RawUI.WindowTitle=''thuis web :5173''; npm run dev:web'
```

Stoppen: sluit die twee vensters, of stop wat er op de poorten luistert:

```powershell
Get-NetTCPConnection -LocalPort 3000,5173 -State Listen -ErrorAction SilentlyContinue |
  ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }
```

#### In twee eigen vensters

Terminal 1, de API op http://localhost:3000:

```powershell
cd C:\APPS\Thuis_APP\thuis
$env:CF_ACCESS_ENABLED = "false"
npm run dev:api
```

Terminal 2, de web-app op http://localhost:5173 (`/api` gaat door naar poort 3000):

```powershell
cd C:\APPS\Thuis_APP\thuis
npm run dev:web
```

Open daarna http://localhost:5173 in de browser. Smaller dan 720 px zie je de
telefoonweergave met de tabbalk onderaan (in Chrome: F12 en dan Ctrl+Shift+M).

- `$env:CF_ACCESS_ENABLED` geldt alleen voor dat PowerShell-venster. Zet hem nooit in de
  `.env` op de mini-pc.
- Pas je iets aan in `packages/shared`? Voer dan opnieuw `npm run build -w @thuis/shared`
  uit en herstart de API (Ctrl+C, `npm run dev:api`). De web-app gebruikt de bron direct en ververst meteen.
- De gastweergave zie je lokaal niet, omdat je met de controle uit altijd beheerder bent.
- Stoppen: Ctrl+C in beide vensters.
- Handige adressen: http://localhost:5173 (app), http://localhost:3000/api/health,
  http://localhost:3000/api/overzicht. Zonder `HA_URL`/`HA_TOKEN` in dat venster zie je voorbeelddata.

Met Docker:

```sh
docker compose up --build   # http://localhost:8080 (HOST_PORT)
```

## Meer lezen

- [`docs/design/README.md`](docs/design/README.md): het ontwerp (leidend), met de schermen in `docs/design/schermen/`
- [`CLAUDE.md`](CLAUDE.md): afspraken en commando's
- [`docs/architectuur.md`](docs/architectuur.md): hoe de onderdelen samenhangen
- [`infra/README.md`](infra/README.md): Proxmox, Docker en Cloudflare
