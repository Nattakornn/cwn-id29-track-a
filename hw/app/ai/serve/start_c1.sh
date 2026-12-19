#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "$0")"
# shellcheck source=workers.sh
source ./workers.sh
MAX_BATCH=1 MAX_WAIT_MS=0 start_workers c1 "$@"
