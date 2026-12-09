import subprocess
import os
import time
import json
import re
from concurrent.futures import ThreadPoolExecutor

WINE = next(
    (
        path for path in [
            "/Applications/CrossOver.app/Contents/SharedSupport/CrossOver/bin/wine",
            "/Applications/CrossOver Preview.app/Contents/SharedSupport/CrossOver/bin/wine"
        ]
        if os.path.isfile(path)
    ),
    None
)

if WINE is None:
    raise SystemExit("CrossOver installation not found.")
BOTTLES = os.path.expanduser("~/Library/Application Support/CrossOver/Bottles")
OUTPUT = os.path.expanduser("~/Library/Application Support/AutoRPC/activity.json")

IGNORED = {
    "winewrapper.exe",
    "services.exe",
    "winedevice.exe",
    "plugplay.exe",
    "svchost.exe",
    "explorer.exe",
    "rpcss.exe",
    "conhost.exe",
    "lsass.exe",
    "wmic.exe",
    "tasklist.exe",
    "crashpad_handler.exe"
}

def scan_bottle(bottle):
    processes = []

    try:
        result = subprocess.run(
            [WINE, "--bottle", bottle, "wmic", "process",
             "get", "Name,ProcessId,ExecutablePath"],
            capture_output=True,
            text=True,
            timeout=20
        )

        for line in result.stdout.splitlines():
            match = re.match(
                r"^\s*(.+?\.exe)\s+(.+?\.exe)\s+(\d+)\s*$",
                line,
                re.IGNORECASE
            )

            if not match:
                continue

            path, name, pid = match.groups()
            exe = name.lower()

            if exe in IGNORED:
                continue

            if exe.startswith("unitycrashhandler"):
                continue

            if "\\windows\\" in path.lower():
                continue

            processes.append({
                "executable": name,
                "path": path,
                "pid": pid,
                "bottle": bottle
            })

    except Exception as error:
        print(bottle, error, flush=True)

    return processes

def detect_processes():
    bottles = [
        b for b in os.listdir(BOTTLES)
        if os.path.isdir(os.path.join(BOTTLES, b))
    ]

    with ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(scan_bottle, bottles))

    return [p for result in results for p in result]

print("AutoRPC V3 - Path-aware detector started", flush=True)

idle_since = time.monotonic()

last_signature = None
last_log = 0

while True:
    processes = detect_processes()

    data = {
        "updatedAt": int(time.time() * 1000),
        "games": processes
    }

    with open(OUTPUT + ".tmp", "w") as f:
        json.dump(data, f, indent=2)

    os.replace(OUTPUT + ".tmp", OUTPUT)

    signature = sorted(
        (p["bottle"], p["executable"], p["pid"])
        for p in processes
    )

    now = time.monotonic()

    if signature != last_signature or now - last_log >= 300:
        print(
            time.strftime("%H:%M:%S"),
            "- Detected", len(processes), "candidate processes",
            flush=True
        )
        last_signature = signature
        last_log = now

    if processes:
        idle_since = time.monotonic()
        delay = 3
    elif time.monotonic() - idle_since < 120:
        delay = 15
    else:
        delay = 30

    time.sleep(delay)
