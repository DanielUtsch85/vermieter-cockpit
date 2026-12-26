#!/usr/bin/env bash
# The healthcheck of the pdfgenerator (api-design §93C, VC-X-95; Entscheidung des Projektinhabers, 2026-12-26), from
# outside, against the stack that `docker compose up --wait` started. Tests 1 to 3 of §93C:
#   - test 1: the pdfgenerator is healthy, and a browser process with --headless runs in it;
#   - test 3: the check writes nothing: the two volumes hold the same files before and after several checks;
#   - test 2 (question 6): a second container of the service, started by `docker compose run` with a CHROMIUM_BIN that
#     does not exist, turns unhealthy within the start period plus the retries and never healthy, while its /health
#     still answers; its log names the failed start. It is removed at the end, also on failure.
# Runs right after the stack starts, before any gate generates a PDF.
set -euo pipefail

fail() {
  echo "pdf health gate: $*" >&2
  docker compose logs --no-color --tail=50 pdfgenerator >&2 || true
  exit 1
}
health() { docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{end}}' "$1"; }
files() { docker compose exec -T pdfgenerator ls -lAR /usr/app/services/pdfgenerator/uploads /usr/app/services/pdfgenerator/pdf_documents; }

# Test 1: healthy, and the browser process the service launched runs.
main=$(docker compose ps -q pdfgenerator)
[ -n "$main" ] || fail "no pdfgenerator container"
status=$(health "$main")
[ "$status" = healthy ] || fail "pdfgenerator health is \"$status\", expected healthy"
docker compose exec -T pdfgenerator node -e '
  const fs = require("fs");
  const found = fs.readdirSync("/proc").filter((p) => !/[^0-9]/.test(p) && p !== String(process.pid)).some((p) => {
    try {
      const a = fs.readFileSync("/proc/" + p + "/cmdline", "utf8").split(String.fromCharCode(0));
      return a.some((x) => x.includes("chromium")) && a.some((x) => x.startsWith("--headless"));
    } catch { return false; }
  });
  process.exit(found ? 0 : 1);' || fail "no browser process with --headless in the pdfgenerator"
echo "ok: pdfgenerator healthy, its browser process runs"

# Test 3: several checks (interval 5 s) write nothing into the volumes.
before=$(files)
sleep 16
after=$(files)
[ "$before" = "$after" ] || fail "the volumes changed while only the healthcheck ran: $(diff <(echo "$before") <(echo "$after") || true)"
echo "ok: the healthcheck wrote nothing into the two volumes"

# Test 2: without a browser the service turns unhealthy, never healthy.
probe=$(docker compose run -d --no-deps -e CHROMIUM_BIN=/nonexistent/chromium pdfgenerator)
trap 'docker rm -f "$probe" >/dev/null 2>&1 || true' EXIT
# Start period 10 s plus 30 retries of 5 s (each at most 3 s) is about 160 s; 300 s leaves room on a slow runner.
deadline=$((SECONDS + 300))
while :; do
  status=$(health "$probe")
  case $status in
    unhealthy) break ;;
    healthy) fail "the container without a browser turned healthy" ;;
  esac
  [ "$SECONDS" -lt "$deadline" ] || fail "the container without a browser is still \"$status\" after 300 s"
  sleep 5
done
docker exec "$probe" node -e 'fetch("http://127.0.0.1:8300/health").then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))' \
  || fail "the /health of the container without a browser does not answer, so the browser part of the check is not proven"
# The probe's whole log is read first and grep reads it from a variable: `docker logs … | grep -q` under pipefail is
# false whenever grep stops at the match and docker logs is still writing (SIGPIPE, status 141). The probe writes on
# with each failed check for about 160 s, so that pipe was false at random although the line was there. On failure the
# gate prints the probe's own log, not only the main container's.
probe_log=$(docker logs "$probe" 2>&1 || true)
if ! grep -qF 'something went wrong when starting chromium' <<<"$probe_log"; then
  echo "pdf health gate: log of the container without a browser:" >&2
  tail -n 80 <<<"$probe_log" >&2
  fail "the log of the container without a browser does not name the failed start"
fi
echo "ok: without a browser the pdfgenerator turns unhealthy (its /health answers, its log names the failed start)"
