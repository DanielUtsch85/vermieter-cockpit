#!/usr/bin/env bash
# Update gate of VC-X-135 (docs/development/betrieb.md §9.6.3) in the job compose-smoke, against the full stack the steps
# before leave (docker-compose.yml plus docker-compose.proxy.yml, the runner trusting Caddy's local CA, cockpit.internal
# on loopback, .env with the hostname; see the `update.sh --status` step in ci.yml).
#
# Part 1, the write stop at the real proxy (§9.6.3 test 3; Entscheidung des Projektinhabers, 2026-12-27, Frage 1): with
# the file `aktiv` in the stop directory, a POST of DE and of MRE answers 503 with Retry-After and X-Schreibstopp and
# never reaches a backend, GET is answered by the backend, sign-in and session renewal stay open; without the file every
# answer is as before. Caddy is not restarted for it.
#
# Part 2, the way back with a migration broken on purpose (§9.6.3 rule 5, Frage 5: „Gate in compose-smoke mit
# absichtlich kaputter Migration“): a throwaway checkout of this commit as A and a commit B with a migration that throws;
# `update.sh --ja` builds B, stops writes, counts, backs up, starts (de-migrate fails), backs up the current state once
# more (rule 4) and ends with the stop held; then the way back of betrieb.md §9.5 / §6 steps 4 to 8 from the backup of
# before the update, `--schreiben-freigeben`, and `update.sh --status` with the same count as before the update. The
# checked commit stays A. At the end the stack runs again from this checkout, as the next steps expect.
#
# Synthetic data only: what the gates before left in the stack.
set -euo pipefail

ws=$(cd "$(dirname "$0")/../.." && pwd)
base=https://cockpit.internal
proxy_compose=(docker compose -f docker-compose.yml -f docker-compose.proxy.yml)
project=$(docker compose -f "$ws/docker-compose.yml" -f "$ws/docker-compose.proxy.yml" config --format json | jq -r .name)
export COMPOSE_PROJECT_NAME=$project
# One stop directory for the running proxy (started from this checkout) and for the throwaway checkout of part 2.
export UPDATE_SCHREIBSTOPP_DIR=$ws/deploy/schreibstopp
stop_file=$UPDATE_SCHREIBSTOPP_DIR/aktiv
t=$(mktemp -d "${RUNNER_TEMP:-/tmp}/update-gate.XXXXXX")
cleanup() {
  status=$?
  rm -f "$stop_file"
  if [ "$status" != 0 ]; then
    echo "---- update.log"
    cat "$t/log/update.log" 2>/dev/null | tail -120 || true
    echo "---- update-start.log"
    tail -60 "$t/log/update-start.log" 2>/dev/null || true
  fi
}
trap cleanup EXIT
failed() {
  echo "FAILED: $*" >&2
  exit 1
}

# status and headers of one request through Caddy
ask() { # method path [curl args]
  local method=$1 path=$2
  shift 2
  if [ "$method" = HEAD ]; then
    curl -s -I -m 20 "$@" "$base$path" | tr -d '\r' | tr '[:upper:]' '[:lower:]'
  else
    curl -s -o /dev/null -D - -m 20 -X "$method" "$@" "$base$path" | tr -d '\r' | tr '[:upper:]' '[:lower:]'
  fi
}
status_of() { printf '%s\n' "$1" | sed -n '1s/^http\/[0-9.]* \([0-9]*\).*/\1/p'; }
is_stop() { [[ $1 == *"x-schreibstopp: an"* && $1 == *"retry-after: 60"* && $(status_of "$1") == 503 ]]; }

echo "== Part 1: the write stop at the real proxy"
cd "$ws"
caddy_started=$(docker inspect -f '{{.State.StartedAt}}' "$("${proxy_compose[@]}" ps -q caddy)")
for path in /api/v1/health /api/v2/properties /api/v2/authenticator/landlord/signup; do
  h=$(ask POST "$path")
  ! is_stop "$h" || failed "POST $path answers with the stop before the file exists"
done
mkdir -p "$UPDATE_SCHREIBSTOPP_DIR"
: >"$stop_file"
sleep 1
for m_p in "POST /api/v1/health" "POST /api/v1/transactions" "PATCH /api/v1/transactions/x" "DELETE /api/v1/transactions/x" \
  "POST /api/v2/properties" "PUT /api/v2/properties/x" "DELETE /api/v2/authenticator/landlord/signout" \
  "POST /api/v2/authenticator/landlord/signup"; do
  read -r m p <<<"$m_p"
  h=$(ask "$m" "$p")
  is_stop "$h" || failed "$m $p during the stop: $(status_of "$h"), not the stop's 503 with Retry-After and X-Schreibstopp"
  echo "ok      $m $p: 503 with Retry-After"
done
h=$(ask GET /api/v1/health)
[ "$(status_of "$h")" = 401 ] || failed "GET /api/v1/health during the stop: $(status_of "$h") instead of DE's 401"
h=$(ask GET /health)
[ "$(status_of "$h")" = 200 ] || failed "GET /health during the stop: $(status_of "$h") instead of the gateway's 200"
h=$(ask HEAD /cockpit/)
[ "$(status_of "$h")" = 200 ] || failed "HEAD /cockpit/ during the stop: $(status_of "$h")"
echo "ok      GET and HEAD are answered by DE, the gateway and the cockpit UI"
h=$(ask POST /api/v2/authenticator/landlord/signin -H 'content-type: application/json' --data '{"email":"update-gate@example.com","password":"wrong-password"}')
[ "$(status_of "$h")" = 401 ] || failed "sign-in during the stop: $(status_of "$h") instead of the authenticator's 401"
h=$(ask POST /api/v2/authenticator/landlord/refreshtoken)
if is_stop "$h" || [ "$(status_of "$h")" = 503 ]; then failed "session renewal during the stop: $(status_of "$h")"; fi
echo "ok      sign-in (401 for a wrong password) and session renewal ($(status_of "$h")) reach the authenticator"
rm -f "$stop_file"
sleep 1
h=$(ask POST /api/v1/health)
! is_stop "$h" || failed "POST /api/v1/health still answers with the stop after the file is gone"
[ "$(docker inspect -f '{{.State.StartedAt}}' "$("${proxy_compose[@]}" ps -q caddy)")" = "$caddy_started" ] ||
  failed "Caddy was restarted during part 1"
echo "ok      after the file is gone the stop is over; Caddy not restarted"

echo "== Part 2: update with a migration broken on purpose, and the way back"
# A throwaway origin with A = this commit's tree and B = A plus a broken migration (CI's checkout is shallow, so a new
# history from the tree, not a push).
mkdir -p "$t/origin" "$t/log" "$t/backups"
git -C "$ws" archive HEAD | tar -x -C "$t/origin"
(
  cd "$t/origin"
  git init -q -b main .
  git config user.email ci@example.invalid
  git config user.name ci
  git add -A && git commit -qm "A: this commit"
  mig=services/de-backend/src/infrastructure/postgres/migrations
  cat >"$mig/9999_update_gate_broken_on_purpose.ts" <<'TS'
// VC-X-135 gate (compose-update-gate.sh): a migration that fails on purpose, never on main.
export async function up(): Promise<void> {
  throw new Error('VC-X-135 update gate: this migration fails on purpose');
}
export async function down(): Promise<void> {}
TS
  sed -i "s#^import \* as m0001 from './0001_baseline.js';#&\nimport * as m9999 from './9999_update_gate_broken_on_purpose.js';#" "$mig/index.ts"
  sed -i "s#^};\$#  '9999_update_gate_broken_on_purpose': m9999,\n};#" "$mig/index.ts"
  grep -q "m9999," "$mig/index.ts" || failed "the broken migration is not registered"
  git add -A && git commit -qm "B: a migration broken on purpose"
)
git clone -q "$t/origin" "$t/checkout"
git -C "$t/checkout" reset -q --hard HEAD~1
a=$(git -C "$t/checkout" rev-parse HEAD)
cp "$ws/.env" "$t/checkout/.env"
echo "$a" >"$t/log/geprueft"

upd() { # mode
  (cd "$t/checkout" && env COMPOSE_CMD="docker compose -f docker-compose.yml -f docker-compose.proxy.yml" \
    COCKPIT_BASE_URL="$base" DE_BACKEND_URL=http://127.0.0.1:8090 MRE_GATEWAY_URL=http://127.0.0.1:8080 DE_DB_USER=de \
    UPDATE_LOG_DIR="$t/log" BACKUP_DIR="$t/backups" scripts/ops/update.sh "$1")
}

status=0
upd --ja >"$t/run.out" 2>&1 || status=$?
cat "$t/run.out"
[ "$status" != 0 ] || failed "update.sh --ja with a broken migration exited 0"
grep -q 'Start nach dem Update fehlgeschlagen' "$t/run.out" || failed "the start did not fail as expected"
[ -e "$stop_file" ] || failed "the write stop is not held after the failed start with --ja"
# The failed `up` stops at de-migrate; Caddy, which depends on de-backend, is normally not reached and keeps running.
# If it runs, it must answer with the stop; if the start took it down, nothing can write anyway.
if [ -n "$("${proxy_compose[@]}" ps -q --status running caddy)" ]; then
  is_stop "$(ask POST /api/v1/health)" || failed "the proxy does not answer with the stop after the failed start"
  echo "ok      the running proxy still answers every write with the stop"
else
  echo "note    Caddy is not running after the failed start; the stop file is held"
fi
first=$(sed -n 's/^Weg zurueck NUR ueber das Backup von vor dem Update: //p' "$t/run.out")
second=$(sed -n 's/^Der aktuelle Stand ist zusaetzlich gesichert in: //p' "$t/run.out")
[ -d "$first" ] && [[ $first == "$t/backups/daily/"* ]] || failed "the backup of before the update is not named: '$first'"
[ -d "$second" ] && [[ $second == "$t/backups/vor-rueckweg/daily/"* ]] || failed "the extra backup before the way back is not named: '$second'"
(cd "$first" && sha256sum -c SHA256SUMS) && (cd "$second" && sha256sum -c SHA256SUMS)
[ "$(cat "$t/log/geprueft")" = "$a" ] || failed "the checked commit changed after the failed update"
before=$(sed -n 's/^Daten vor dem Update: //p' "$t/run.out")
[ -n "$before" ] || failed "no count before the update"
echo "ok      failed start: stop held, both backups named and complete, checked commit still A, before: $before"

echo "-- the way back (betrieb.md §9.5 and §6 steps 4 to 8) from $first"
cd "$t/checkout"
git reset -q --hard "$a"
"${proxy_compose[@]}" stop de-backend de-migrate
"${proxy_compose[@]}" exec -T de-postgres psql -U de -d postgres -v ON_ERROR_STOP=1 -c 'DROP DATABASE de WITH (FORCE)' -c 'CREATE DATABASE de OWNER de'
COMPOSE_CMD="docker compose -f docker-compose.yml -f docker-compose.proxy.yml" scripts/ops/restore-de.sh "$first"/de-*.dump
"${proxy_compose[@]}" exec -T mongo mongorestore --archive --gzip --drop --nsInclude='mredb.*' <"$first"/mre-*.archive.gz
gunzip -c "$first"/mre-files-*.tar.gz | "${proxy_compose[@]}" exec -T pdfgenerator tar -C /usr/app/services/pdfgenerator -xf -
"${proxy_compose[@]}" up -d --build --wait --wait-timeout 300
upd --schreiben-freigeben
[ ! -e "$stop_file" ] || failed "--schreiben-freigeben left the stop"
upd --status >"$t/status.out" 2>&1 || {
  cat "$t/status.out"
  failed "update.sh --status after the way back"
}
cat "$t/status.out"
after=$(sed -n 's/^Daten: //p' "$t/status.out")
[ "$after" = "$before" ] || failed "count after the way back '$after', before the update '$before'"
[ "$(cat "$t/log/geprueft")" = "$a" ] || failed "the checked commit changed on the way back"
"${proxy_compose[@]}" exec -T de-postgres psql -U de -d de -tAc "SELECT count(*) FROM kysely_migration WHERE name LIKE '9999_%'" |
  grep -qx 0 || failed "the broken migration is recorded in the restored database"
echo "ok      way back: count as before ($after), stop lifted, checked commit A, the broken migration not applied"

# The stack again from this checkout (its bind mounts), as the following steps expect.
cd "$ws"
"${proxy_compose[@]}" up -d --wait --wait-timeout 300
echo "update gate: OK"
