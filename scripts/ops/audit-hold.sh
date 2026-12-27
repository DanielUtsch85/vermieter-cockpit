#!/usr/bin/env bash
# The project owner's hold on a Party's creation year; docs/development/betrieb.md §12, api/audit.md §58U (Amendment of
# 2026-12-27, rule 5).
#
#   scripts/ops/audit-hold.sh <mreRealmId> <partyId> <Jahr> --set "<Grund>"   # setzt eine Sperre
#   scripts/ops/audit-hold.sh <mreRealmId> <partyId> <Jahr> --release         # hebt sie auf
#
# While a hold exists, the names and the registration number in the Party's AMENDED AuditRecords created in that year
# (Europe/Berlin) are not erased, by the daily job or by audit-erasure.sh; e-mail and phone are erased as due regardless.
# Each hold writes an AuditRecord on the Party (AUDIT_HOLD_SET / AUDIT_HOLD_RELEASED); holds are never deleted. After a
# release, the next daily run erases what became due. The reason (1-500 characters) names the open assessment period,
# never a personal value. This script prints ids and the year only.
#
# Runs `node dist/audit-hold.js` inside the running de-backend container (it reads DATABASE_URL there).
# Configuration (environment variables, all optional): COMPOSE_DIR, COMPOSE_CMD as in backup.sh; DE_BACKEND_SERVICE
# (default: de-backend). No secret is needed.
set -euo pipefail

usage() {
  echo "Aufruf: $0 <mreRealmId> <partyId> <Jahr> --set \"<Grund>\" | --release" >&2
  exit 2
}
[ $# -ge 4 ] && [ $# -le 5 ] || usage
realm=$1
party=$2
year=$3
mode=$4
[[ $realm =~ ^[0-9a-f]{24}$ ]] || {
  echo "mreRealmId ist keine MRE-Objekt-Id (24 Hex-Zeichen): $realm" >&2
  exit 2
}
[[ $party =~ ^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$ ]] || {
  echo "partyId ist keine UUID: $party" >&2
  exit 2
}
[[ $year =~ ^[0-9]{4}$ ]] && [ "$year" -ge 2000 ] && [ "$year" -le 2100 ] || {
  echo "Jahr liegt nicht zwischen 2000 und 2100: $year" >&2
  exit 2
}
case $mode in
  --set) [ $# -eq 5 ] && [ -n "${5// /}" ] || usage ;;
  --release) [ $# -eq 4 ] || usage ;;
  *) usage ;;
esac

script_dir=$(cd "$(dirname "$0")" && pwd)
COMPOSE_DIR=${COMPOSE_DIR:-$(cd "$script_dir/../.." && pwd)}
COMPOSE_CMD=${COMPOSE_CMD:-docker compose}
DE_BACKEND_SERVICE=${DE_BACKEND_SERVICE:-de-backend}

# shellcheck disable=SC2086 # COMPOSE_CMD is a command with arguments on purpose.
(cd "$COMPOSE_DIR" && $COMPOSE_CMD exec -T "$DE_BACKEND_SERVICE" node dist/audit-hold.js "$@")
