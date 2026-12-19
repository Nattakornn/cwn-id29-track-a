#!/bin/sh
# Docker image uses Alpine ash (wait -n). Compose restarts both services if either exits.
set -eu
cd "$(dirname "$0")/.."
mkdir -p "${UPLOAD_DIR:-/data/uploads}"
node --import tsx db/migrate.ts

node --import tsx dispatcher/index.ts &
dispatcher=$!
node_modules/.bin/next start -H "${HOSTNAME:-0.0.0.0}" -p "${PORT:-3430}" &
web=$!

shutdown() {
  trap '' TERM INT
  kill -TERM "$web" "$dispatcher" 2>/dev/null || true
  wait "$web" 2>/dev/null || true
  wait "$dispatcher" 2>/dev/null || true
}
trap 'shutdown; exit 0' TERM INT
code=0
wait -n || code=$?
echo "[start] service exited ($code), stopping container" >&2
shutdown
exit "$code"
