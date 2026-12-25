#!/usr/bin/env bash
# The service role of api-design §58Z (VC-X-63), from outside, against the compose stack (rule 9). Gate cases 1 and 2;
# gate case 3 (restore, then de-migrate) runs in compose-backup-smoke.sh.
#   - de-migrate exited 0 and printed its three lines; de-backend runs as de_app, not as the owner;
#   - gate case 1: de-backend with the owner as its user does not start: exit 1, the refusal line and the remedy;
#   - gate case 2: de_app cannot delete from audit_record and cannot disable or drop one of its triggers;
#   - the privilege check of betrieb.md §7 answers f.
set -euo pipefail

owner=${DE_DB_USER:-de}
app=${DE_DB_APP_USER:-de_app}
db=${DE_DB_NAME:-de}
fail() {
  echo "db-role gate: $*" >&2
  docker compose logs --no-color --tail=50 de-migrate de-backend >&2 || true
  exit 1
}
as_owner() { docker compose exec -T de-postgres psql -U "$owner" -d "$db" -v ON_ERROR_STOP=1 -tA "$@"; }
as_app() { docker compose exec -T -e PGPASSWORD="${DE_DB_APP_PASSWORD:-de_app_dev_password}" de-postgres \
  psql -h 127.0.0.1 -U "$app" -d "$db" -v ON_ERROR_STOP=1 -tA "$@"; }
refused() { # <expected message> <statement>
  local out
  if out=$(as_app -c "$2" 2>&1); then fail "de_app was allowed: $2"; fi
  echo "$out" | grep -qF "$1" || fail "unexpected answer to \"$2\": $out"
  echo "refused for $app: $2 ($1)"
}

# de-migrate ran once and exited 0, with its three lines.
migrate_logs=$(docker compose logs --no-color de-migrate)
test "$(docker inspect -f '{{.State.ExitCode}}' "$(docker compose ps -aq de-migrate)")" = 0 || fail "de-migrate did not exit 0"
for line in 'database migrations applied: ' "service role $app: " 'grants applied: '; do
  echo "$migrate_logs" | grep -qF "$line" || fail "de-migrate did not print \"$line\""
done

# de-backend's connections are de_app's (the owner is not in its environment).
users=$(as_owner -c "SELECT string_agg(DISTINCT usename, ',') FROM pg_stat_activity WHERE datname = '$db' AND backend_type = 'client backend' AND pid <> pg_backend_pid()")
[ "$users" = "$app" ] || fail "connections to $db are of \"$users\", expected only $app"
docker compose exec -T de-backend printenv DATABASE_URL | grep -q "^postgres://$app:" || fail "de-backend's DATABASE_URL is not $app's"
if docker compose exec -T de-backend printenv DATABASE_OWNER_URL >/dev/null 2>&1; then fail "de-backend has the owner's URL"; fi

# Gate case 1: as the owner, de-backend refuses to start.
status=0
out=$(timeout 120 docker compose run --rm --no-deps -e "DATABASE_URL=postgres://$owner:${DE_DB_PASSWORD:-de_dev_password}@de-postgres:5432/$db" \
  de-backend 2>&1) || status=$?
[ "$status" = 1 ] || fail "de-backend as $owner: exit $status, expected 1: $out"
echo "$out" | grep -qF "database role $owner must not be a superuser or own the schema (api-design §58Z); start refused" ||
  fail "no refusal line: $out"
# Since VC-X-10 (api-design §93A rule 12) the start lines are JSON on stdout: the remedy is the whole "msg" of its own line.
echo "$out" | grep -qF '"msg":"DE_DB_APP_USER setzen, siehe betrieb.md §9.5"}' || fail "no remedy line: $out"
echo "de-backend as $owner: refused (exit 1) with the remedy"

# Gate case 2: the audit is out of the service's reach.
refused 'permission denied for table audit_record' 'DELETE FROM audit_record'
refused 'permission denied for table audit_record' 'TRUNCATE audit_record'
refused 'must be owner of table audit_record' 'ALTER TABLE audit_record DISABLE TRIGGER audit_record_delete_guard'
refused 'must be owner of relation audit_record' 'DROP TRIGGER audit_record_update_guard ON audit_record'
refused 'permission denied for table audit_record' "UPDATE audit_record SET action = action WHERE false"
refused 'permission denied to create temporary tables' 'CREATE TEMP TABLE t (x int)'

# The check of betrieb.md §7.
[ "$(as_owner -c "SELECT has_table_privilege('$app', 'audit_record', 'DELETE')")" = f ] || fail "has_table_privilege DELETE is not f"
echo "db-role gate: passed"
