#!/usr/bin/env bash
# Update des Vermieter Cockpits auf den neuesten Stand des Hauptzweigs (main); docs/development/betrieb.md §9.6.2.
# Uebernommen vom Betriebsskript des Mac mini (Stand 2026-12-17, Update auf b7e3323), Pfade und Rechnername als
# Einstellungen.
#
#   scripts/ops/update.sh            # fragt vor dem Update nach
#   scripts/ops/update.sh --pruefen  # zeigt nur, was kaeme; aendert nichts
#   scripts/ops/update.sh --ja       # ohne Rueckfrage
#   scripts/ops/update.sh --status   # prueft nur den laufenden Zustand; aendert nichts (auch ausserhalb von main)
#
# Ablauf: pruefen -> neuen Stand anzeigen -> Backup -> neuen Stand uebernehmen -> neu bauen und starten -> pruefen.
# Haelt beim ersten Fehler an. Ein Zurueck auf den alten Stand geht nach einem Update mit
# Datenbank-Migrationen nur ueber das Backup (betrieb.md, Abschnitt 6).
#
# Configuration (environment variables, all optional):
#   COMPOSE_DIR        checkout with docker-compose.yml and .env      (default: the repository root of this script)
#   COMPOSE_CMD        compose command with both files of §9.6
#                      (default: "docker compose -f docker-compose.yml -f docker-compose.proxy.yml")
#   COCKPIT_BASE_URL   address the checks call                        (default: https://<COCKPIT_HOSTNAME from .env>)
#   DE_BACKEND_URL     DE backend on the host's loopback port          (default: http://127.0.0.1:8090)
#   UPDATE_LOG_DIR     directory of update.log and update-start.log   (default: $HOME/cockpit-betrieb)
#   UPDATE_BACKUP_CMD  backup before the update, run with sh -c       (default: scripts/ops/backup.sh of the checkout)
#   BACKUP_DIR         as for backup.sh; named when the start fails   (default: /var/backups/vermieter-cockpit)
#   DE_DB_USER         DE database owner, for the data count          (default: from .env, else "de")
#   DE_DB_NAME         DE database name                               (default: from .env, else "de")
set -euo pipefail
# macOS mit Homebrew: GNU coreutils (sha256sum fuer backup.sh) vor den Systemwerkzeugen; anderswo wirkungslos.
export PATH=/opt/homebrew/opt/coreutils/libexec/gnubin:/opt/homebrew/bin:$PATH:/usr/bin:/bin:/usr/sbin:/sbin

MODE=${1:-fragen}
case $MODE in fragen | --pruefen | --ja | --status) ;; *) echo "Unbekannte Option: $MODE (--pruefen, --ja, --status)" >&2; exit 2 ;; esac

script_dir=$(cd "$(dirname "$0")" && pwd)
COMPOSE_DIR=${COMPOSE_DIR:-$(cd "$script_dir/../.." && pwd)}
COMPOSE_CMD=${COMPOSE_CMD:-docker compose -f docker-compose.yml -f docker-compose.proxy.yml}
DE_BACKEND_URL=${DE_BACKEND_URL:-http://127.0.0.1:8090}
UPDATE_LOG_DIR=${UPDATE_LOG_DIR:-$HOME/cockpit-betrieb}
UPDATE_BACKUP_CMD=${UPDATE_BACKUP_CMD:-scripts/ops/backup.sh}
BACKUP_DIR=${BACKUP_DIR:-/var/backups/vermieter-cockpit}

# Reads one variable from the .env without sourcing it (the file holds secrets and need not be valid shell).
env_value() {
  local file="$COMPOSE_DIR/.env"
  [ -f "$file" ] || return 0
  sed -n "s/^[[:space:]]*$1[[:space:]]*=[[:space:]]*//p" "$file" | tail -n 1 | sed -e 's/^"\(.*\)"$/\1/' -e "s/^'\(.*\)'$/\1/"
}
DE_DB_USER=${DE_DB_USER:-$(env_value DE_DB_USER)}
DE_DB_USER=${DE_DB_USER:-de}
DE_DB_NAME=${DE_DB_NAME:-$(env_value DE_DB_NAME)}
DE_DB_NAME=${DE_DB_NAME:-de}
if [ -z "${COCKPIT_BASE_URL:-}" ]; then
  host=$(env_value COCKPIT_HOSTNAME)
  [ -n "$host" ] || { echo "FEHLER: COCKPIT_BASE_URL nicht gesetzt und COCKPIT_HOSTNAME fehlt in $COMPOSE_DIR/.env" >&2; exit 1; }
  COCKPIT_BASE_URL=https://$host
fi
BASE=$COCKPIT_BASE_URL

mkdir -p "$UPDATE_LOG_DIR"
LOG=$UPDATE_LOG_DIR/update.log
START_LOG=$UPDATE_LOG_DIR/update-start.log

# shellcheck disable=SC2086 # COMPOSE_CMD is a command with arguments on purpose.
compose() { $COMPOSE_CMD "$@"; }

exec > >(tee -a "$LOG") 2>&1
say() { printf '\n== %s\n' "$*"; }
fail() { printf '\nFEHLER: %s\n' "$*"; exit 1; }

# Zaehlt, was nach einem Update unveraendert da sein muss: "konten bestaende buchungen".
zaehle() {
  local mre de
  mre=$(compose exec -T mongo mongosh --quiet mredb --eval 'print(db.accounts.countDocuments() + " " + db.realms.countDocuments())' 2>/dev/null | tail -1)
  de=$(compose exec -T de-postgres psql -U "$DE_DB_USER" -d "$DE_DB_NAME" -tA -c 'select count(*) from ledger_transaction' 2>/dev/null | tail -1)
  echo "${mre:-? ?} ${de:-?}"
}
# Nach einem Fehler in Schritt 5 oder 6: Zustand und Weg zurueck (betrieb.md §9.6.2).
weg_zurueck() {
  echo
  echo "Zustand: Der Checkout steht schon auf dem neuen Stand $(git rev-parse --short HEAD) (vorher $(git rev-parse --short "$ALT"))."
  if [ "$MIGRATIONEN" = ja ]; then
    echo "Das Update enthaelt Datenbank-Migrationen; de-migrate kann sie schon angewendet haben."
    echo "Weg zurueck NUR ueber das Backup von vor dem Update: $(ls -td "$BACKUP_DIR"/daily/*/ 2>/dev/null | head -1)"
    echo "Ablauf: betrieb.md Abschnitt 9.5, \"Weg zurueck\" (Abschnitt 6, Schritte 4 bis 8). Nicht einfach den alten Commit"
    echo "auschecken: der kennt die neuen Migrationen nicht, sein Migrator bricht ab."
  else
    echo "Das Update enthaelt keine Datenbank-Migrationen. Weg zurueck, auf dem Zweig main bleibend:"
    echo "  cd $COMPOSE_DIR && git reset --hard $ALT && $COMPOSE_CMD up -d --build --wait"
    echo "Ein spaeterer Lauf von update.sh bietet den neuen Stand dann wieder an."
  fi
}
dauer() { printf '%d min %02d s' $(($1 / 60)) $(($1 % 60)); }

fehler=0
pruefe() { # Name, erwarteter Status, curl-Argumente
  local name=$1 soll=$2 ist
  shift 2
  ist=$(curl -s -o /dev/null -m 20 -w '%{http_code}' "$@" || true)
  if [ "$ist" = "$soll" ]; then echo "ok      $name ($ist)"; else echo "FALSCH  $name: $ist statt $soll"; fehler=1; fi
}
zustand_pruefen() {
  pruefe "MRE-Gateway /health" 200 "$BASE/health"
  pruefe "DE-Backend ohne Anmeldung" 401 "$BASE/api/v1/health"
  pruefe "Cockpit /cockpit/" 200 "$BASE/cockpit/"
  pruefe "Vermieteroberflaeche /landlord/signin" 200 "$BASE/landlord/signin"
  pruefe "Registrierung geschlossen" 404 -X POST "$BASE/api/v2/authenticator/landlord/signup"
  pruefe "Mieter-Endpunkt gesperrt" 404 "$BASE/tenantapi/tenants"
  pruefe "DE-Backend bereit" 200 "$DE_BACKEND_URL/health/ready"
  local nicht_ok
  # de-migrate (seit VC-X-63) ist ein einmaliger Schritt: richtig ist "exited" mit Exit-Code 0.
  nicht_ok=$(compose ps -a --format '{{.Service}} {{.State}} {{.Health}} {{.ExitCode}}' | grep -vE ' running( healthy)? 0$| running  0$|^de-migrate exited  0$' || true)
  if [ -n "$nicht_ok" ]; then echo "Dienste nicht in Ordnung:"; echo "$nicht_ok"; fehler=1; else echo "ok      alle Dienste laufen"; fi
}

echo "---- Update-Lauf $(date '+%Y-%m-%d %H:%M:%S') ($MODE) ----"
cd "$COMPOSE_DIR" || fail "Ordner $COMPOSE_DIR fehlt"

say "1. Voraussetzungen"
docker info >/dev/null 2>&1 || fail "Docker laeuft nicht (Mac mini mit Colima: brew services start colima; betrieb.md §9.9)"
# Zweig und saubere Arbeitskopie gehoeren zum Update, nicht zum Lesen des Zustands (Entscheidung des Projektinhabers,
# 2026-12-17): --status prueft sie nicht, damit es auch in der CI laeuft (compose-smoke, VC-X-107).
if [ "$MODE" != "--status" ]; then
  [ "$(git rev-parse --abbrev-ref HEAD)" = "main" ] || fail "Der Ordner steht nicht auf dem Zweig main"
  [ -z "$(git status --porcelain)" ] || { git status --short; fail "Im Ordner gibt es lokale Aenderungen (oben); erst klaeren"; }
fi
[ -f .env ] || fail ".env fehlt"
echo "ok"

if [ "$MODE" = "--status" ]; then
  say "Zustand"
  echo "Installiert: $(git log -1 --format='%h %cs %s')"
  zustand_pruefen
  read -r konten bestaende buchungen <<<"$(zaehle)"
  echo "Daten: $konten Konten, $bestaende Bestaende, $buchungen Buchungen"
  # Eine Zaehlung, die nicht gelesen werden kann ("?"), heisst: die Datenbank antwortet nicht. Dann ist der Zustand
  # nicht in Ordnung (Entscheidung des Projektinhabers, 2026-12-18; vor dem Update bricht dieselbe Lage ab).
  if ! [[ $konten =~ ^[0-9]+$ && $bestaende =~ ^[0-9]+$ ]]; then
    echo "FALSCH  Zaehlung Konten und Bestaende (Mongo) nicht lesbar"
    fehler=1
  fi
  if ! [[ $buchungen =~ ^[0-9]+$ ]]; then
    echo "FALSCH  Zaehlung Buchungen (Postgres, als $DE_DB_USER) nicht lesbar"
    fehler=1
  fi
  [ "$fehler" = 0 ] && echo "ZUSTAND IN ORDNUNG" && exit 0
  fail "Mindestens eine Pruefung ist fehlgeschlagen (oben)."
fi

say "2. Neuen Stand suchen"
git fetch --quiet origin main
ALT=$(git rev-parse HEAD)
NEU=$(git rev-parse origin/main)
echo "Installiert: $(git log -1 --format='%h %cs %s' "$ALT")"
if [ "$ALT" = "$NEU" ]; then
  echo "Kein Update vorhanden, das Cockpit ist auf dem neuesten Stand."
  exit 0
fi
git merge-base --is-ancestor "$ALT" "$NEU" || fail "Der installierte Stand ist kein Vorgaenger von main; nicht automatisch aktualisierbar"
echo "Neu:         $(git log -1 --format='%h %cs %s' "$NEU")"
echo
echo "Aenderungen ($(git rev-list --count --no-merges "$ALT..$NEU") Commits, Zusammenfuehrungen nicht mitgezaehlt):"
git log --format='  %h %cs %s' --no-merges "$ALT..$NEU" | cut -c1-150
echo
echo "Betroffene Bereiche:"
git diff --name-only "$ALT" "$NEU" | awk -F/ '{print ($1 == "docs" ? "  docs (nur Dokumentation)" : (NF == 1 ? "  " $1 : "  " $1 "/" $2))}' | sort | uniq -c
MIGRATIONEN=nein
if git diff --name-only "$ALT" "$NEU" | grep -q 'migrations/'; then
  MIGRATIONEN=ja
  echo
  echo "ACHTUNG: Das Update enthaelt Datenbank-Migrationen. Ein Zurueck geht danach nur ueber das Backup."
fi
if git diff --name-only "$ALT" "$NEU" | grep -q '^\.env\.example$'; then
  echo
  echo "ACHTUNG: .env.example hat sich geaendert. Vor dem Update pruefen, ob die eigene .env neue Werte braucht:"
  git diff "$ALT" "$NEU" -- .env.example | grep -E '^[+-][^+-]' | cut -c1-160
fi

if [ "$MODE" = "--pruefen" ]; then
  echo
  echo "Nur Pruefung: nichts geaendert."
  exit 0
fi
if [ "$MODE" != "--ja" ]; then
  echo
  printf 'Update jetzt durchfuehren? Das Cockpit ist dabei kurz nicht erreichbar. [j/N] '
  read -r antwort </dev/tty || antwort=n
  case $antwort in j | J | ja | Ja) ;; *) echo "Abgebrochen, nichts geaendert."; exit 0 ;; esac
fi

T_START=$(date +%s)
VORHER=$(zaehle)
case $VORHER in *\?*) fail "Die Daten lassen sich vor dem Update nicht zaehlen ($VORHER); Update nicht begonnen" ;; esac
read -r konten bestaende buchungen <<<"$VORHER"
echo
echo "Daten vor dem Update: $konten Konten, $bestaende Bestaende, $buchungen Buchungen"

say "3. Backup vor dem Update"
sh -c "$UPDATE_BACKUP_CMD" || fail "Backup fehlgeschlagen; Update nicht begonnen"

say "4. Neuen Stand uebernehmen"
git merge --quiet --ff-only "$NEU"
echo "Stand jetzt: $(git log -1 --format='%h %s')"

say "5. Neu bauen und starten (kann einige Minuten dauern)"
T_BAU=$(date +%s)
if ! compose up -d --build --wait >"$START_LOG" 2>&1; then
  # Der zweite Versuch faengt einen Netzwerkabbruch beim Bau ab (z. B. yarn ... ECANCELED). Die Ausgabe des ersten
  # Versuchs bleibt als update-start.log.1 erhalten.
  mv "$START_LOG" "$START_LOG.1"
  echo "Erster Versuch fehlgeschlagen (oft ein Netzwerkabbruch beim Herunterladen; Ausgabe in $START_LOG.1); zweiter Versuch ..."
  if ! compose up -d --build --wait >"$START_LOG" 2>&1; then
    grep -v 'YN0013' "$START_LOG" | cut -c1-200 | tail -25 || true
    weg_zurueck
    fail "Start nach dem Update fehlgeschlagen; Ausgabe in $START_LOG"
  fi
fi
T_OBEN=$(date +%s)
echo "gestartet nach $(dauer $((T_OBEN - T_BAU)))"

say "6. Pruefen"
zustand_pruefen
echo
# Die Migrationen meldet seit VC-X-63 der Schritt de-migrate, die beiden anderen Zeilen das DE-Backend.
compose logs --since 15m de-migrate de-backend 2>&1 | grep -E 'migrations applied|service role|grants applied|audit pseudonymisation|depreciation schedule recording' | cut -c1-200 | tail -8 || true
NACHHER=$(zaehle)
read -r konten bestaende buchungen <<<"$NACHHER"
echo "Daten nach dem Update: $konten Konten, $bestaende Bestaende, $buchungen Buchungen"
if [ "$VORHER" = "$NACHHER" ]; then echo "ok      Daten unveraendert"; else echo "FALSCH  Daten: vorher '$VORHER', nachher '$NACHHER' (Konten Bestaende Buchungen)"; fehler=1; fi
echo
echo "Dauer: gesamt $(dauer $(($(date +%s) - T_START))), davon Bauen und Neustart $(dauer $((T_OBEN - T_BAU)))."
echo "Nicht erreichbar war das Cockpit hoechstens waehrend des Neustarts am Ende dieses Schritts, nicht waehrend des Bauens."

echo
if [ "$fehler" = 0 ]; then
  echo "UPDATE ERFOLGREICH: $(git log -1 --format='%h %cs %s')"
  echo "Bitte einmal im Browser anmelden: $BASE/cockpit/"
else
  weg_zurueck
  fail "Update eingespielt, aber eine Pruefung ist fehlgeschlagen (oben)."
fi
