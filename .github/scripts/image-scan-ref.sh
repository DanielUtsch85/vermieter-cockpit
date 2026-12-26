#!/usr/bin/env bash
# Image reference of one service of the stack for the image scan (.github/workflows/image-scan.yml, VC-X-84 part 3,
# ADR-045). Usage: image-scan-ref.sh list | image-scan-ref.sh <service>
#
#   list       prints the services of docker-compose.yml plus docker-compose.proxy.yml as a JSON array (the scan matrix),
#              so a new service is scanned without changing the workflow (de-migrate, de-backend's image, once).
#   <service>  prints `ref=<image>` and `kind=built|pulled` for $GITHUB_OUTPUT. A service with a `build:` section
#              (de-backend, cockpit-ui, the MRE overlays, caddy since VC-X-130) is built first and its local image named; any other service is
#              named by its pinned reference (tag@sha256:...), which Trivy pulls itself.
#
# Needs docker with the compose plugin and jq. COMPOSE_PROJECT_NAME fixes the name of built images (<project>-<service>).
set -euo pipefail

files=(-f docker-compose.yml -f docker-compose.proxy.yml)
project=${COMPOSE_PROJECT_NAME:?COMPOSE_PROJECT_NAME must be set}
rendered=$(docker compose "${files[@]}" config --format json)

if [ "${1:-}" = list ]; then
  # de-migrate is built from de-backend's Dockerfile (api-design §58Z rule 2): the same image, scanned once as de-backend.
  jq -c '[.services | keys[] | select(. != "de-migrate")]' <<<"$rendered"
  exit 0
fi

service=${1:?usage: image-scan-ref.sh list | <service>}
jq -e --arg s "$service" '.services | has($s)' <<<"$rendered" >/dev/null || {
  echo "no service $service in docker-compose.yml + docker-compose.proxy.yml" >&2
  exit 1
}

if jq -e --arg s "$service" '.services[$s].build != null' <<<"$rendered" >/dev/null; then
  docker compose "${files[@]}" build "$service" >&2
  ref=$(jq -r --arg s "$service" --arg p "$project" '.services[$s].image // ($p + "-" + $s)' <<<"$rendered")
  kind=built
else
  ref=$(jq -r --arg s "$service" '.services[$s].image' <<<"$rendered")
  kind=pulled
fi

echo "ref=$ref"
echo "kind=$kind"
