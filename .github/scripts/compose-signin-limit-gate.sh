#!/usr/bin/env bash
# The rate limit of the MRE sign-in in Caddy (VC-X-130, docs/architecture/api-design.md §93B tests 3 to 5; Entscheidung
# des Projektinhabers, 2026-12-26: „alle neun wie vorgeschlagen“, Frage 8: „bestehende Gates hoch, neues Gate mit
# Standard“).
#
# Runs in the job compose-smoke after the other steps, against the stack docker-compose.yml plus docker-compose.proxy.yml
# they leave. The job raises MRE_SIGNIN_RATE_LIMIT_EVENTS for the gates that sign in often; this gate re-creates only
# Caddy with the defaults of docker-compose.proxy.yml (10 requests per address in 5 minutes, the limit on), so a fresh
# Caddy starts with empty counters, and checks through Caddy:
#   3. ten sign-ins with a wrong password answer 401; the eleventh, with the correct password, answers 429 without a
#      body, with a whole-number Retry-After of at least 1 and Cache-Control: no-store; a twelfth on the path with a
#      trailing slash answers 429 too; neither reached the authenticator (its request log has exactly the ten calls); during the block a refresh with the cookie answers
#      200, /api/v1/health with the token answers 200, and a GET on the sign-in path is not answered 429;
#   4. Caddy's log has the JSON lines of the limited route with status 401 and 429, and none of: the client address,
#      a request or response header (Cookie, Set-Cookie, Authorization), the e-mail, the password, the cookie, the token;
#   5. with MRE_SIGNIN_RATE_LIMIT=off, twelve sign-ins in a row are not answered 429.
# At the end Caddy runs again with the job's settings, and sign-up is closed again (MRE_SIGNUP unset).
#
# Every request of the runner reaches Caddy from the same address, so that two addresses get two counters is not
# provable here; compose-proxy-check.sh checks that the key is {remote_host} (§93B mutation 6). Needs docker, curl, jq
# and openssl. Synthetic account only (gate-limit-*@example.com).
set -euo pipefail

host=${COCKPIT_HOSTNAME:-cockpit.internal}
base="https://$host"
files=(-f docker-compose.yml -f docker-compose.proxy.yml)
signin="$base/api/v2/authenticator/landlord/signin"
work=$(mktemp -d)

fail() {
  echo "GATE FAILED: $*" >&2
  exit 1
}
on_exit() {
  local status=$?
  if [ "$status" != 0 ]; then
    echo "--- logs of caddy and authenticator (last 60 lines each) ---" >&2
    docker compose "${files[@]}" logs --no-color --tail=60 caddy authenticator >&2 || true
  fi
  rm -rf "$work"
}
trap on_exit EXIT

ca="$work/caddy-root.crt"
req() { # curl through Caddy; sets $code, the headers in $work/h, the body in $work/b
  code=$(curl -sS --noproxy '*' --cacert "$ca" --resolve "$host:443:127.0.0.1" \
    -D "$work/h" -o "$work/b" -w '%{http_code}' "$@") || fail "curl could not reach $base: $*"
}
header() { # name -> value of the first such header, CR stripped
  { grep -i "^$1:" "$work/h" || true; } | head -n1 | cut -d: -f2- | tr -d '\r' | sed 's/^ *//'
}
caddy_up() { # env-prefix... : re-create Caddy alone with the given settings, then wait until it answers over TLS
  "$@" docker compose "${files[@]}" up -d --no-deps --force-recreate --wait --wait-timeout 120 caddy
  for _ in $(seq 1 30); do
    if docker compose "${files[@]}" exec -T caddy cat /data/caddy/pki/authorities/local/root.crt >"$ca" 2>/dev/null &&
      openssl x509 -in "$ca" -noout 2>/dev/null &&
      curl -s --noproxy '*' --cacert "$ca" --resolve "$host:443:127.0.0.1" -o /dev/null "$base/landlord/signin"; then
      return 0
    fi
    sleep 1
  done
  fail "Caddy does not answer over TLS 30 s after it was re-created"
}
caddy_env() { docker compose "${files[@]}" exec -T caddy printenv "$1"; }

# An account through Caddy as it runs for the other gates (the job's high number), sign-up opened for this run only.
MRE_SIGNUP=true docker compose "${files[@]}" up -d --no-deps --wait --wait-timeout 120 authenticator landlord-frontend
docker compose "${files[@]}" exec -T caddy cat /data/caddy/pki/authorities/local/root.crt >"$ca"
run="$(date +%s)-$$"
email="gate-limit-$run@example.com"
password="Gate-$run-limit"
json=(-H 'content-type: application/json')
for _ in $(seq 1 60); do # the authenticator has no healthcheck
  req -X POST "${json[@]}" "$base/api/v2/authenticator/landlord/signup" \
    -d "{\"firstname\":\"Gate\",\"lastname\":\"Limit\",\"email\":\"$email\",\"password\":\"$password\"}"
  [ "$code" = 201 ] && break
  sleep 1
done
[ "$code" = 201 ] || fail "sign-up $email: HTTP $code"
req -X POST "${json[@]}" "$signin" -d "{\"email\":\"$email\",\"password\":\"$password\"}"
[ "$code" = 200 ] || fail "sign-in $email before the limit: HTTP $code"
token=$(jq -r '.accessToken // empty' "$work/b")
cookie=$(grep -i '^set-cookie:[[:space:]]*refreshToken=' "$work/h" | head -n1 | tr -d '\r' | sed -E 's/^[^:]+:[[:space:]]*//; s/;.*$//')
[ -n "$token" ] && [ -n "$cookie" ] || fail "sign-in $email: no accessToken or no refresh cookie"
req -X POST "${json[@]}" -H "authorization: Bearer $token" "$base/api/v2/realms" \
  -d "{\"name\":\"Gate limit $run\",\"currency\":\"EUR\",\"locale\":\"de-DE\",\"members\":[{\"name\":\"Admin\",\"email\":\"$email\",\"role\":\"administrator\",\"registered\":true}]}"
[ "$code" = 200 ] || fail "create MRE realm: HTTP $code"
realm=$(jq -r '._id // empty' "$work/b")
[ -n "$realm" ] || fail "create realm: no _id in the answer"

# 3. Caddy with the defaults of docker-compose.proxy.yml.
caddy_up env -u MRE_SIGNIN_RATE_LIMIT -u MRE_SIGNIN_RATE_LIMIT_EVENTS
[ "$(caddy_env MRE_SIGNIN_RATE_LIMIT_EVENTS)" = 10 ] && [ "$(caddy_env MRE_SIGNIN_RATE_LIMIT)" = on ] ||
  fail "Caddy does not run with the defaults (10, on)"
sleep 1 # docker logs --since counts in whole seconds
since=$(date -u +%Y-%m-%dT%H:%M:%SZ)
sleep 1
for i in $(seq 1 10); do
  req -X POST "${json[@]}" "$signin" -d "{\"email\":\"$email\",\"password\":\"wrong-$i\"}"
  [ "$code" = 401 ] || fail "sign-in $i of 10 with a wrong password: expected HTTP 401, got $code"
done
echo "10 sign-ins with a wrong password: HTTP 401 each"
req -X POST "${json[@]}" "$signin" -d "{\"email\":\"$email\",\"password\":\"$password\"}"
[ "$code" = 429 ] || fail "sign-in 11 with the correct password: expected HTTP 429, got $code"
retry=$(header retry-after)
[[ "$retry" =~ ^[0-9]+$ ]] && [ "$retry" -ge 1 ] || fail "429: Retry-After '${retry:-<none>}' is not a whole number >= 1"
[ "$(header cache-control)" = no-store ] || fail "429: Cache-Control is '$(header cache-control)', not no-store"
[ ! -s "$work/b" ] || fail "429: the answer has a body: $(head -c 200 "$work/b")"
echo "sign-in 11 with the correct password: HTTP 429, Retry-After $retry, Cache-Control no-store, no body"
# The trailing slash: Express serves /signin/ like /signin, so it must be limited too (review of #606, K1).
req -X POST "${json[@]}" "$signin/" -d "{\"email\":\"$email\",\"password\":\"$password\"}"
[ "$code" = 429 ] || fail "sign-in 12 on the path with a trailing slash: expected HTTP 429, got $code"
echo "sign-in 12 on the path with a trailing slash: HTTP 429"
sleep 1
calls=$(docker compose "${files[@]}" logs --no-color --no-log-prefix --since "$since" authenticator |
  grep -cE '<I> POST [0-9]{3} [0-9.]+ms /landlord/signin/?[[:space:]]*$' || true)
[ "$calls" = 10 ] || fail "the authenticator logged $calls sign-in calls since the limit started, expected exactly 10"
echo "the authenticator saw exactly the 10 sign-ins, not the 11th nor the 12th with the trailing slash"

req -X POST -H "cookie: $cookie" "$base/api/v2/authenticator/landlord/refreshtoken"
[ "$code" = 200 ] || fail "refresh with the cookie during the block: expected HTTP 200, got $code"
token=$(jq -r '.accessToken // empty' "$work/b")
[ -n "$token" ] || fail "refresh during the block: no accessToken"
req -H "authorization: Bearer $token" -H "organizationid: $realm" "$base/api/v1/health"
[ "$code" = 200 ] || fail "GET /api/v1/health with the token during the block: expected HTTP 200, got $code"
req "$signin"
[ "$code" != 429 ] || fail "GET on the sign-in path during the block is answered 429"
echo "during the block: refresh 200, /api/v1/health 200, GET on the sign-in path HTTP $code"

# 4. The log of the limited route: JSON lines with 401 and 429, nothing personal. The container is the one re-created
# above, so its log holds only this gate's requests.
sleep 1
caddy_log=$(docker compose "${files[@]}" logs --no-color --no-log-prefix caddy)
access=$(grep -F '"logger":"http.log.access.mre_signin"' <<<"$caddy_log" || true)
for status in 401 429; do
  jq -c --argjson s "$status" 'select(.request.uri == "/api/v2/authenticator/landlord/signin" and .status == $s)' \
    <<<"$access" | grep -q . || fail "no log line of the sign-in route with status $status"
done
[ "$(jq -s 'map(select(.status == 401)) | length' <<<"$access")" -ge 10 ] ||
  fail "fewer than 10 log lines with status 401 on the sign-in route"
gateway_ip=$(docker network inspect "$(docker compose "${files[@]}" config --format json | jq -r '.name')_net" |
  jq -r '.[0].IPAM.Config[0].Gateway // empty')
[ -n "$gateway_ip" ] || fail "no gateway address of the compose network"
for needle in "$gateway_ip" '"remote_ip"' '"client_ip"' '"headers"' '"resp_headers"' 'Cookie' 'Authorization' "$email"; do
  ! grep -qiF -- "$needle" <<<"$caddy_log" || fail "Caddy's log holds $needle"
done
for secret in "$password" "${cookie#*=}" "$token"; do
  ! grep -qF -- "$secret" <<<"$caddy_log" || fail "Caddy's log holds the password, the refresh cookie or the token"
done
echo "Caddy's log: $(grep -c . <<<"$access") lines of the sign-in route, with 401 and 429, no address, header, e-mail, password, cookie or token"

# 5. The switch off: the route behaves as before VC-X-130.
caddy_up env -u MRE_SIGNIN_RATE_LIMIT_EVENTS MRE_SIGNIN_RATE_LIMIT=off
for i in $(seq 1 12); do
  req -X POST "${json[@]}" "$signin" -d "{\"email\":\"$email\",\"password\":\"wrong-off-$i\"}"
  [ "$code" = 401 ] || fail "sign-in $i of 12 with MRE_SIGNIN_RATE_LIMIT=off: expected HTTP 401, got $code"
done
echo "MRE_SIGNIN_RATE_LIMIT=off: 12 sign-ins in a row, none answered 429"

# Back to the job's settings, sign-up closed with the productive default.
caddy_up env
env -u MRE_SIGNUP docker compose "${files[@]}" up -d --no-deps --wait --wait-timeout 120 authenticator landlord-frontend

echo "sign-in limit through Caddy ($host): OK"
