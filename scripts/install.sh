#!/usr/bin/env bash
set -euo pipefail
umask 077

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RUNTIME="$HOME/Library/Application Support/AutoRPC"
AGENT="$HOME/Library/LaunchAgents/com.autorpc.detector.plist"
VENCORD="${1:-$HOME/Documents/Vencord}"
PLUGIN="$VENCORD/src/userplugins/gamePresence"
LABEL="com.autorpc.detector"
DOMAIN="gui/$(id -u)"

fail() {
    printf '\nError: %s\n' "$1" >&2
    exit 1
}

echo "GamePresence Installer"
echo "======================"

[[ "$(uname -s)" == "Darwin" ]] || fail "macOS is required."
[[ "$(id -u)" != "0" ]] || fail "Do not run as root."

for cmd in python3 node pnpm git launchctl plutil; do
    command -v "$cmd" >/dev/null 2>&1 || fail "$cmd is required."
done

node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 22 ? 0 : 1)' \
    || fail "Node.js 22 or newer is required."

[[ -f "$VENCORD/package.json" ]] || fail "Vencord checkout not found."
[[ -d "$VENCORD/src" ]] || fail "Invalid Vencord source checkout."
[[ -f "$ROOT/detector/detector.py" ]] || fail "Detector source missing."
[[ -f "$ROOT/vencord-plugin/index.tsx" ]] || fail "Plugin source missing."

echo "Vencord: $VENCORD"
echo "Runtime: $RUNTIME"

mkdir -p "$RUNTIME/logs"
mkdir -p "$HOME/Library/LaunchAgents"
mkdir -p "$VENCORD/src/userplugins"

chmod 700 "$RUNTIME" "$RUNTIME/logs"

BACKUP="$(mktemp -d "$RUNTIME/install-backup.XXXXXXXX")"

if [[ -d "$PLUGIN" ]]; then
    cp -R "$PLUGIN" "$BACKUP/gamePresence"
fi

if [[ -f "$RUNTIME/detector.py" ]]; then
    cp "$RUNTIME/detector.py" "$BACKUP/detector.py"
fi

if [[ -f "$AGENT" ]]; then
    cp "$AGENT" "$BACKUP/launchagent.plist"
fi

echo "Backup saved to: $BACKUP"

python3 "$ROOT/scripts/generate-launchagent.py" > "$BACKUP/new-agent.plist"
plutil -lint "$BACKUP/new-agent.plist"

echo "Installing plugin..."

mkdir -p "$PLUGIN"
cp -R "$ROOT/vencord-plugin/." "$PLUGIN/"

echo "Building Vencord..."

(
    cd "$VENCORD"
    pnpm install --frozen-lockfile
    pnpm test:ts
    pnpm build --dev
)

echo "Installing detector..."

launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true

install -m 600 "$ROOT/detector/detector.py" "$RUNTIME/detector.py"
install -m 600 "$BACKUP/new-agent.plist" "$AGENT"

for file in activity.json sessions.json artwork-cache.json; do
    if [[ -f "$RUNTIME/$file" ]]; then
        chmod 600 "$RUNTIME/$file"
    fi
done

touch "$RUNTIME/logs/output.log" "$RUNTIME/logs/error.log"
chmod 600 "$RUNTIME/logs/output.log" "$RUNTIME/logs/error.log"

launchctl bootstrap "$DOMAIN" "$AGENT"
launchctl kickstart -k "$DOMAIN/$LABEL"

echo
echo "GamePresence files installed and detector started."
echo "Backup: $BACKUP"
echo
echo "Quit Discord completely, then run:"
printf '  cd %q && pnpm inject\n' "$VENCORD"
echo
echo "Reopen Discord and enable GamePresence in Vencord settings."
