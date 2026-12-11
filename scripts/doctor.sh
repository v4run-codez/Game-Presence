#!/usr/bin/env bash
set -u

RUNTIME="$HOME/Library/Application Support/AutoRPC"
VENCORD="${1:-$HOME/Documents/Vencord}"

echo "GamePresence Diagnostics"
echo "========================"
echo

echo "[System]"
sw_vers
echo "Architecture: $(uname -m)"

echo
echo "[Dependencies]"
for cmd in python3 node pnpm git; do
    if command -v "$cmd" >/dev/null 2>&1; then
        echo "$cmd: $(command -v "$cmd")"
    else
        echo "$cmd: MISSING"
    fi
done

echo
echo "[CrossOver]"
for app in "CrossOver" "CrossOver Preview"; do
    if [[ -d "/Applications/$app.app" ]]; then
        echo "$app: Found"
    else
        echo "$app: Not found in /Applications"
    fi
done

echo
echo "[Detector service]"
if launchctl print "gui/$(id -u)/com.autorpc.detector" >/dev/null 2>&1; then
    echo "LaunchAgent: Loaded"
else
    echo "LaunchAgent: Not loaded"
fi

echo
echo "[Runtime files]"
for file in activity.json sessions.json artwork-cache.json; do
    if [[ -f "$RUNTIME/$file" ]]; then
        echo "$file: $(stat -f '%Sp' "$RUNTIME/$file")"
    else
        echo "$file: Missing"
    fi
done

echo
echo "[Vencord]"
if [[ -d "$VENCORD/src/userplugins/gamePresence" ]]; then
    echo "GamePresence source: Found"
else
    echo "GamePresence source: Missing"
fi

if [[ -d "$VENCORD/.git" ]]; then
    echo "Revision: $(git -C "$VENCORD" rev-parse --short HEAD)"
fi

echo
echo "Diagnostics complete."
