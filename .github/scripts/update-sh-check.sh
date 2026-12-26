#!/usr/bin/env bash
# Reproduction of #617 against the real scripts/ops/update.sh, with stand-ins for docker and curl (no stack needed).
# VC-X-135, spec PR B1 (Anweisung des Projektinhabers, 2026-12-26, Grundsatz 1: "ein Test, der auf main rot ist").
# Both cases FAIL on main today; the code PR of VC-X-135 makes them pass and wires this script into CI (add-ci-check).
#
#   .github/scripts/update-sh-check.sh        # runs both cases; exit 1 if one fails
#
# Case 1 (false all-clear): the build fails in both attempts; after the repair the script is run again. Expected: the
#   second run builds and starts the new commit. On main it answers "Kein Update vorhanden" and exits 0.
# Case 2 (way back without the newest data): an update with a migration; a booking arrives between the count and the
#   restart (5 -> 6). Expected: no advice to restore before the current state is backed up as well. On main the backup
#   runs once, before the build, and the advice names only that backup.
set -euo pipefail

repo=$(cd "$(dirname "$0")/../.." && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
failures=0

# A stand-in "origin" with commits A and B (B with a migration if $1 = migration), and a checkout on A.
setup() {
  local case_dir=$1 with_migration=$2
  rm -rf "$case_dir" && mkdir -p "$case_dir/bin" "$case_dir/state"
  git init -q -b main "$case_dir/origin"
  (
    cd "$case_dir/origin"
    git config user.email ci@example.invalid && git config user.name ci
    mkdir -p scripts/ops && cp "$repo/scripts/ops/update.sh" scripts/ops/ && printf '.env\n' >.gitignore
    git add -A && git commit -qm A
    if [ "$with_migration" = migration ]; then
      mkdir -p services/de-backend/src/infrastructure/postgres/migrations
      : >services/de-backend/src/infrastructure/postgres/migrations/9999_example.ts
    else
      : >feature.txt
    fi
    git add -A && git commit -qm B
  )
  git clone -q "$case_dir/origin" "$case_dir/checkout"
  git -C "$case_dir/checkout" reset -q --hard HEAD~1
  printf 'COCKPIT_HOSTNAME=cockpit.example.invalid\n' >"$case_dir/checkout/.env"
  # docker: "info" works; "compose up" fails while state/up-fails exists; "exec" counts (bookings from state/bookings).
  cat >"$case_dir/bin/docker" <<STUB
#!/usr/bin/env bash
state=$case_dir/state
case "\$*" in
  info*) exit 0 ;;
  *" up "*) echo up >>"\$state/calls"; [ -e "\$state/up-fails" ] && exit 1; exit 0 ;;
  *mongosh*) echo "1 1" ;;
  *psql*) n=\$(cat "\$state/bookings"); echo "\$n"; [ -e "\$state/bookings-next" ] && cp "\$state/bookings-next" "\$state/bookings"; true ;;
  *" ps "*) echo "de-backend running healthy 0" ;;
  *) exit 0 ;;
esac
STUB
  # curl answers what zustand_pruefen expects, by URL.
  cat >"$case_dir/bin/curl" <<'STUB'
#!/usr/bin/env bash
for a in "$@"; do last=$a; done
case $last in
  */api/v1/health) printf 401 ;; */api/v2/authenticator/landlord/signup | */tenantapi/tenants) printf 404 ;; *) printf 200 ;;
esac
STUB
  chmod +x "$case_dir/bin/docker" "$case_dir/bin/curl"
  printf 5 >"$case_dir/state/bookings"
}

run() { # case_dir, then the environment for the run
  local case_dir=$1
  shift
  (cd "$case_dir/checkout" && env PATH="$case_dir/bin:$PATH" HOME="$case_dir" UPDATE_LOG_DIR="$case_dir/log" \
    BACKUP_DIR="$case_dir/backups" UPDATE_BACKUP_CMD="echo backup >>$case_dir/state/calls" "$@" \
    bash scripts/ops/update.sh --ja) >"$case_dir/out" 2>&1
}

# Case 1
c=$work/case1
setup "$c" plain
touch "$c/state/up-fails"
run "$c" || true
rm "$c/state/up-fails"
: >"$c/state/calls"
status=0
run "$c" || status=$?
if grep -q '^up$' "$c/state/calls"; then
  echo "ok      case 1: the run after a failed build builds and starts again"
else
  echo "FAILED  case 1: the run after a failed build exits $status without building: $(grep -m1 'Kein Update' "$c/out" || tail -1 "$c/out")"
  failures=1
fi

# Case 2
c=$work/case2
setup "$c" migration
printf 6 >"$c/state/bookings-next"
run "$c" || true
backups=$(grep -c '^backup$' "$c/state/calls" || true)
if grep -q 'Weg zurueck NUR ueber das Backup' "$c/out" && [ "$backups" -lt 2 ]; then
  echo "FAILED  case 2: a booking arrived during the update; the advice is to restore the backup of before it (backups: $backups)"
  failures=1
else
  echo "ok      case 2: no restore advised without a backup of the current state"
fi

exit "$failures"
