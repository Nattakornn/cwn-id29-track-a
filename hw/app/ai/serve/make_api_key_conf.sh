#!/usr/bin/env bash
set -euo pipefail
set +x
usage="Usage: ${0##*/} [--dry-run] (reads AI_API_KEY from environment)"
case "${1:-}" in
    -h|--help) echo "$usage"; exit 0 ;;
    --dry-run) echo 'Would write /etc/nginx/hw_api_key.conf (0600) from AI_API_KEY'; exit 0 ;;
    '') ;;
    *) echo "$usage" >&2; exit 2 ;;
esac
# Bearer token alphabet excludes NGINX quotes, expansions and line breaks.
export LC_ALL=C
if [[ ! ${AI_API_KEY:-} =~ ^[a-zA-Z0-9._~+/-]+=*$ ]]; then
    echo 'Set AI_API_KEY to a nonempty Bearer token (e.g. random hex)' >&2
    exit 1
fi
umask 077
tmp=$(mktemp /etc/nginx/.hw_api_key.XXXXXX)
trap 'rm -f -- "$tmp"' EXIT
# shellcheck disable=SC2016  # $ai_key is the literal NGINX variable.
printf 'set $ai_key "%s";\n' "$AI_API_KEY" >"$tmp"
mv -f -- "$tmp" /etc/nginx/hw_api_key.conf
