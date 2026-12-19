# Shared Bash functions, sourced from the ai/serve directory.
server="$PWD/server.py"
run_dir="${HW_ROOT:-/root/hw}/run/serve"
log_dir="${HW_ROOT:-/root/hw}/results/serving"
python_bin="${PYTHON:-python3}"
gpu0=(8101 8102 8103 8104)
gpu1=(8201 8202 8203 8204)

select_ports() {
    local mode=$1 usage="Usage: ${0##*/} [--dry-run]"
    shift
    dry_run=0
    ports=(8101)
    if [[ $mode == c3 || $mode == stop ]]; then
        ports=("${gpu0[@]}" "${gpu1[@]}")
        usage+=" [--gpu1]"
    fi
    for arg in "$@"; do
        case "$arg" in
            --help|-h) echo "$usage"; exit 0 ;;
            --dry-run) dry_run=1 ;;
            --gpu1)
                [[ $mode == c3 || $mode == stop ]] || { echo "$usage" >&2; exit 2; }
                ports=("${gpu1[@]}") ;;
            *) echo "$usage" >&2; exit 2 ;;
        esac
    done
}

lock_workers() {
    mkdir -p "$run_dir"
    exec 9>"$run_dir/workers.lock"
    flock -n 9 || { echo 'Another worker operation is in progress' >&2; exit 1; }
}

# Check both command and port before trusting a PID from an earlier invocation.
owns_worker() {
    local pid=$1 port=$2
    [[ $pid =~ ^[1-9][0-9]*$ && -r /proc/$pid/cmdline ]] &&
        grep -Fzxq -- "$server" "/proc/$pid/cmdline" 2>/dev/null &&
        grep -Fzxq -- "PORT=$port" "/proc/$pid/environ" 2>/dev/null
}

stop_workers() {
    local port file pid deadline
    for port in "$@"; do
        file="$run_dir/server_$port.pid"
        [[ -s $file ]] || continue
        pid=$(<"$file")
        if owns_worker "$pid" "$port"; then
            kill -TERM "$pid" || true
        fi
    done
    deadline=$((SECONDS + 10))
    for port in "$@"; do
        file="$run_dir/server_$port.pid"
        [[ -s $file ]] || continue
        pid=$(<"$file")
        while owns_worker "$pid" "$port"; do
            if (( SECONDS >= deadline )); then
                kill -KILL "$pid" || true
                break
            fi
            sleep 0.1
        done
        rm -f -- "$file"
    done
}

start_workers() {
    select_ports "$@"
    local port gpu log file pid deadline timeout=${HEALTH_TIMEOUT:-300}
    if (( dry_run )); then
        for port in "${ports[@]}"; do
            CUDA_VISIBLE_DEVICES=$((port / 100 - 81)) PORT=$port "$python_bin" "$server" --dry-run
            echo "log=$log_dir/server_$port.log wait=http://127.0.0.1:$port/health"
        done
        return
    fi
    [[ $timeout =~ ^[1-9][0-9]*$ ]] || { echo 'Invalid HEALTH_TIMEOUT' >&2; exit 2; }
    command -v curl >/dev/null
    unset AI_API_KEY  # Authentication ends at NGINX.
    lock_workers
    mkdir -p "$log_dir"
    # Refuse an occupied port before its old /health could be mistaken for ours.
    "$python_bin" -c '
import socket, sys
for port in sys.argv[1:]:
    with socket.socket() as sock:
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        sock.bind(("127.0.0.1", int(port)))
' "${ports[@]}" || { echo 'Check ports and run stop_all.sh before switching' >&2; exit 1; }

    started=()
    trap 'stop_workers "${started[@]}"' EXIT
    trap 'exit 1' HUP INT TERM
    for port in "${ports[@]}"; do
        gpu=$((port / 100 - 81))
        log="$log_dir/server_$port.log"
        file="$run_dir/server_$port.pid"
        CUDA_VISIBLE_DEVICES=$gpu PORT=$port MAX_BATCH=$MAX_BATCH MAX_WAIT_MS=$MAX_WAIT_MS \
            nohup "$python_bin" -u "$server" </dev/null >>"$log" 2>&1 9>&- &
        echo "$!" >"$file"
        started+=("$port")
    done

    deadline=$((SECONDS + timeout))
    while true; do
        local ready=0
        for port in "${ports[@]}"; do
            pid=$(<"$run_dir/server_$port.pid")
            if ! kill -0 "$pid" 2>/dev/null || (( SECONDS >= deadline )); then
                echo "Worker exited or timed out. See $log_dir/server_$port.log" >&2
                exit 1
            fi
            if curl --noproxy '*' -fs --max-time 2 "http://127.0.0.1:$port/health" >/dev/null; then
                ((ready+=1))
            fi
        done
        (( ready == ${#ports[@]} )) && break
        sleep 1
    done
    trap - EXIT HUP INT TERM
    echo "Healthy ports: ${ports[*]}"
}
