#!/usr/bin/env bash

set -Eeuo pipefail
umask 077

MODE="${1:-}"

case "$MODE" in
  --check|--once|--watch|--inspect|--apply) ;;
  *)
    echo '{"code":"EXPLICIT_MODE_REQUIRED"}'
    exit 64
    ;;
esac

test "$#" -eq 1

STATE="$HOME/.local/state/prisma-capture"

mkdir -p -- "$STATE"

if [[ -L "$STATE" || ! -d "$STATE" ]]; then
  echo '{"code":"UNSAFE_STATE_DIRECTORY"}'
  exit 78
fi

if [[ "$(stat -c '%u:%a' "$STATE")" != "$(id -u):700" ]]; then
  echo '{"code":"UNSAFE_STATE_DIRECTORY"}'
  exit 78
fi

LOCK="$STATE/scheduler.lock"

if [[ -L "$LOCK" ]]; then
  echo '{"code":"UNSAFE_LOCK_FILE"}'
  exit 78
fi

exec 9>>"$LOCK"

if ! flock -n 9; then
  echo '{"code":"SCHEDULER_ALREADY_RUNNING"}'
  exit 75
fi

export PRISMA_CAPTURE_LOCKED=1

SCRIPT_FILE="$(
  /usr/bin/realpath -e -- "${BASH_SOURCE[0]}"
)"

SCRIPT_DIR="${SCRIPT_FILE%/*}"

case "$MODE" in
  --inspect|--apply)
    ENTRY="$SCRIPT_DIR/prisma-capture-recovery.mjs"
    ;;
  *)
    ENTRY="$SCRIPT_DIR/prisma-capture.mjs"
    ;;
esac

if [[ "$ENTRY" != /* || ! -f "$ENTRY" ]]; then
  echo '{"code":"INVALID_ENTRYPOINT"}'
  exit 78
fi

NODE="$(type -P node)"

if [[ -z "$NODE" || ! -x "$NODE" ]]; then
  echo '{"code":"NODE_UNAVAILABLE"}'
  exit 78
fi

exec "$NODE" \
  --experimental-transform-types \
  "$ENTRY" \
  "$MODE"
