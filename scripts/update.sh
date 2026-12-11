#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

echo "GamePresence Updater"
echo "===================="

echo "Installing the version from your local repository..."

exec bash "$ROOT/scripts/install.sh" "$@"
