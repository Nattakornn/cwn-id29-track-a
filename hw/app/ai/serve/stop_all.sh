#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "$0")"
# shellcheck source=workers.sh
source ./workers.sh
select_ports stop "$@"
if (( dry_run )); then
    printf 'Stop managed server on port %s\n' "${ports[@]}"
    exit 0
fi
lock_workers
stop_workers "${ports[@]}"
