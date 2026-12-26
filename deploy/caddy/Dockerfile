# Caddy of the proxy with the rate-limit module (VC-X-130, docs/architecture/api-design.md §93B rule 1; Entscheidung des
# Projektinhabers, 2026-12-26, Frage 4). docker-compose.proxy.yml builds it (`build: deploy/caddy`); it is never pushed
# to a registry. Both stages are pinned by digest (VC-X-09). .github/scripts/image-pin-check.sh requires the builder of
# the same Caddy version as the final stage and as github.com/caddyserver/caddy/v2 in go.mod, and the final stage equal
# to the Caddy of webapps/cockpit/Dockerfile (one Caddy, betrieb.md §11.4).

# The official builder of the same Caddy release (Go toolchain local, GOTOOLCHAIN=local: no toolchain download).
FROM caddy:2.11.9-builder@sha256:409a9e515de42fb07fda78ac23b0c37f75d6a039858c399cad3de5c1c97eeeeb AS build
WORKDIR /src
COPY go.mod go.sum ./
# -mod=readonly (the default): the build fails instead of changing go.mod or go.sum; every module is checked against go.sum.
RUN go mod download && go mod verify
COPY main.go ./
RUN CGO_ENABLED=0 go build -trimpath -ldflags '-s -w' -o /out/caddy . && /out/caddy list-modules | grep -qx 'http.handlers.rate_limit'

# The same image as before VC-X-130, with only the binary replaced; its user, paths and volumes stay as they are.
FROM caddy:2.11.9@sha256:ba5419d52b77fc3e52d78418342ed27f009d9d36dbae790d12a5dfbbde1b4ab7
COPY --from=build /out/caddy /usr/bin/caddy
