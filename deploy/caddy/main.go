// Caddy of the proxy (docker-compose.proxy.yml) with one module more than the official build: the rate limiter
// github.com/mholt/caddy-ratelimit for the MRE sign-in (VC-X-130, docs/architecture/api-design.md §93B; Entscheidung
// des Projektinhabers, 2026-12-26, Frage 4). go.mod and go.sum pin Caddy and the module by version and checksum, so
// Dependabot and Dependency Review see both. Built by deploy/caddy/Dockerfile, never pushed to a registry.
package main

import (
	caddycmd "github.com/caddyserver/caddy/v2/cmd"

	// Caddy's standard modules, as in the official image.
	_ "github.com/caddyserver/caddy/v2/modules/standard"

	// http.handlers.rate_limit
	_ "github.com/mholt/caddy-ratelimit"
)

func main() {
	caddycmd.Main()
}
