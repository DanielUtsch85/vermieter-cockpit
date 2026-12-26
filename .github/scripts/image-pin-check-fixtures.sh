#!/usr/bin/env bash
# VC-X-130 (docs/architecture/api-design.md §93B test 2): image-pin-check.sh passes on this checkout and fails on each
# fixture that breaks one rule of the proxy's own Caddy image (deploy/caddy). Each fixture is a copy of the tracked
# files with one change; the check runs in that copy and must exit non-zero with the expected message. Reads only the
# repository files; needs no docker and no network.
set -euo pipefail

root=$PWD
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
fail=0

copy() { # dir: the tracked files of the checkout, as they are in the working tree
  mkdir -p "$1"
  git -C "$root" ls-files -z | tar --null -C "$root" -T - -cf - | tar -C "$1" -xf -
}

copy "$work/base"
(cd "$work/base" && "$root/.github/scripts/image-pin-check.sh" >/dev/null) || {
  echo "image-pin-check.sh fails on the unchanged checkout" >&2
  exit 1
}

case_fails() { # name expected-message sed-expression file
  local dir="$work/$1" out
  cp -a "$work/base" "$dir"
  sed -i -E "$3" "$dir/$4"
  if cmp -s "$work/base/$4" "$dir/$4"; then
    echo "fixture $1: the change did not apply to $4" >&2
    fail=1
    return
  fi
  if out=$(cd "$dir" && "$root/.github/scripts/image-pin-check.sh" 2>&1); then
    echo "fixture $1: image-pin-check.sh passed, it must fail" >&2
    fail=1
  elif ! grep -qF "$2" <<<"$out"; then
    echo "fixture $1: image-pin-check.sh failed without '$2':" >&2
    echo "$out" >&2
    fail=1
  else
    echo "fixture $1: fails as expected"
  fi
}

# The builder stage without its digest (§93B mutation 10).
case_fails builder-unpinned 'base image not pinned by digest' \
  's/^(FROM caddy:[0-9.]+-builder)@sha256:[0-9a-f]{64}/\1/' deploy/caddy/Dockerfile
# The builder of another Caddy release than the final stage.
case_fails builder-version 'must be caddy:' \
  's/^(FROM caddy:)[0-9.]+(-builder@)/\12.11.8\2/' deploy/caddy/Dockerfile
# The final stage another image than the Caddy of webapps/cockpit/Dockerfile.
case_fails final-differs 'caddy image differs' \
  's/^(FROM caddy:[0-9.]+@sha256:)[0-9a-f]{64}$/\1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/' deploy/caddy/Dockerfile
# go.mod compiling another Caddy release than the image's.
case_fails gomod-version 'deploy/caddy/go.mod builds' \
  's/^(\s*github\.com\/caddyserver\/caddy\/v2 )v[0-9.]+$/\1v2.11.8/' deploy/caddy/go.mod

[ "$fail" = 0 ] || exit 1
echo "image-pin-check.sh fixtures for deploy/caddy: OK"
