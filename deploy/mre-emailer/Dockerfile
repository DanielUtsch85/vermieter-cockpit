# MRE emailer whose switch ALLOW_SENDING_EMAILS works (api-design.md §37.12 rule 1, VC-X-100 code PR (2);
# docs/development/betrieb.md §9.4, §11.10; Entscheidung des Projektinhabers, 2026-12-14: „(2) Emailer-Overlay mit
# Gate-Fall“). At 479d0ad the emailer sends whenever NODE_ENV is production, and its image sets NODE_ENV production
# itself, so ALLOW_SENDING_EMAILS: 'false' in docker-compose.yml switched nothing off. vcx100-sending-switch.patch makes
# ALLOW_SENDING_EMAILS the only switch: e-mails leave only when it is exactly 'true'.
#
# Built like deploy/mre-tenantapi: the base is the pinned MRE image itself (same commit and digest as the other MRE images
# of docker-compose.yml, checked by .github/scripts/image-pin-check.sh). Nothing is installed or built: only the file of
# the patch is replaced. The image is distroless (no shell, no sha256sum), so the checksum line runs the image's own node.
# Built by docker compose, never pushed to a registry.
#
# .github/scripts/mre-overlay-check.sh pins this file as a whole: only this FROM, the checksum line and one same-path
# COPY per file of the patch are allowed; any other instruction makes CI red.
#
# The overlays are our own changes against the MIT-licensed base 479d0ad, written here and not taken from MRE 1.x (which
# is under another licence; owner decision 2026-12-10, betrieb.md §11.7). The overlay stays as long as 479d0ad is the
# base (VC-X-06: MRE 1.x is excluded). Rollback point: the plain pinned image (betrieb.md §11.10), with which sending is
# on again whenever a Realm has a mail account.
FROM ghcr.io/microrealestate/microrealestate/emailer:479d0ad703436071b64dfdf4e48321c121d8efb5@sha256:00df04b1171b44226e2ea03c0fe373e4a819fc09a5859a40edcf274d6a930a63

# The patched file fits exactly this original: the build fails if the base image holds anything else there.
RUN --mount=type=bind,source=originals.sha256,target=/tmp/originals.sha256 ["/nodejs/bin/node", "-e", "const fs = require('fs'), crypto = require('crypto'); let bad = 0; for (const line of fs.readFileSync('/tmp/originals.sha256', 'utf8').split(String.fromCharCode(10)).filter(Boolean)) { const [sum, file] = line.split(' ').filter(Boolean); const ok = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex') === sum; console.log(file + ': ' + (ok ? 'OK' : 'FAILED')); if (!ok) bad = 1; } process.exit(bad);"]

# Owner and mode as in the base image (root, 0644).
COPY --chown=0:0 --chmod=0644 services/emailer/src/index.js services/emailer/src/index.js
