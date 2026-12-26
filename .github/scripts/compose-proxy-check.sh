#!/usr/bin/env bash
# Issue #281 item 4 (docs/development/betrieb.md §9; Entscheidung des Projektinhabers, 2026-11-06): the optional
# proxy override still renders together with docker-compose.yml, publishes Caddy on no wildcard address, every service
# restarts on its own (issue #398), and the Caddyfile is valid in the very Caddy image the override builds. Needs docker; starts nothing of the stack.
# Since VC-X-130 (api-design.md §93B test 1) that image is built from deploy/caddy with the rate-limit module: it lists the
# module, the Caddyfile validates with the defaults of the sign-in limit and with `off`, an unknown value of either
# setting fails `caddy validate`, and the limit is keyed by the address Caddy sees.
set -euo pipefail

files=(-f docker-compose.yml -f docker-compose.proxy.yml)
docker compose "${files[@]}" config -q

rendered=$(docker compose "${files[@]}" config --format json)
# VPN-only: every published port of Caddy has an explicit host address (default 127.0.0.1), never 0.0.0.0.
bad=$(echo "$rendered" | jq -r '.services.caddy.ports[] | select((.host_ip // "") == "" or .host_ip == "0.0.0.0" or .host_ip == "::") | .published')
if [ -n "$bad" ]; then
  echo "caddy publishes port(s) $bad without a VPN address" >&2
  exit 1
fi
echo "$rendered" | jq -e '.services.authenticator.environment.SIGNUP == "false"' > /dev/null || {
  echo "MRE sign-up is not closed by default in the proxy override" >&2
  exit 1
}

# The MRE landlord UI (VC-X-80): reached only through the gateway, so no published port; its sign-up page follows
# MRE_SIGNUP like the authenticator and is hidden by default; the gateway serves it under /landlord.
echo "$rendered" | jq -e '.services["landlord-frontend"] | (.ports // []) == [] and .environment.SIGNUP == "false"' > /dev/null || {
  echo "landlord-frontend publishes a port or shows sign-up by default in the proxy override" >&2
  exit 1
}
echo "$rendered" | jq -e '.services.gateway.environment | .EXPOSE_FRONTENDS == "true" and .LANDLORD_BASE_PATH == "/landlord" and .LANDLORD_FRONTEND_URL == "http://landlord-frontend:8180"' > /dev/null || {
  echo "the gateway does not serve landlord-frontend under /landlord" >&2
  exit 1
}

# Automatic restart after a crash or a host reboot (issue #398; Auftrag des Projektinhabers, 2026-11-18: „Bitte den
# vollständigen automatischen Wiederanlauf gewährleisten …“): every service of the productive stack has
# `restart: unless-stopped` (or `always`), in the base file and with the override alike. The restart itself is checked in
# compose-smoke by .github/scripts/compose-restart-check.sh. The one exception is the one-shot step de-migrate
# (api-design §58Z rule 2): it must have `restart: "no"`, so a failed step stays failed and de-backend stays off.
for rendered_set in "$(docker compose -f docker-compose.yml config --format json)" "$rendered"; do
  echo "$rendered_set" | jq -e '.services["de-migrate"].restart == "no"' >/dev/null || {
    echo 'de-migrate must have restart: "no"' >&2
    exit 1
  }
  missing=$(echo "$rendered_set" | jq -r '.services | to_entries[] | select(.key != "de-migrate") | select(.value.restart != "unless-stopped" and .value.restart != "always") | .key')
  if [ -n "$missing" ]; then
    echo "service(s) without restart: unless-stopped: $(echo $missing)" >&2
    exit 1
  fi
done

# VC-X-130: Caddy is built here, not pulled, with the defaults of the sign-in limit when .env and the job set nothing
# (CI raises MRE_SIGNIN_RATE_LIMIT_EVENTS for its gates, so the defaults are rendered without it).
defaults=$(env -u MRE_SIGNIN_RATE_LIMIT -u MRE_SIGNIN_RATE_LIMIT_EVENTS docker compose "${files[@]}" config --format json)
echo "$defaults" | jq -e '.services.caddy.build.context // "" | test("/deploy/caddy$")' >/dev/null || {
  echo "caddy is not built from deploy/caddy in the proxy override" >&2
  exit 1
}
echo "$defaults" | jq -e '.services.caddy.environment | .MRE_SIGNIN_RATE_LIMIT == "on" and .MRE_SIGNIN_RATE_LIMIT_EVENTS == "10"' >/dev/null || {
  echo "the sign-in limit of caddy is not on with 10 events by default" >&2
  exit 1
}

# VC-X-135 (betrieb.md §9.6.3, Frage 1): the write stop's directory is in the proxy, read-only, where the Caddyfile looks.
echo "$defaults" | jq -e '[.services.caddy.volumes[] | select(.target == "/srv/schreibstopp" and .read_only == true and (.source | test("/deploy/schreibstopp$")))] | length == 1' >/dev/null || {
  echo "caddy does not mount deploy/schreibstopp read-only at /srv/schreibstopp (the write stop of update.sh)" >&2
  exit 1
}
grep -qE '^\s*root /srv/schreibstopp\s*$' deploy/caddy/Caddyfile || {
  echo "deploy/caddy/Caddyfile does not look for the write stop in /srv/schreibstopp" >&2
  exit 1
}

docker compose "${files[@]}" build caddy
image="$(echo "$rendered" | jq -r '.name')-caddy"
docker run --rm "$image" caddy list-modules | grep -qx 'http.handlers.rate_limit' || {
  echo "the caddy image ($image) has no http.handlers.rate_limit" >&2
  exit 1
}
validate() { # env settings for the Caddyfile...
  local args=(-e COCKPIT_HOSTNAME=cockpit.internal -e COCKPIT_UI_UPSTREAM=cockpit-ui:80) kv
  for kv in "$@"; do args+=(-e "$kv"); done
  docker run --rm "${args[@]}" -v "$PWD/deploy/caddy:/etc/caddy:ro" "$image" \
    caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
}
validate
validate MRE_SIGNIN_RATE_LIMIT=off
validate MRE_SIGNIN_RATE_LIMIT=on MRE_SIGNIN_RATE_LIMIT_EVENTS=1000
# §93B edge case 8: an unknown value stops the start, never a silent default.
for bad in MRE_SIGNIN_RATE_LIMIT=maybe MRE_SIGNIN_RATE_LIMIT=OFF MRE_SIGNIN_RATE_LIMIT_EVENTS=ten MRE_SIGNIN_RATE_LIMIT_EVENTS=0; do
  if validate "$bad" >/dev/null 2>&1; then
    echo "the Caddyfile validates with $bad; an unknown value must stop Caddy's start" >&2
    exit 1
  fi
done
# §93B rule 3 (mutation 6, not provable with the one runner address): the key is the address Caddy sees, and no
# trusted_proxies lets an incoming X-Forwarded-For choose it.
grep -qE '^\s*key \{remote_host\}\s*$' deploy/caddy/Caddyfile || {
  echo "the sign-in limit is not keyed by {remote_host} in deploy/caddy/Caddyfile" >&2
  exit 1
}
if grep -qE '^\s*trusted_proxies' deploy/caddy/Caddyfile; then
  echo "deploy/caddy/Caddyfile sets trusted_proxies: a client could choose the key of the sign-in limit" >&2
  exit 1
fi
echo "proxy override and Caddyfile ($image, with http.handlers.rate_limit): OK"
