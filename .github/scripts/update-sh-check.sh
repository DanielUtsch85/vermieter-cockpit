#!/usr/bin/env bash
# Cases of scripts/ops/update.sh (VC-X-135, docs/development/betrieb.md §9.6.3) against the real script, with stand-ins
# for docker and curl in a throwaway repository (no stack needed). Started in the spec PR B1 as the reproduction of #617
# (cases 1 and 2, red on main then; Anweisung des Projektinhabers, 2026-12-26, Grundsatz 1); the code PR added the cases
# of "Tests, die die Umsetzung braucht" 2 and 4 and runs it in CI (job build-test), blocking.
#
#   .github/scripts/update-sh-check.sh        # runs every case; exit 1 if one fails
#
# The stand-in docker answers `info`, `ps` (the running services, with caddy unless state/no-proxy exists), `build`
# (fails while state/build-fails exists), `config --images` (none, so nothing to pull), `up` (fails while state/up-fails
# exists) and the two counts; it logs each build and up in state/calls. The stand-in curl answers what the checks
# expect, and a POST to /api/v1/health with 503 and X-Schreibstopp while the stop file exists (unless state/stop-ignored:
# a proxy without the stop). The backup command logs "backup <BACKUP_DIR>" in state/calls and creates a run directory
# there as backup.sh does (fails while state/backup-fails exists).
set -euo pipefail

repo=$(cd "$(dirname "$0")/../.." && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
failures=0

ok() { echo "ok      $*"; }
bad() {
  echo "FAILED  $*"
  failures=1
}

# A stand-in "origin" with commits A and B (B with a migration if $2 = migration), and a checkout on A.
setup() {
  local c=$1 with_migration=$2
  rm -rf "$c" && mkdir -p "$c/bin" "$c/state" "$c/log"
  git init -q -b main "$c/origin"
  (
    cd "$c/origin"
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
  git clone -q "$c/origin" "$c/checkout"
  git -C "$c/checkout" reset -q --hard HEAD~1
  printf 'COCKPIT_HOSTNAME=cockpit.example.invalid\n' >"$c/checkout/.env"
  cat >"$c/bin/docker" <<STUB
#!/usr/bin/env bash
state=$c/state
case "\$*" in
  info*) exit 0 ;;
  *" ps "*--services*) echo de-backend; [ -e "\$state/no-proxy" ] || echo caddy; echo gateway ;;
  *" ps "*) echo "de-backend running healthy 0" ;;
  *" build"*) echo build >>"\$state/calls"; [ -e "\$state/build-fails" ] && exit 1; exit 0 ;;
  *" up "*) echo up >>"\$state/calls"; [ -e "\$state/up-kill" ] && { kill -TERM "\$PPID"; sleep 1; }; [ -e "\$state/up-fails" ] && exit 1; exit 0 ;;
  *mongosh*) echo "1 1" ;;
  *psql*) n=\$(cat "\$state/bookings"); echo "\$n"; [ -e "\$state/bookings-next" ] && cp "\$state/bookings-next" "\$state/bookings"; true ;;
  *) exit 0 ;;
esac
STUB
  cat >"$c/bin/curl" <<STUB
#!/usr/bin/env bash
state=$c/state
method=GET headers=no
for a in "\$@"; do
  case \$prev in -X) method=\$a ;; -D) headers=yes ;; esac
  prev=\$a last=\$a
done
if [ "\$method" = POST ] && [[ \$last == */api/v1/health ]] && [ -e "$c/stop/aktiv" ] && [ ! -e "\$state/stop-ignored" ]; then
  [ "\$headers" = yes ] && printf 'HTTP/2 503\r\nretry-after: 60\r\nx-schreibstopp: an\r\n\r\n' || printf 503
  exit 0
fi
case \$last in
  */api/v1/health) code=401 ;; */api/v2/authenticator/landlord/signup | */tenantapi/tenants) code=404 ;; *) code=200 ;;
esac
[ -e "\$state/checks-fail" ] && [[ \$last == */cockpit/ ]] && code=500
[ "\$headers" = yes ] && printf 'HTTP/2 %s\r\n\r\n' "\$code" || printf %s "\$code"
STUB
  chmod +x "$c/bin/docker" "$c/bin/curl"
  printf 5 >"$c/state/bookings"
  : >"$c/state/calls"
}

# The backup command of the runs: logs its BACKUP_DIR and leaves a run directory as backup.sh does: daily/<date>, a
# second run on the same day daily/<date>-<stamp>, and the line "backup: fertig: <directory> (<n> s)" on stderr (left
# out while state/backup-quiet exists, as a wrapper that does not pass the output on). While state/backup-extra exists it
# also creates daily/<date>-zusatz, a second new directory beside the one of the run.
backup_cmd() {
  local c=$1
  printf '%s' "[ ! -e $c/state/backup-fails ] || exit 1; echo \"backup \$BACKUP_DIR\" >>$c/state/calls; \
t=\"\$BACKUP_DIR/daily/\$(date -u +%Y-%m-%d)\"; [ ! -e \"\$t\" ] || t=\"\$t-\$(date -u +%Y%m%dT%H%M%SZ)\"; mkdir -p \"\$t\"; \
[ ! -e $c/state/backup-extra ] || mkdir -p \"\$BACKUP_DIR/daily/\$(date -u +%Y-%m-%d)-zusatz\"; \
[ -e $c/state/backup-quiet ] || echo \"\$(date -u +%Y-%m-%dT%H:%M:%SZ) backup: fertig: \$t (0 s)\" >&2"
}

run() { # case_dir, mode, then extra environment
  local c=$1 mode=$2
  shift 2
  (cd "$c/checkout" && env PATH="$c/bin:$PATH" HOME="$c" UPDATE_LOG_DIR="$c/log" UPDATE_SCHREIBSTOPP_DIR="$c/stop" \
    BACKUP_DIR="$c/backups" UPDATE_BACKUP_CMD="$(backup_cmd "$c")" "$@" bash scripts/ops/update.sh "$mode") >"$c/out" 2>&1
}
calls() { grep -c "^$2" "$1/state/calls" || true; }
head_of() { git -C "$1/checkout" rev-parse "$2"; }
checked() { cat "$1/log/geprueft" 2>/dev/null || echo none; }
mark_checked() { head_of "$1" "${2:-HEAD}" >"$1/log/geprueft"; }

# Case 1 (#617, false all-clear): build and start of B fail; after the repair the next run must build and start B.
c=$work/case1
setup "$c" plain
mark_checked "$c"
touch "$c/state/build-fails"
run "$c" --ja || true
rm "$c/state/build-fails"
: >"$c/state/calls"
status=0
run "$c" --ja || status=$?
if [ "$(calls "$c" up)" -ge 1 ] && [ "$(checked "$c")" = "$(head_of "$c" HEAD)" ] && [ "$status" = 0 ]; then
  ok "case 1: the run after a failed build builds, starts and checks the checkout (rule 2), then saves it as checked"
else
  bad "case 1: the run after a failed build exits $status, up $(calls "$c" up)x: $(grep -m1 'Kein Update' "$c/out" || tail -1 "$c/out")"
fi

# Case 2 (#617, way back without the newest data): an update with a migration whose check fails (the count changes).
c=$work/case2
setup "$c" migration
mark_checked "$c"
printf 6 >"$c/state/bookings-next"
run "$c" --ja || true
if grep -q 'Weg zurueck NUR ueber das Backup' "$c/out" && [ "$(calls "$c" "backup $c/backups/vor-rueckweg")" -lt 1 ]; then
  bad "case 2: a restore is advised without a backup of the current state"
elif grep -q 'vor-rueckweg' "$c/out" && grep -q 'Weg zurueck NUR ueber das Backup' "$c/out"; then
  ok "case 2: before a restore is advised, the current state is backed up again and both backups are named (rule 4)"
else
  bad "case 2: no way back named after a failed check: $(tail -3 "$c/out" | tr '\n' ' ')"
fi

# Build fails: checked commit unchanged, nothing stopped, no backup, no start.
c=$work/build-fails
setup "$c" plain
mark_checked "$c"
before=$(checked "$c")
touch "$c/state/build-fails"
status=0
run "$c" --ja || status=$?
if [ "$status" != 0 ] && [ "$(checked "$c")" = "$before" ] && [ ! -e "$c/stop/aktiv" ] && [ "$(calls "$c" backup)" = 0 ] && [ "$(calls "$c" up)" = 0 ] && [ "$(calls "$c" build)" = 2 ]; then
  ok "build fails twice: exit $status, checked commit unchanged, no stop, no backup, no start"
else
  bad "build fails: exit $status, checked $(checked "$c"), stop $([ -e "$c/stop/aktiv" ] && echo on || echo off), backups $(calls "$c" backup), up $(calls "$c" up)"
fi

# Backup fails: the write stop is lifted, nothing started, checked commit unchanged.
c=$work/backup-fails
setup "$c" plain
mark_checked "$c"
before=$(checked "$c")
touch "$c/state/backup-fails"
status=0
run "$c" --ja || status=$?
if [ "$status" != 0 ] && [ ! -e "$c/stop/aktiv" ] && grep -q 'Schreibstopp aufgehoben' "$c/out" && [ "$(calls "$c" up)" = 0 ] && [ "$(checked "$c")" = "$before" ]; then
  ok "backup fails: write stop lifted, nothing started, checked commit unchanged"
else
  bad "backup fails: exit $status, stop $([ -e "$c/stop/aktiv" ] && echo on || echo off), up $(calls "$c" up)"
fi

# Start fails with a migration and --ja: two backups, both named; the stop stays, exit != 0, --schreiben-freigeben named;
# then that command lifts the stop and changes nothing else.
c=$work/start-fails
setup "$c" migration
mark_checked "$c"
before=$(checked "$c")
touch "$c/state/up-fails"
status=0
run "$c" --ja || status=$?
if [ "$status" != 0 ] && [ -e "$c/stop/aktiv" ] && grep -q -- '--schreiben-freigeben' "$c/out" &&
  [ "$(calls "$c" "backup $c/backups\$")" = 1 ] && [ "$(calls "$c" "backup $c/backups/vor-rueckweg")" = 1 ] &&
  grep -q "von vor dem Update: $c/backups/daily/" "$c/out" && grep -q "zusaetzlich gesichert in: $c/backups/vor-rueckweg/daily/" "$c/out" &&
  [ "$(checked "$c")" = "$before" ]; then
  ok "start fails with a migration and --ja: two backups named, stop held, exit $status, --schreiben-freigeben named"
else
  bad "start fails with --ja: exit $status, stop $([ -e "$c/stop/aktiv" ] && echo on || echo off), backups: $(grep -c backup "$c/state/calls" || true)"
fi
# #706: the state line names the checked commit in its short form only, as the other lines do.
if grep -qxF "Zustand: Der Checkout steht auf $(git -C "$c/checkout" rev-parse --short HEAD); zuletzt geprueft: $(git -C "$c/checkout" rev-parse --short "$before")." "$c/out"; then
  ok "state line after the failed start: the checked commit in its short form only"
else
  bad "state line after the failed start: $(grep -m1 'zuletzt geprueft:' "$c/out" || echo missing)"
fi
run "$c" --schreiben-freigeben || true
if [ ! -e "$c/stop/aktiv" ] && [ "$(checked "$c")" = "$before" ] && [ "$(git -C "$c/checkout" status --porcelain)" = "" ]; then
  ok "--schreiben-freigeben lifts the stop and changes nothing else"
else
  bad "--schreiben-freigeben: stop $([ -e "$c/stop/aktiv" ] && echo on || echo off), checked $(checked "$c")"
fi

# Interrupted after the stop (here: TERM to update.sh during the backup): the trap lifts the stop.
c=$work/interrupted
setup "$c" plain
mark_checked "$c"
status=0
# shellcheck disable=SC2016 # $PPID is meant for the backup command's own shell: the PID of update.sh.
(cd "$c/checkout" && env PATH="$c/bin:$PATH" HOME="$c" UPDATE_LOG_DIR="$c/log" UPDATE_SCHREIBSTOPP_DIR="$c/stop" \
  BACKUP_DIR="$c/backups" UPDATE_BACKUP_CMD='kill -TERM $PPID; sleep 1' bash scripts/ops/update.sh --ja) >"$c/out" 2>&1 || status=$?
if [ "$status" != 0 ] && [ ! -e "$c/stop/aktiv" ] && grep -q 'Schreibstopp aufgehoben. Es laufen: die Container von vor diesem Lauf' "$c/out" && [ ! -e "$c/log/update.lock" ]; then
  ok "interrupted after the stop: the trap lifts the stop, names what runs and removes the lock (exit $status)"
else
  bad "interrupted: exit $status, stop $([ -e "$c/stop/aktiv" ] && echo on || echo off): $(tail -2 "$c/out" | tr '\n' ' ')"
fi

# Interrupted during the start (here: TERM to update.sh during `up`, as a lost SSH connection): de-migrate may have run,
# so the stop is held as after a failed start (review K1 of #643); the checked commit stays, the lock is removed.
c=$work/interrupted-start
setup "$c" plain
mark_checked "$c"
touch "$c/state/up-kill"
status=0
run "$c" --ja || status=$?
if [ "$status" != 0 ] && [ -e "$c/stop/aktiv" ] && grep -q 'Abgebrochen waehrend Start oder Pruefung' "$c/out" &&
  grep -q -- '--schreiben-freigeben' "$c/out" && [ "$(checked "$c")" = "$(head_of "$c" HEAD~1)" ] && [ ! -e "$c/log/update.lock" ]; then
  ok "interrupted during the start: the stop is held, the way on and back and --schreiben-freigeben are named (exit $status)"
else
  bad "interrupted during the start: exit $status, stop $([ -e "$c/stop/aktiv" ] && echo on || echo off): $(tail -3 "$c/out" | tr '\n' ' ')"
fi

# A second run while one runs (lock with a live PID): abort, lock kept, nothing built.
c=$work/locked
setup "$c" plain
mark_checked "$c"
sleep 60 &
live=$!
mkdir "$c/log/update.lock" && echo "$live" >"$c/log/update.lock/pid"
status=0
run "$c" --ja || status=$?
if [ "$status" != 0 ] && grep -q 'Ein anderer Update-Lauf laeuft' "$c/out" && [ -d "$c/log/update.lock" ] && [ "$(calls "$c" build)" = 0 ]; then
  ok "lock with a live PID: the second run aborts and leaves the lock"
else
  bad "lock with a live PID: exit $status, lock $([ -d "$c/log/update.lock" ] && echo kept || echo removed), builds $(calls "$c" build)"
fi
kill "$live" 2>/dev/null || true

# An orphaned lock (dead PID) with the stop still on: removed, the stop named, the run goes on.
c=$work/orphan
setup "$c" plain
mark_checked "$c"
sh -c 'exit 0' &
dead=$!
wait "$dead"
mkdir -p "$c/log/update.lock" "$c/stop" && echo "$dead" >"$c/log/update.lock/pid" && : >"$c/stop/aktiv"
status=0
run "$c" --ja || status=$?
if [ "$status" = 0 ] && grep -q 'Verwaister Lock eines abgebrochenen Laufs entfernt' "$c/out" && grep -q 'Schreibstopp des abgebrochenen Laufs steht noch' "$c/out" && [ "$(calls "$c" up)" = 1 ] && [ ! -e "$c/stop/aktiv" ]; then
  ok "orphaned lock: removed, the leftover stop named, the run goes on and ends without a stop"
else
  bad "orphaned lock: exit $status: $(grep -m1 -E 'Lock|FEHLER' "$c/out" || tail -1 "$c/out")"
fi

# No file of the checked commit, checkout already on origin/main (B) but the containers may be older: not "Kein Update
# vorhanden", but build, start and check of B (rule 1); the file only after the checks passed.
c=$work/no-file
setup "$c" plain
git -C "$c/checkout" merge -q --ff-only origin/main
touch "$c/state/checks-fail"
status=0
run "$c" --ja || status=$?
if ! grep -q 'Kein Update vorhanden' "$c/out" && [ "$(calls "$c" up)" = 1 ] && [ "$(checked "$c")" = none ] && [ "$status" != 0 ]; then
  ok "no file, checks fail: built and started, file not written (exit $status)"
else
  bad "no file, checks fail: exit $status, up $(calls "$c" up), file $(checked "$c")"
fi
rm "$c/state/checks-fail"
run "$c" --schreiben-freigeben >/dev/null || true
: >"$c/state/calls"
status=0
run "$c" --ja || status=$?
if [ "$status" = 0 ] && [ "$(calls "$c" up)" = 1 ] && [ "$(checked "$c")" = "$(head_of "$c" HEAD)" ]; then
  ok "no file, checks pass: built, started and checked, then the file names the checkout"
else
  bad "no file, checks pass: exit $status, up $(calls "$c" up), file $(checked "$c")"
fi
: >"$c/state/calls"
run "$c" --ja || true
if grep -q 'Kein Update vorhanden' "$c/out" && [ "$(calls "$c" build)" = 0 ]; then
  ok "checked commit = checkout = origin/main: no update, nothing built"
else
  bad "after a checked run: builds $(calls "$c" build): $(tail -1 "$c/out")"
fi

# --pruefen and --status read the file and never write it.
c=$work/read-only
setup "$c" plain
run "$c" --pruefen || true
run "$c" --status || true
if [ "$(checked "$c")" = none ] && [ "$(calls "$c" build)" = 0 ] && [ ! -e "$c/log/update.lock" ]; then
  ok "--pruefen and --status write neither the file nor a lock and build nothing"
else
  bad "--pruefen/--status: file $(checked "$c"), builds $(calls "$c" build)"
fi

# Rule 6: no proxy in the stack: abort before the build with the message, nothing changed.
c=$work/no-proxy
setup "$c" plain
mark_checked "$c"
before=$(checked "$c")
touch "$c/state/no-proxy"
status=0
run "$c" --ja || status=$?
if [ "$status" != 0 ] && grep -q 'Kein Proxy im Stack: ohne Schreibstopp kein Update.' "$c/out" && [ "$(calls "$c" build)" = 0 ] &&
[ "$(checked "$c")" = "$before" ] && [ "$(head_of "$c" HEAD)" = "$before" ] && [ ! -e "$c/stop/aktiv" ]; then
  ok "no proxy: abort before the build with the message; no build, no merge, no stop, checked commit unchanged"
else
  bad "no proxy: exit $status, builds $(calls "$c" build): $(grep -m1 FEHLER "$c/out" || tail -1 "$c/out")"
fi

# A proxy that does not know the stop (first update onto a commit with the stop): abort after the build, stop lifted,
# nothing backed up or started, the one-time step named.
c=$work/stop-ignored
setup "$c" plain
mark_checked "$c"
touch "$c/state/stop-ignored"
status=0
run "$c" --ja || status=$?
if [ "$status" != 0 ] && grep -q 'Der Schreibstopp wirkt am laufenden Proxy nicht' "$c/out" && grep -q 'up -d --wait caddy' "$c/out" &&
  [ ! -e "$c/stop/aktiv" ] && [ "$(calls "$c" backup)" = 0 ] && [ "$(calls "$c" up)" = 0 ]; then
  ok "proxy without the stop: abort before the count, stop lifted, nothing backed up or started, one-time step named"
else
  bad "proxy without the stop: exit $status: $(grep -m1 FEHLER "$c/out" || tail -1 "$c/out")"
fi

# #706: a second backup run on the same day writes daily/<date>-<stamp>, the first keeps daily/<date>; step 5 names the
# directory of this run. Main way: from the run's output line; the run also leaves a second new directory
# (daily/<date>-zusatz), so only the output line finds the right one. Fallback without the line: the one directory the
# run added; with two new directories none is named. Under LC_ALL=C the bare date sorts after its suffixed sibling, so a
# directory guessed from the date or the sort order is the wrong one.
for mode in output fallback fallback-two; do
  c=$work/two-runs-$mode
  setup "$c" plain
  mark_checked "$c"
  case $mode in
    output) touch "$c/state/backup-extra" ;;
    fallback) touch "$c/state/backup-quiet" ;;
    fallback-two) touch "$c/state/backup-quiet" "$c/state/backup-extra" ;;
  esac
  today=$(date -u +%Y-%m-%d)
  mkdir -p "$c/backups/daily/$today"
  status=0
  run "$c" --ja LC_ALL=C || status=$?
  this_run=$(find "$c/backups/daily" -mindepth 1 -maxdepth 1 -type d -name "$today-*" ! -name "$today-zusatz" -print)
  if [ "$mode" = fallback-two ]; then
    expected="ok      gesichert"
  else
    expected="ok      gesichert: $this_run"
  fi
  if [ "$status" = 0 ] && [ -n "$this_run" ] && grep -qxF "$expected" "$c/out"; then
    case $mode in
      output) ok "two backup runs on one day, a second new directory beside: step 5 names ${this_run##*/} from the run output" ;;
      fallback) ok "two backup runs on one day without the output line: step 5 names the one new directory ${this_run##*/}" ;;
      fallback-two) ok "two backup runs on one day without the output line and two new directories: step 5 names none" ;;
    esac
  else
    bad "two backup runs on one day ($mode): exit $status, this run '${this_run##*/}': $(grep -m1 'gesichert' "$c/out" || tail -1 "$c/out")"
  fi
done

# The order of rule 3: build, stop, count, backup, start; the stop on during backup and start, off at the end.
c=$work/order
setup "$c" plain
mark_checked "$c"
run "$c" --ja UPDATE_BACKUP_CMD="[ -e $c/stop/aktiv ] && echo backup-under-stop >>$c/state/calls" || true
order=$(tr '\n' ' ' <"$c/state/calls")
if [ "$order" = "build backup-under-stop up " ] && [ ! -e "$c/stop/aktiv" ] && grep -q 'UPDATE ERFOLGREICH' "$c/out"; then
  ok "order: build, then the backup under the stop, then up; the stop lifted at the end"
else
  bad "order: '$order', stop $([ -e "$c/stop/aktiv" ] && echo on || echo off)"
fi

exit "$failures"
