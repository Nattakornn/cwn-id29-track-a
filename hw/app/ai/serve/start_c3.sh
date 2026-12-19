#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "$0")"
# shellcheck source=workers.sh
source ./workers.sh
MAX_BATCH=32 MAX_WAIT_MS=5 start_workers c3 "$@"
