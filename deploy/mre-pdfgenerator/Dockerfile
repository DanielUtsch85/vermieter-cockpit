# MRE pdfgenerator with the realm fix backported (issue #396, backlog VC-X-82), the Realm checks of issue #398 for
# tenant sessions, templates, documents and uploads (realm-398.patch) and the input checks of the PDF route (VC-X-93,
# vcx93-pdf-route.patch) (docs/development/betrieb.md §11.7;
# Entscheidung des Projektinhabers, 2026-11-17: „Overlay-Backport: Eigenes kleines Image in unserem Repo: FROM dem
# gepinnten pdfgenerator-Image per Digest, darüber nur die gepatchten Dateien …“).
#
# The base is the pinned MRE image itself (same commit and digest as the other MRE images of docker-compose.yml, checked
# by .github/scripts/image-pin-check.sh). Nothing is installed or built: only the files of the *.patch files are
# replaced, everything else of the image (node, chromium, node_modules, templates, user 1000,
# WORKDIR /usr/app, CMD) stays as it is. Built by docker compose like de-backend, never pushed to a registry.
#
# .github/scripts/mre-overlay-check.sh pins this file as a whole: only this FROM, the checksum line and one same-path
# COPY per file of the patches are allowed; any other instruction makes CI red.
#
# The overlays are our own changes against the MIT-licensed base 479d0ad, written here and not taken from MRE 1.x (which
# is under another licence; owner decision 2026-12-10, betrieb.md §11.7); an upstream issue is named only as the place
# a problem was found. The overlay stays as long as 479d0ad is the base (VC-X-06: MRE 1.x is excluded). Rollback point:
# the plain pinned image (betrieb.md §11.7).
FROM ghcr.io/microrealestate/microrealestate/pdfgenerator:479d0ad703436071b64dfdf4e48321c121d8efb5@sha256:05e614a8b5c534cae360e20df59e93a99a80afb0fb6afef127db388c08ef1c15

# The patched files fit exactly these originals: the build fails if the base image holds anything else there.
RUN --mount=type=bind,source=originals.sha256,target=/tmp/originals.sha256 sha256sum -c /tmp/originals.sha256

# Owner and mode as in the base image (data/ belongs to 1000, src/ to root; all files 0644).
COPY --chown=1000:0 --chmod=0644 services/pdfgenerator/data/index.js services/pdfgenerator/data/index.js
COPY --chown=0:0 --chmod=0644 services/pdfgenerator/src/engine/chromeheadless.js services/pdfgenerator/src/engine/chromeheadless.js
COPY --chown=0:0 --chmod=0644 services/pdfgenerator/src/routes/documents.js services/pdfgenerator/src/routes/documents.js
COPY --chown=0:0 --chmod=0644 services/pdfgenerator/src/routes/index.js services/pdfgenerator/src/routes/index.js
COPY --chown=0:0 --chmod=0644 services/pdfgenerator/src/routes/templates.js services/pdfgenerator/src/routes/templates.js
