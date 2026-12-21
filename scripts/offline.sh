#!/usr/bin/env bash
set -euo pipefail
# GitHub-hosted Linux runners. The only interface available to tests is loopback.
exec sudo unshare --net -- bash -eu -c '
  ip link set lo up
  exec runuser -u "$1" -- env PATH="$2" HOME="$3" CI=true "${@:4}"
' _ "$USER" "$PATH" "$HOME" "$@"
