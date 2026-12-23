#!/usr/bin/env bash

set -Eeuo pipefail
umask 077

if [[ "$#" -ne 1 || "$1" != "--install-only" ]]; then
  echo '{"code":"EXPLICIT_INSTALL_ONLY_REQUIRED"}'
  exit 64
fi

SCRIPT_FILE="$(
  /usr/bin/realpath -e -- "${BASH_SOURCE[0]}"
)"

SCRIPT_DIR="${SCRIPT_FILE%/*}"
API_DIR="${SCRIPT_DIR%/*}"

SOURCE="$API_DIR/deploy/systemd/prisma-capture.service"

TARGET_DIR="$HOME/.config/systemd/user"
TARGET="$TARGET_DIR/prisma-capture.service"

test -f "$SOURCE"
test ! -L "$SOURCE"

if systemctl --user is-active \
  --quiet prisma-capture.service; then
  echo '{"code":"SERVICE_ALREADY_ACTIVE"}'
  exit 75
fi

if systemctl --user is-enabled \
  --quiet prisma-capture.service; then
  echo '{"code":"SERVICE_ALREADY_ENABLED"}'
  exit 75
fi

mkdir -p -- "$TARGET_DIR"

test ! -L "$TARGET_DIR"
test ! -L "$TARGET"

if [[ -e "$TARGET" ]]; then
  if ! cmp -s "$SOURCE" "$TARGET"; then
    echo '{"code":"EXISTING_UNIT_DIFFERS"}'
    exit 78
  fi
fi

systemd-analyze --user verify "$SOURCE"

install -m 0644 "$SOURCE" "$TARGET"

systemctl --user daemon-reload

cmp -s "$SOURCE" "$TARGET"

systemctl --user show prisma-capture.service \
  -p LoadState \
  -p ActiveState \
  -p UnitFileState \
  -p FragmentPath \
  -p Restart \
  -p RestartUSec \
  -p TimeoutStopUSec \
  -p RestartPreventExitStatus \
  -p MemoryMax

echo '{"code":"INSTALLED","started":false,"enabled":false}'
