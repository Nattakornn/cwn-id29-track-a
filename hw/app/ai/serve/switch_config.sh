#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "$0")"
usage="Usage: ${0##*/} <c1|c2|c3> [--dry-run]"
case "${1:-}" in
    c1|c2) conf="nginx_$1.conf" ;;
    c3) conf=nginx.conf ;;
    -h|--help) echo "$usage"; exit 0 ;;
    *) echo "$usage" >&2; exit 2 ;;
esac
dest=/etc/nginx/conf.d/coolercheck.conf
results=/root/hw/results/serving
if [[ $# == 2 && $2 == --dry-run ]]; then
    echo "Install $conf as $dest, nginx -t, nginx -s reload (or start), save $results/$conf"
    exit 0
fi
[[ $# == 1 ]] || { echo "$usage" >&2; exit 2; }
[[ -s /etc/nginx/hw_api_key.conf ]] || { echo 'Run make_api_key_conf.sh first' >&2; exit 1; }
mkdir -p "$results"
tmp=$(mktemp -d /etc/nginx/conf.d/.coolercheck.XXXXXX)
trap 'rm -rf -- "$tmp"' EXIT
if [[ -f $dest ]]; then cp -p "$dest" "$tmp/previous"; fi
install -m 644 "$conf" "$tmp/new"
mv -f "$tmp/new" "$dest"

apply_nginx() {
    nginx -t || return 1
    if [[ -s /run/nginx.pid ]] && kill -0 "$(< /run/nginx.pid)" 2>/dev/null; then
        nginx -s reload
    else
        nginx
    fi
}
if ! apply_nginx; then
    if [[ -f $tmp/previous ]]; then
        mv -f "$tmp/previous" "$dest"
    else
        rm -f "$dest"
    fi
    exit 1
fi
install -m 644 "$conf" "$results/$conf"
echo "Applied $conf on :8080"
