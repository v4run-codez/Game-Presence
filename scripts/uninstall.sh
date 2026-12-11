#!/usr/bin/env bash
set -euo pipefail
umask 077

RUNTIME="$HOME/Library/Application Support/AutoRPC"
AGENT="$HOME/Library/LaunchAgents/com.autorpc.detector.plist"
VENCORD="${1:-$HOME/Documents/Vencord}"
PLUGIN="$VENCORD/src/userplugins/gamePresence"
DOMAIN="gui/$(id -u)"

echo "GamePresence Uninstaller"
echo "========================"

[[ "$(uname -s)" == "Darwin" ]] || exit 1
[[ "$(id -u)" != "0" ]] || exit 1
[[ -f "$VENCORD/package.json" ]] || {
    echo "Vencord checkout not found."
    exit 1
}

echo "Plugin: $PLUGIN"
echo "User data and backups will be preserved."

read -r -p "Continue uninstalling? [y/N] " answer

case "$answer" in
    y|Y|yes|YES) ;;
    *) echo "Cancelled."; exit 0 ;;
esac

mkdir -p "$RUNTIME"
chmod 700 "$RUNTIME"

BACKUP="$(mktemp -d "$RUNTIME/uninstall-backup.XXXXXXXX")"

launchctl bootout "$DOMAIN/com.autorpc.detector" 2>/dev/null || true

if [[ -f "$AGENT" ]]; then
    mv "$AGENT" "$BACKUP/launchagent.plist"
fi

if [[ -d "$PLUGIN" ]]; then
    mv "$PLUGIN" "$BACKUP/gamePresence"
fi

if [[ -f "$RUNTIME/detector.py" ]]; then
    mv "$RUNTIME/detector.py" "$BACKUP/detector.py"
fi

echo "Rebuilding Vencord..."

(
    cd "$VENCORD"
    pnpm build --dev
)

echo
echo "GamePresence removed from the source checkout."
echo "Backup: $BACKUP"
echo "Your runtime data has been preserved."
echo
echo "Quit Discord completely, then run:"
printf '  cd %q && pnpm inject\n' "$VENCORD"
echo "Reopen Discord to complete removal."
