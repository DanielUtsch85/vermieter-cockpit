#!/usr/bin/env bash
# Update des Vermieter Cockpits auf den neuesten Stand des Hauptzweigs (main); docs/development/betrieb.md §9.6.2 und
# §9.6.3 (VC-X-135). Uebernommen vom Betriebsskript des Mac mini (Stand 2026-12-17, Update auf b7e3323), Pfade und
# Rechnername als Einstellungen.
#
#   scripts/ops/update.sh                         # fragt vor dem Update nach
#   scripts/ops/update.sh --pruefen               # zeigt nur, was kaeme; aendert nichts
#   scripts/ops/update.sh --ja                    # ohne Rueckfrage
#   scripts/ops/update.sh --status                # prueft nur den laufenden Zustand; aendert nichts (auch ausserhalb von main)
#   scripts/ops/update.sh --schreiben-freigeben   # hebt einen stehen gebliebenen Schreibstopp auf; sonst nichts
#
# Ablauf (§9.6.3, Regel 3): pruefen -> neuen Stand anzeigen -> uebernehmen und nur bauen -> Schreibzugriffe stoppen ->
# zaehlen -> sichern -> starten -> pruefen und zaehlen -> Schreibstopp aufheben -> geprueften Stand in
# $UPDATE_LOG_DIR/geprueft schreiben. Verglichen wird mit dem zuletzt geprueften Stand, nicht mit dem Checkout (Regel 1).
# Ohne den Proxy, der den Schreibstopp schaltet, gibt es kein Update (Regel 6). Haelt beim ersten Fehler an. Ein Zurueck
# auf den alten Stand geht nach einem Update mit Datenbank-Migrationen nur ueber das Backup (betrieb.md, Abschnitt 6);
# davor sichert das Skript den aktuellen Stand noch einmal (Regel 4).
#
# Configuration (environment variables, all optional):
#   COMPOSE_DIR        checkout with docker-compose.yml and .env      (default: the repository root of this script)
#   COMPOSE_CMD        compose command with both files of §9.6
#                      (default: "docker compose -f docker-compose.yml -f docker-compose.proxy.yml")
#   COCKPIT_BASE_URL   address the checks call                        (default: https://<COCKPIT_HOSTNAME from .env>)
#   DE_BACKEND_URL     DE backend on the host's loopback port          (default: http://127.0.0.1:8090)
#   MRE_GATEWAY_URL    MRE gateway on the host's loopback port; the sign-up check goes there while the write stop
#                      answers every POST at the proxy                (default: http://127.0.0.1:8080)
#   UPDATE_LOG_DIR     directory of update.log, update-start.log, the checked commit (geprueft) and the lock
#                                                                     (default: $HOME/cockpit-betrieb)
#   UPDATE_SCHREIBSTOPP_DIR  directory of the write stop's file `aktiv`, the same docker-compose.proxy.yml mounts into
#                      the proxy                                      (default: deploy/schreibstopp of the checkout)
#   UPDATE_BACKUP_CMD  backup before the update, run with sh -c and BACKUP_DIR set
#                                                                     (default: scripts/ops/backup.sh of the checkout)
#   BACKUP_DIR         as for backup.sh; the extra backup before a way back goes to $BACKUP_DIR/vor-rueckweg
#                                                                     (default: /var/backups/vermieter-cockpit)
#   DE_DB_USER         DE database owner, for the data count          (default: from .env, else "de")
#   DE_DB_NAME         DE database name                               (default: from .env, else "de")
set -euo pipefail
# macOS mit Homebrew: GNU coreutils (sha256sum fuer backup.sh) vor den Systemwerkzeugen; anderswo wirkungslos.
export PATH=/opt/homebrew/opt/coreutils/libexec/gnubin:/opt/homebrew/bin:$PATH:/usr/bin:/bin:/usr/sbin:/sbin

MODE=${1:-fragen}
case $MODE in
  fragen | --pruefen | --ja | --status | --schreiben-freigeben) ;;
  *) echo "Unbekannte Option: $MODE (--pruefen, --ja, --status, --schreiben-freigeben)" >&2; exit 2 ;;
esac

script_dir=$(cd "$(dirname "$0")" && pwd)
COMPOSE_DIR=${COMPOSE_DIR:-$(cd "$script_dir/../.." && pwd)}
COMPOSE_CMD=${COMPOSE_CMD:-docker compose -f docker-compose.yml -f docker-compose.proxy.yml}
DE_BACKEND_URL=${DE_BACKEND_URL:-http://127.0.0.1:8090}
MRE_GATEWAY_URL=${MRE_GATEWAY_URL:-http://127.0.0.1:8080}
UPDATE_LOG_DIR=${UPDATE_LOG_DIR:-$HOME/cockpit-betrieb}
UPDATE_SCHREIBSTOPP_DIR=${UPDATE_SCHREIBSTOPP_DIR:-$COMPOSE_DIR/deploy/schreibstopp}
UPDATE_BACKUP_CMD=${UPDATE_BACKUP_CMD:-scripts/ops/backup.sh}
BACKUP_DIR=${BACKUP_DIR:-/var/backups/vermieter-cockpit}
STOPP_DATEI=$UPDATE_SCHREIBSTOPP_DIR/aktiv
GEPRUEFT_DATEI=$UPDATE_LOG_DIR/geprueft
LOCK=$UPDATE_LOG_DIR/update.lock

# --schreiben-freigeben loescht nur die Datei des Schreibstopps (Regel 3): kein Lock, kein Log, keine weitere Aenderung,
# der gepruefte Stand bleibt. Es braucht weder .env noch Docker, damit es auch nach einem halben Update sicher laeuft.
if [ "$MODE" = "--schreiben-freigeben" ]; then
  if [ -e "$STOPP_DATEI" ]; then
    rm -f "$STOPP_DATEI"
    echo "Schreibstopp aufgehoben ($STOPP_DATEI entfernt). Die Installation nimmt wieder Eingaben an."
  else
    echo "Kein Schreibstopp aktiv ($STOPP_DATEI fehlt); nichts geaendert."
  fi
  exit 0
fi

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
# Die Ausgabe des Laufs auch fuer die traps: ein Abbruch waehrend "compose up >>update-start.log" soll seine Meldung
# hier zeigen, nicht im Start-Log.
exec 3>&1
say() { printf '\n== %s\n' "$*"; }
fail() { printf '\nFEHLER: %s\n' "$*"; exit 1; }
kurz() { git rev-parse --short "$1"; }
# Der zuletzt gepruefte Stand in Kurzform, wie die uebrigen Zeilen (#706: nicht Kurzform und voller Hash hintereinander).
geprueft_kurz() { if [ -n "$GEPRUEFT" ]; then kurz "$GEPRUEFT"; else echo "$1"; fi; }

# Zustand des Schreibstopps fuer die trap: aus | an (wird beim Ende aufgehoben) | halten (bleibt nach einem Fehler, bis
# jemand den Weg zurueck geht oder --schreiben-freigeben aufruft; Regel 3, Frage 3).
STOPP=aus
LAEUFT="die Container von vor diesem Lauf (unveraendert)"
LOCK_EIGEN=0
IM_START=0
SICHERUNG_VORHER=
aufraeumen() {
  local rc=$?
  exec 1>&3 2>&3
  if [ "$STOPP" = an ]; then
    rm -f "$STOPP_DATEI"
    echo "Schreibstopp aufgehoben. Es laufen: $LAEUFT."
  elif [ "$STOPP" = halten ]; then
    if [ "$rc" != 0 ] && [ "$IM_START" = 1 ]; then
      # Abbruch ab dem Start (Strg-C, TERM, abgerissene SSH-Verbindung): de-migrate kann gelaufen sein, der Stand ist
      # unklar. Wie nach einem Fehler bleibt der Stopp (betrieb.md §9.6.3, Regel 3 und Randfall "Abbruch").
      echo "Abgebrochen waehrend Start oder Pruefung: der neue Stand $(kurz HEAD) ist vielleicht halb gestartet."
      echo "Weiter: scripts/ops/update.sh erneut (holt Start und Pruefung nach), oder der Weg zurueck (betrieb.md §9.6.2)"
      echo "aus der Sicherung von vor dem Update${SICHERUNG_VORHER:+ ($SICHERUNG_VORHER)}; vor dem Zurueckspielen den"
      echo "aktuellen Stand noch einmal sichern (Regel 4)."
    fi
    echo "Der Schreibstopp bleibt ($STOPP_DATEI). Aufheben: scripts/ops/update.sh --schreiben-freigeben"
  fi
  if [ "$LOCK_EIGEN" = 1 ]; then rm -rf "$LOCK"; fi
  exit "$rc"
}
trap aufraeumen EXIT
trap 'exec 1>&3 2>&3; echo; echo "Abgebrochen."; exit 130' INT TERM HUP

# Ein Lauf zur Zeit (Randfall "zwei Laeufe zugleich"): mkdir ist atomar, darin die PID des Laufs. Lebt die PID nicht mehr
# oder fehlt sie, ist der Lock verwaist (harter Abbruch ohne trap) und wird entfernt.
sperren() {
  local pid
  if ! mkdir "$LOCK" 2>/dev/null; then
    pid=$(cat "$LOCK/pid" 2>/dev/null || true)
    # Ein Lauf, der den Ordner eben angelegt hat, schreibt seine PID sofort danach; einmal kurz warten.
    [ -n "$pid" ] || { sleep 1; pid=$(cat "$LOCK/pid" 2>/dev/null || true); }
    if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
      fail "Ein anderer Update-Lauf laeuft (PID $pid, Lock $LOCK); nichts geaendert."
    fi
    echo "Verwaister Lock eines abgebrochenen Laufs entfernt ($LOCK${pid:+, PID $pid})."
    if [ -e "$STOPP_DATEI" ]; then
      echo "ACHTUNG: Der Schreibstopp des abgebrochenen Laufs steht noch ($STOPP_DATEI)."
      echo "Aufheben, wenn kein Weg zurueck noetig ist: scripts/ops/update.sh --schreiben-freigeben"
    fi
    rm -rf "$LOCK"
    mkdir "$LOCK" 2>/dev/null || fail "Lock $LOCK laesst sich nicht anlegen"
  fi
  echo "$$" >"$LOCK/pid"
  LOCK_EIGEN=1
}

# Zaehlt, was nach einem Update unveraendert da sein muss: "konten bestaende buchungen".
zaehle() {
  local mre de
  mre=$(compose exec -T mongo mongosh --quiet mredb --eval 'print(db.accounts.countDocuments() + " " + db.realms.countDocuments())' 2>/dev/null | tail -1)
  de=$(compose exec -T de-postgres psql -U "$DE_DB_USER" -d "$DE_DB_NAME" -tA -c 'select count(*) from ledger_transaction' 2>/dev/null | tail -1)
  echo "${mre:-? ?} ${de:-?}"
}

# Antwortet der Proxy mit dem Schreibstopp? Ein POST auf /api/v1/health erreicht bei aktivem Stopp kein Backend: Caddy
# antwortet selbst mit 503 und X-Schreibstopp (deploy/caddy/Caddyfile).
stopp_wirkt() {
  local kopf
  kopf=$(curl -s -o /dev/null -D - -m 20 -X POST "$BASE/api/v1/health" 2>/dev/null || true)
  kopf=$(printf '%s' "$kopf" | tr -d '\r' | tr '[:upper:]' '[:lower:]')
  [[ $kopf =~ ^http/[0-9.]+\ 503 && $kopf == *"x-schreibstopp: an"* ]]
}

# Laeuft der Proxy, der den Schreibstopp schaltet? (Regel 6)
proxy_laeuft() {
  local dienste
  dienste=$(compose ps --status running --services 2>/dev/null || true)
  [[ $'\n'$dienste$'\n' == *$'\n'caddy$'\n'* ]]
}

# Ein Lauf von UPDATE_BACKUP_CMD mit BACKUP_DIR=$1 (#706). Setzt SICHERUNG_ORDNER auf den Ordner, den dieser Lauf
# geschrieben hat, und endet mit dessen Exit. Der Ordner kommt aus der Ausgabe des Laufs (backup.sh meldet
# "backup: fertig: <Ordner> (<n> s)"), sonst ist es der eine Ordner unter daily/, der vor dem Lauf nicht da war. Nie aus
# dem Datum gebildet: ein zweiter Lauf am selben Tag schreibt nach <Datum>-<Zeitstempel>, der erste behaelt <Datum>.
SICHERUNG_ORDNER=
sicherung() {
  local ziel=$1 ausgabe vorher d neu="" anzahl=0 status
  SICHERUNG_ORDNER=
  ausgabe=$(mktemp "${TMPDIR:-/tmp}/update-sicherung.XXXXXX")
  vorher=$'\n'$(ls -1 "$ziel/daily" 2>/dev/null || true)$'\n'
  set +e
  BACKUP_DIR="$ziel" sh -c "$UPDATE_BACKUP_CMD" 2>&1 | tee "$ausgabe"
  status=${PIPESTATUS[0]}
  set -e
  SICHERUNG_ORDNER=$(sed -n 's/.*backup: fertig: \(.*\) ([0-9]* s)$/\1/p' "$ausgabe" | tail -n 1)
  rm -f "$ausgabe"
  [ -z "$SICHERUNG_ORDNER" ] || [ -d "$SICHERUNG_ORDNER" ] || SICHERUNG_ORDNER=
  if [ -z "$SICHERUNG_ORDNER" ]; then
    for d in "$ziel/daily"/*/; do
      [ -d "$d" ] || continue
      d=${d%/}
      case $vorher in *$'\n'"${d##*/}"$'\n'*) ;; *) neu=$d anzahl=$((anzahl + 1)) ;; esac
    done
    [ "$anzahl" != 1 ] || SICHERUNG_ORDNER=$neu
  fi
  return "$status"
}

# Regel 4: vor jedem Zurueckspielen eine zusaetzliche Sicherung des aktuellen Stands, in einem eigenen Ordner.
weg_zurueck() {
  echo
  echo "Zustand: Der Checkout steht auf $(kurz HEAD); zuletzt geprueft: $(geprueft_kurz "kein Stand gespeichert")."
  if [ "$MIGRATIONEN" = nein ]; then
    echo "Das Update enthaelt keine Datenbank-Migrationen. Weg zurueck, auf dem Zweig main bleibend:"
    echo "  cd $COMPOSE_DIR && git reset --hard $ALT && $COMPOSE_CMD up -d --build --wait"
    echo "Danach: scripts/ops/update.sh --schreiben-freigeben. Ein spaeterer Lauf von update.sh bietet den neuen Stand wieder an."
    return 0
  fi
  if [ "$MIGRATIONEN" = ja ]; then
    echo "Das Update enthaelt Datenbank-Migrationen; de-migrate kann sie schon angewendet haben."
  else
    echo "Ohne geprueften Stand ist nicht sicher, ob Datenbank-Migrationen dazukamen; der Weg zurueck geht deshalb nur ueber ein Backup."
  fi
  say "Zusaetzliche Sicherung des aktuellen Stands vor dem Weg zurueck (Regel 4)"
  local zweite
  if sicherung "$BACKUP_DIR/vor-rueckweg"; then
    zweite=$SICHERUNG_ORDNER
    echo "Weg zurueck NUR ueber das Backup von vor dem Update: ${SICHERUNG_VORHER:-(Ordner nicht gefunden, unter $BACKUP_DIR/daily)}"
    echo "Der aktuelle Stand ist zusaetzlich gesichert in: ${zweite:-(Ordner nicht gefunden, unter $BACKUP_DIR/vor-rueckweg/daily)}"
    echo "Ablauf: betrieb.md Abschnitt 9.5, \"Weg zurueck\" (Abschnitt 6, Schritte 4 bis 8). Nicht einfach den alten Commit"
    echo "auschecken: der kennt die neuen Migrationen nicht, sein Migrator bricht ab."
  else
    echo "FALSCH  Die zusaetzliche Sicherung des aktuellen Stands ist fehlgeschlagen (Ausgabe oben)."
    echo "Vom Zurueckspielen wird abgeraten: es wuerde den aktuellen Stand ohne Sicherung ueberschreiben. Erst die Sicherung"
    echo "zum Laufen bringen (Speicherplatz, Ziel, Rechte), dann den Weg zurueck aus betrieb.md Abschnitt 9.5 gehen."
    echo "Backup von vor dem Update: ${SICHERUNG_VORHER:-(Ordner nicht gefunden, unter $BACKUP_DIR/daily)}"
  fi
}

# Nach einem Fehler beim Start oder in der Pruefung (Regel 3, Frage 3): Schreibstopp halten, den Weg zurueck nennen und
# fragen; mit --ja ohne Frage, der Stopp bleibt.
nach_fehler() {
  local was=$1 antwort
  # Ab hier fuehrt nach_fehler selbst: der Stopp bleibt (halten), bis die Antwort unten ihn aufhebt.
  STOPP=halten
  IM_START=0
  weg_zurueck
  if [ "$MODE" = "--ja" ]; then
    STOPP=halten
    echo
    echo "Mit --ja gibt es keine Rueckfrage: Der Schreibstopp bleibt, bis der Weg zurueck gegangen ist oder jemand ihn bewusst"
    echo "aufhebt: scripts/ops/update.sh --schreiben-freigeben"
    fail "$was"
  fi
  echo
  printf 'Den Weg zurueck gehen? Dann bleibt der Schreibstopp bis danach. [j/N] '
  read -r antwort </dev/tty || antwort=n
  case $antwort in
    j | J | ja | Ja)
      STOPP=halten
      echo "Der Schreibstopp bleibt. Nach dem Weg zurueck: scripts/ops/update.sh --schreiben-freigeben"
      ;;
    *)
      STOPP=an
      echo "Kein Weg zurueck: Der Schreibstopp wird aufgehoben; die Installation laeuft auf dem halb aktualisierten Stand weiter."
      ;;
  esac
  fail "$was"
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
  if [ -e "$STOPP_DATEI" ]; then
    # Waehrend des Schreibstopps antwortet der Proxy auf jedes POST mit 503; die Registrierung schliesst das Gateway,
    # also wird sie dort geprueft, und der Stopp selbst am Proxy.
    pruefe "Registrierung geschlossen (am Gateway, Schreibstopp aktiv)" 404 -X POST "$MRE_GATEWAY_URL/api/v2/authenticator/landlord/signup"
    if stopp_wirkt; then echo "ok      Schreibstopp am Proxy wirkt (503)"; else echo "FALSCH  Schreibstopp am Proxy wirkt nicht"; fehler=1; fi
  else
    pruefe "Registrierung geschlossen" 404 -X POST "$BASE/api/v2/authenticator/landlord/signup"
  fi
  pruefe "Mieter-Endpunkt gesperrt" 404 "$BASE/tenantapi/tenants"
  pruefe "DE-Backend bereit" 200 "$DE_BACKEND_URL/health/ready"
  local nicht_ok
  # de-migrate (seit VC-X-63) ist ein einmaliger Schritt: richtig ist "exited" mit Exit-Code 0.
  nicht_ok=$(compose ps -a --format '{{.Service}} {{.State}} {{.Health}} {{.ExitCode}}' | grep -vE ' running( healthy)? 0$| running  0$|^de-migrate exited  0$' || true)
  if [ -n "$nicht_ok" ]; then echo "Dienste nicht in Ordnung:"; echo "$nicht_ok"; fehler=1; else echo "ok      alle Dienste laufen"; fi
}

echo "---- Update-Lauf $(date '+%Y-%m-%d %H:%M:%S') ($MODE) ----"
cd "$COMPOSE_DIR" || fail "Ordner $COMPOSE_DIR fehlt"

# Der zuletzt erfolgreich gepruefte Stand (Regel 1, Frage 4). --pruefen und --status lesen ihn, schreiben ihn nie.
GEPRUEFT=""
if [ -f "$GEPRUEFT_DATEI" ]; then
  GEPRUEFT=$(tr -d '[:space:]' <"$GEPRUEFT_DATEI")
  if ! [[ $GEPRUEFT =~ ^[0-9a-f]{40}$ ]] || ! git cat-file -e "$GEPRUEFT^{commit}" 2>/dev/null; then
    fail "$GEPRUEFT_DATEI nennt keinen Commit dieses Checkouts ('$GEPRUEFT'); erst klaeren"
  fi
fi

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
  if [ -n "$GEPRUEFT" ]; then echo "Zuletzt geprueft: $(git log -1 --format='%h %cs %s' "$GEPRUEFT")"; else echo "Zuletzt geprueft: kein Stand gespeichert ($GEPRUEFT_DATEI fehlt)"; fi
  if [ -n "$GEPRUEFT" ] && [ "$GEPRUEFT" != "$(git rev-parse HEAD)" ]; then
    echo "HINWEIS Der Checkout ist neuer als der zuletzt gepruefte Stand: die laufenden Container koennen der alte Stand sein."
    echo "        Ein Lauf von update.sh baut, startet und prueft ihn (betrieb.md §9.6.3, Regel 2)."
  fi
  if [ -e "$STOPP_DATEI" ]; then
    echo "FALSCH  Schreibstopp aktiv ($STOPP_DATEI): die Installation nimmt nur Lesezugriffe an. Nach dem Weg zurueck oder"
    echo "        bewusst ohne ihn aufheben: scripts/ops/update.sh --schreiben-freigeben"
    fehler=1
  fi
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

[ "$MODE" = "--pruefen" ] || sperren

say "2. Neuen Stand suchen"
git fetch --quiet origin main
KOPF=$(git rev-parse HEAD)
NEU=$(git rev-parse origin/main)
echo "Checkout:         $(git log -1 --format='%h %cs %s' "$KOPF")"
if [ -n "$GEPRUEFT" ]; then
  echo "Zuletzt geprueft: $(git log -1 --format='%h %cs %s' "$GEPRUEFT")"
  if [ "$GEPRUEFT" = "$KOPF" ] && [ "$KOPF" = "$NEU" ]; then
    echo "Kein Update vorhanden, das Cockpit ist auf dem neuesten Stand."
    exit 0
  fi
  git merge-base --is-ancestor "$GEPRUEFT" "$KOPF" || fail "Der zuletzt gepruefte Stand ist kein Vorgaenger des Checkouts; nicht automatisch aktualisierbar"
else
  echo "Zuletzt geprueft: kein Stand gespeichert ($GEPRUEFT_DATEI fehlt). Der Checkout gilt als nicht geprueft (Regel 1):"
  echo "                  dieser Lauf baut, startet und prueft ihn; erst danach wird der Stand gespeichert."
fi
git merge-base --is-ancestor "$KOPF" "$NEU" || fail "Der Checkout ist kein Vorgaenger von main; nicht automatisch aktualisierbar"
if [ -n "$GEPRUEFT" ] && [ "$GEPRUEFT" != "$KOPF" ]; then
  echo
  echo "Der Checkout ist neuer als der zuletzt gepruefte Stand: ein frueherer Lauf hat ihn uebernommen, aber nicht erfolgreich"
  echo "gebaut, gestartet oder geprueft. Dieser Lauf holt Bau, Start und Pruefung nach (betrieb.md §9.6.3, Regel 2)."
fi
# Basis fuer die Anzeige und fuer den Weg zurueck: der gepruefte Stand, ohne ihn der Checkout.
ALT=${GEPRUEFT:-$KOPF}
if [ "$NEU" != "$KOPF" ]; then echo "Neu:              $(git log -1 --format='%h %cs %s' "$NEU")"; fi
if [ "$ALT" != "$NEU" ]; then
  echo
  echo "Aenderungen ($(git rev-list --count --no-merges "$ALT..$NEU") Commits, Zusammenfuehrungen nicht mitgezaehlt):"
  git log --format='  %h %cs %s' --no-merges "$ALT..$NEU" | cut -c1-150
  echo
  echo "Betroffene Bereiche:"
  git diff --name-only "$ALT" "$NEU" | awk -F/ '{print ($1 == "docs" ? "  docs (nur Dokumentation)" : (NF == 1 ? "  " $1 : "  " $1 "/" $2))}' | sort | uniq -c
fi
if [ -z "$GEPRUEFT" ]; then
  MIGRATIONEN=unbekannt
else
  MIGRATIONEN=nein
  aenderungen=$(git diff --name-only "$ALT" "$NEU")
  if [[ $aenderungen == *migrations/* ]]; then
    MIGRATIONEN=ja
    echo
    echo "ACHTUNG: Das Update enthaelt Datenbank-Migrationen. Ein Zurueck geht danach nur ueber das Backup."
  fi
  if [[ $'\n'$aenderungen$'\n' == *$'\n'.env.example$'\n'* ]]; then
    echo
    echo "ACHTUNG: .env.example hat sich geaendert. Vor dem Update pruefen, ob die eigene .env neue Werte braucht:"
    git diff "$ALT" "$NEU" -- .env.example | grep -E '^[+-][^+-]' | cut -c1-160 || true
  fi
fi

if [ "$MODE" = "--pruefen" ]; then
  echo
  echo "Nur Pruefung: nichts geaendert."
  exit 0
fi

# Regel 6 (Ergaenzung des Projektinhabers zu Frage 1, 2026-12-27): ohne Proxy kein Schreibstopp, ohne Schreibstopp kein
# Update. Vor dem Bau, damit nichts geaendert ist; kein Schalter umgeht das.
proxy_laeuft || fail "Kein Proxy im Stack: ohne Schreibstopp kein Update. Der Dienst caddy laeuft nicht ($COMPOSE_CMD); nichts geaendert."

if [ "$MODE" != "--ja" ]; then
  echo
  printf 'Update jetzt durchfuehren? Eingaben sind dabei einige Minuten gesperrt, das Cockpit kurz nicht erreichbar. [j/N] '
  read -r antwort </dev/tty || antwort=n
  case $antwort in j | J | ja | Ja) ;; *) echo "Abgebrochen, nichts geaendert."; exit 0 ;; esac
fi

T_START=$(date +%s)
say "3. Neuen Stand uebernehmen und bauen (kann einige Minuten dauern; die alten Container laufen weiter)"
if [ "$KOPF" != "$NEU" ]; then
  git merge --quiet --ff-only "$NEU"
fi
echo "Stand jetzt: $(git log -1 --format='%h %s')"
# Nur bauen (Regel 3 (a)): die eigenen Images bauen und fehlende fremde Images holen, damit der Start in Schritt 6 unter
# dem Schreibstopp nichts mehr herunterlaedt. Die Images sind per Digest gepinnt; vorhandene werden nicht erneut geholt.
bauen() {
  local bild
  compose build || return 1
  while read -r bild; do
    [ -n "$bild" ] || continue
    docker image inspect "$bild" >/dev/null 2>&1 || docker pull -q "$bild" || return 1
  done < <(compose config --images)
}
if ! bauen >"$START_LOG" 2>&1; then
  # Der zweite Versuch faengt einen Netzwerkabbruch beim Bau ab (z. B. yarn ... ECANCELED). Die Ausgabe des ersten
  # Versuchs bleibt als update-start.log.1 erhalten.
  mv "$START_LOG" "$START_LOG.1"
  echo "Erster Versuch fehlgeschlagen (oft ein Netzwerkabbruch beim Herunterladen; Ausgabe in $START_LOG.1); zweiter Versuch ..."
  if ! bauen >"$START_LOG" 2>&1; then
    grep -v 'YN0013' "$START_LOG" | cut -c1-200 | tail -25 || true
    echo
    echo "Die alten Container laufen unveraendert weiter; nichts gestoppt, nichts gesichert."
    echo "Zuletzt geprueft bleibt $(geprueft_kurz "kein Stand"). Nach der Ursache einfach update.sh erneut starten:"
    echo "es baut den Checkout $(kurz HEAD) dann noch einmal (Regel 2)."
    fail "Bau fehlgeschlagen; Ausgabe in $START_LOG"
  fi
fi
T_BAU=$(date +%s)
echo "gebaut nach $(dauer $((T_BAU - T_START)))"

say "4. Schreibzugriffe stoppen"
mkdir -p "$UPDATE_SCHREIBSTOPP_DIR"
: >"$STOPP_DATEI"
STOPP=an
# Der Proxy sieht die Datei ueber den eingehaengten Ordner; mit einer VM (Colima auf dem Mac mini) kann das einige
# Sekunden dauern. Bis zu 15 Versuche, einer je Sekunde.
versuch=0
until stopp_wirkt || [ "$versuch" -ge 15 ]; do
  versuch=$((versuch + 1))
  sleep 1
done
if ! stopp_wirkt; then
  # Erstes Update auf einen Stand mit VC-X-135: der laufende Proxy kennt den Ordner und den Block noch nicht.
  fail "Der Schreibstopp wirkt am laufenden Proxy nicht (kein 503 mit X-Schreibstopp auf $BASE). Ist es das erste Update auf
einen Stand mit Schreibstopp, laeuft noch der alte Proxy: einmalig '$COMPOSE_CMD up -d --wait caddy' (betrieb.md §9.6.3,
\"Einfuehrung\"), dann update.sh erneut. Die alten Container laufen; gebaute Images bleiben."
fi
echo "ok      Schreibzugriffe gestoppt; Lesen, Anmeldung und Sitzungserneuerung bleiben offen"

say "5. Zaehlen und sichern"
VORHER=$(zaehle)
case $VORHER in *\?*) fail "Die Daten lassen sich vor dem Update nicht zaehlen ($VORHER); Update nicht begonnen" ;; esac
read -r konten bestaende buchungen <<<"$VORHER"
echo "Daten vor dem Update: $konten Konten, $bestaende Bestaende, $buchungen Buchungen"
sicherung "$BACKUP_DIR" || fail "Backup fehlgeschlagen; Update nicht begonnen. Die alten Container laufen; gebaute Images bleiben."
SICHERUNG_VORHER=$SICHERUNG_ORDNER
echo "ok      gesichert${SICHERUNG_VORHER:+: $SICHERUNG_VORHER}"

say "6. Starten"
LAEUFT="der neue Stand $(kurz HEAD), soweit der Start ihn gebracht hat"
# Ab hier kann de-migrate laufen: ein Abbruch haelt den Stopp wie ein Fehler, bis die Pruefung bestanden ist (Review K1).
STOPP=halten
IM_START=1
if ! compose up -d --wait >>"$START_LOG" 2>&1; then
  grep -v 'YN0013' "$START_LOG" | cut -c1-200 | tail -25 || true
  nach_fehler "Start nach dem Update fehlgeschlagen; Ausgabe in $START_LOG"
fi
T_OBEN=$(date +%s)
echo "gestartet nach $(dauer $((T_OBEN - T_BAU)))"

say "7. Pruefen"
zustand_pruefen
echo
# Die Migrationen meldet seit VC-X-63 der Schritt de-migrate, die beiden anderen Zeilen das DE-Backend.
compose logs --since 15m de-migrate de-backend 2>&1 | grep -E 'migrations applied|service role|grants applied|audit pseudonymisation|depreciation schedule recording' | cut -c1-200 | tail -8 || true
NACHHER=$(zaehle)
read -r konten bestaende buchungen <<<"$NACHHER"
echo "Daten nach dem Update: $konten Konten, $bestaende Bestaende, $buchungen Buchungen"
if [ "$VORHER" = "$NACHHER" ]; then echo "ok      Daten unveraendert"; else echo "FALSCH  Daten: vorher '$VORHER', nachher '$NACHHER' (Konten Bestaende Buchungen)"; fehler=1; fi
echo
echo "Dauer: gesamt $(dauer $(($(date +%s) - T_START))), davon Schreibstopp bis hier $(dauer $(($(date +%s) - T_BAU)))."

echo
[ "$fehler" = 0 ] || nach_fehler "Update eingespielt, aber eine Pruefung ist fehlgeschlagen (oben)."

# Erst nach bestandenen Pruefungen (Regel 1): atomar, damit ein Abbruch keine halbe Zeile hinterlaesst.
git rev-parse HEAD >"$GEPRUEFT_DATEI.neu"
mv "$GEPRUEFT_DATEI.neu" "$GEPRUEFT_DATEI"
rm -f "$STOPP_DATEI"
STOPP=aus
echo "ok      Schreibstopp aufgehoben"
echo "UPDATE ERFOLGREICH: $(git log -1 --format='%h %cs %s'); gespeichert als zuletzt geprueft ($GEPRUEFT_DATEI)."
echo "Bitte einmal im Browser anmelden: $BASE/cockpit/"
