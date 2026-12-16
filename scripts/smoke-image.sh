#!/bin/sh
# Starts the TTL editor image, checks what it serves, and checks that it refuses
# to start without BACKEND_URL. Run by the image workflow against the local image
# and again against the pushed one.
#
# Usage: smoke-image.sh <image-ref> <expected-sha>
# Env:   SMOKE_TIMEOUT  seconds to wait for the first answer (default 30)
# Needs: docker and curl on PATH. Containers ttl-editor-smoke and
#        ttl-editor-smoke-nobackend are always removed.
# Exit:  0 all checks pass; 1 a check failed; 2 bad usage.
set -u
# Git Bash on Windows rewrites container paths such as /app/dist passed to docker; a no-op elsewhere.
export MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL='*'

[ "$#" -eq 2 ] || {
  echo "usage: $0 <image-ref> <expected-sha>" >&2
  exit 2
}
image=$1
expected=$2
timeout=${SMOKE_TIMEOUT:-30}
case $timeout in '' | *[!0-9]*)
  echo "usage: SMOKE_TIMEOUT must be a number of seconds" >&2
  exit 2
  ;;
esac

name=ttl-editor-smoke
name2=ttl-editor-smoke-nobackend
base=http://127.0.0.1:18080
trap 'docker rm -f "$name" "$name2" >/dev/null 2>&1' EXIT
trap 'exit 1' INT TERM HUP

failed=0
fail() {
  echo "FAIL: $1" >&2
  failed=1
}
status() { curl -s -o /dev/null -w '%{http_code}' --max-time 5 "$base$1"; }

docker rm -f "$name" "$name2" >/dev/null 2>&1
docker run -d --name "$name" -p 127.0.0.1:18080:8080 \
  -e BACKEND_URL=https://backend.smoke.invalid \
  -e KEYCLOAK_URL=https://keycloak.smoke.invalid \
  -e OPERATON_URL=https://operaton.smoke.invalid \
  "$image" >/dev/null || exit 1

deadline=$(($(date +%s) + timeout))
body=
while :; do
  if body=$(curl -sf --max-time 5 "$base/"); then
    break
  fi
  body=
  [ "$(date +%s)" -lt "$deadline" ] || break
  sleep 1
done
if [ -z "$body" ]; then
  echo "FAIL: no answer from / within ${timeout}s" >&2
  docker logs "$name" >&2
  exit 1
fi

curl -sf --max-time 5 "$base/config.js" | grep -q '"backendUrl":"https://backend.smoke.invalid"' ||
  fail '/config.js does not hold the backendUrl that was passed in'

for path in / /some/route; do
  code=$(status "$path")
  [ "$code" = 200 ] || fail "$path answered $code, expected 200"
  curl -s --max-time 5 "$base$path" | grep -q '<div id="root">' ||
    fail "$path does not contain <div id=\"root\">"
done

code=$(status /assets/does-not-exist.js)
[ "$code" = 404 ] || fail "/assets/does-not-exist.js answered $code, expected 404"

for path in /auth-callback.html /silent-check-sso.html; do
  code=$(status "$path")
  [ "$code" = 200 ] || fail "$path answered $code, expected 200"
done

docker exec "$name" grep -rl "$expected" /app/dist/assets >/dev/null ||
  fail "the build id $expected is not in /app/dist/assets"

# Without BACKEND_URL the container must refuse to start, naming the setting.
docker run -d --name "$name2" "$image" >/dev/null || fail 'could not start the image without BACKEND_URL'
deadline=$(($(date +%s) + 15))
while [ "$(docker inspect -f '{{.State.Running}}' "$name2" 2>/dev/null)" = true ] &&
  [ "$(date +%s)" -lt "$deadline" ]; do
  sleep 1
done
if [ "$(docker inspect -f '{{.State.Running}}' "$name2" 2>/dev/null)" = true ]; then
  fail 'the image kept running without BACKEND_URL'
else
  [ "$(docker inspect -f '{{.State.ExitCode}}' "$name2")" != 0 ] || fail 'the image exited 0 without BACKEND_URL'
  docker logs "$name2" 2>&1 | grep -q BACKEND_URL || fail 'the log does not name BACKEND_URL'
fi

[ "$failed" = 0 ] || exit 1
echo ok
