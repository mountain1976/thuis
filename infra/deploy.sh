#!/usr/bin/env bash
# Deploy van de thuis-app op CT 101. Wordt aangeroepen door .github/workflows/deploy.yml
# op de self-hosted runner, vanuit de root van de repo-checkout.
#
#   infra/deploy.sh <versie>
#
# 1. Bouwt het image thuis-app:<versie>.
# 2. Start het met docker compose (project "thuis-app") op HOST_BIND:HOST_PORT.
# 3. Controleert /api/health (status ok en de juiste versie).
# 4. Mislukt dat: de vorige versie wordt teruggezet en het script stopt met een fout.
#
# Raakt alleen de container en images "thuis-app" aan; andere containers (zoals
# cloudflared) blijven buiten schot.
set -euo pipefail

VERSIE="${1:?Gebruik: infra/deploy.sh <versie>}"
ENV_FILE="${THUIS_ENV_FILE:-/opt/thuis/.env}"
PROJECT="thuis-app"
CONTAINER="thuis-app"
IMAGE_REPO="thuis-app"
HEALTH_TIMEOUT="${HEALTH_TIMEOUT:-90}"

log() { echo "[deploy] $*"; }
fout() { echo "::error::$*" >&2; }

# ---------- controles vooraf ----------
if [[ ! -r "$ENV_FILE" ]]; then
  fout "Productie-.env niet leesbaar: $ENV_FILE (zie infra/README.md)."
  exit 1
fi

env_waarde() {
  # Laatste niet-commentaarregel NAAM=waarde; aanhalingstekens eraf.
  grep -E "^[[:space:]]*$1=" "$ENV_FILE" | tail -n 1 | cut -d= -f2- \
    | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//' -e 's/^"\(.*\)"$/\1/' -e "s/^'\(.*\)'$/\1/"
}

access="$(env_waarde CF_ACCESS_ENABLED | tr '[:upper:]' '[:lower:]')"
if [[ -n "$access" && "$access" != "true" && "$access" != "1" && "$access" != "ja" && "$access" != "aan" ]]; then
  fout "CF_ACCESS_ENABLED staat uit in $ENV_FILE. In productie moet de Access-controle aan staan."
  exit 1
fi

HOST_BIND="$(env_waarde HOST_BIND)"; HOST_BIND="${HOST_BIND:-127.0.0.1}"
HOST_PORT="$(env_waarde HOST_PORT)"; HOST_PORT="${HOST_PORT:-8080}"
HEALTH_URL="http://${HOST_BIND}:${HOST_PORT}/api/health"

compose() {
  docker compose -p "$PROJECT" -f docker-compose.yml --env-file "$ENV_FILE" "$@"
}
export THUIS_ENV_FILE="$ENV_FILE"

wacht_op_health() {
  local verwacht="$1" einde=$((SECONDS + HEALTH_TIMEOUT)) antwoord
  while (( SECONDS < einde )); do
    if antwoord="$(curl -fsS --max-time 5 "$HEALTH_URL" 2>/dev/null)" \
      && grep -q '"status":"ok"' <<<"$antwoord" \
      && grep -q "\"version\":\"${verwacht}\"" <<<"$antwoord"; then
      log "Gezond: $antwoord"
      return 0
    fi
    sleep 2
  done
  return 1
}

# ---------- vorige versie onthouden ----------
VORIGE="$(docker inspect --format '{{.Config.Image}}' "$CONTAINER" 2>/dev/null || true)"
VORIGE_VERSIE=""
if [[ -n "$VORIGE" ]]; then
  VORIGE_VERSIE="$(docker inspect --format '{{range .Config.Env}}{{println .}}{{end}}' "$VORIGE" 2>/dev/null \
    | sed -n 's/^APP_VERSION=//p' | head -n 1 || true)"
  log "Huidige versie: $VORIGE (${VORIGE_VERSIE:-versie onbekend})"
else
  log "Er draait nog geen container $CONTAINER."
fi

# ---------- bouwen ----------
NIEUW="${IMAGE_REPO}:${VERSIE}"
log "Bouwen: $NIEUW"
export THUIS_IMAGE="$NIEUW" APP_VERSION="$VERSIE"
compose build --pull

# ---------- starten ----------
log "Starten op ${HOST_BIND}:${HOST_PORT}"
compose up -d --no-build --force-recreate --remove-orphans

if wacht_op_health "$VERSIE"; then
  docker tag "$NIEUW" "${IMAGE_REPO}:latest"
  log "Deploy geslaagd: $NIEUW"

  # Opruimen: alleen thuis-app-images; bewaar de nieuwste 3 versies en de vorige.
  # docker image ls sorteert van nieuw naar oud.
  bewaard=0
  while read -r tag; do
    case "$tag" in latest|"<none>"|"$VERSIE"|"${VORIGE#"${IMAGE_REPO}":}") continue ;; esac
    if (( bewaard < 2 )); then bewaard=$((bewaard + 1)); continue; fi
    docker image rm "${IMAGE_REPO}:${tag}" >/dev/null 2>&1 || true
  done < <(docker image ls "$IMAGE_REPO" --format '{{.Tag}}' || true)
  exit 0
fi

# ---------- terugzetten ----------
fout "Health check mislukt voor $NIEUW ($HEALTH_URL)."
docker logs --tail 100 "$CONTAINER" 2>&1 || true

if [[ -z "$VORIGE" ]]; then
  fout "Geen vorige versie om terug te zetten; de nieuwe container blijft staan voor onderzoek."
  exit 1
fi

log "Vorige versie terugzetten: $VORIGE"
export THUIS_IMAGE="$VORIGE" APP_VERSION="$VORIGE_VERSIE"
compose up -d --no-build --force-recreate --remove-orphans
if [[ -n "$VORIGE_VERSIE" ]] && wacht_op_health "$VORIGE_VERSIE"; then
  fout "Deploy mislukt; vorige versie $VORIGE draait weer."
elif curl -fsS --max-time 5 "$HEALTH_URL" >/dev/null 2>&1; then
  fout "Deploy mislukt; vorige versie $VORIGE teruggezet en /api/health antwoordt."
else
  fout "Deploy mislukt én de vorige versie $VORIGE is niet gezond. Handmatig ingrijpen nodig."
fi
exit 1
