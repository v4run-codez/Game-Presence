"""
GamePresence CrossOver detector
Copyright (c) 2026 wsquarepa
SPDX-License-Identifier: GPL-3.0-or-later
"""

import json
import logging
from logging.handlers import RotatingFileHandler
import os
from pathlib import Path
import plistlib
import re
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
import time

RUNTIME_DIR = os.path.expanduser("~/Library/Application Support/AutoRPC")
LOG_DIR = os.path.join(RUNTIME_DIR, "logs")
BOTTLES = os.path.expanduser("~/Library/Application Support/CrossOver/Bottles")
OUTPUT = os.path.join(RUNTIME_DIR, "activity.json")

CROSSOVER_WINE_CANDIDATES = (
    "/Applications/CrossOver.app/Contents/SharedSupport/CrossOver/bin/wine",
    "/Applications/CrossOver Preview.app/Contents/SharedSupport/CrossOver/bin/wine",
)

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
    "crashpad_handler.exe",
}

MONTHS = {
    "Jan": 1, "Feb": 2, "Mar": 3, "Apr": 4,
    "May": 5, "Jun": 6, "Jul": 7, "Aug": 8,
    "Sep": 9, "Oct": 10, "Nov": 11, "Dec": 12,
}

SCAN_GRACE_PERIOD = 60
ACTIVE_SCAN_INTERVAL = 3
IDLE_SCAN_INTERVAL = 15
MAX_FAILURE_BACKOFF = 60
BUNDLE_CACHE_TTL = 60


def ensure_private_directory(path):
    os.makedirs(path, mode=0o700, exist_ok=True)
    os.chmod(path, 0o700)


def create_logger(name, filename):
    logger = logging.getLogger(name)
    logger.setLevel(logging.INFO)
    logger.propagate = False
    if logger.handlers:
        return logger

    path = os.path.join(LOG_DIR, filename)
    handler = RotatingFileHandler(
        path,
        maxBytes=1024 * 1024,
        backupCount=3,
        encoding="utf-8",
    )
    os.chmod(path, 0o600)
    handler.setFormatter(logging.Formatter("%(asctime)s - %(message)s"))
    logger.addHandler(handler)
    return logger


class LogStream:
    def __init__(self, logger):
        self.logger = logger
        self.buffer = ""

    def write(self, message):
        self.buffer += message
        while "\n" in self.buffer:
            line, self.buffer = self.buffer.split("\n", 1)
            if line.strip():
                self.logger.info(line)
        return len(message)

    def flush(self):
        if self.buffer.strip():
            self.logger.info(self.buffer)
        self.buffer = ""


def configure_logging():
    ensure_private_directory(RUNTIME_DIR)
    ensure_private_directory(LOG_DIR)
    sys.stdout = LogStream(create_logger("gamepresence.output", "detector.log"))
    sys.stderr = LogStream(create_logger("gamepresence.error", "detector-error.log"))


def discover_wine(candidates=CROSSOVER_WINE_CANDIDATES):
    return next((path for path in candidates if os.path.isfile(path)), None)


def normalize_process_command(value):
    return value.strip().strip('"').replace("/", "\\").lower()


def parse_host_start_time(value):
    try:
        _, month, day, clock, year = value.split()
        hour, minute, second = (int(part) for part in clock.split(":"))
        timestamp = time.mktime((
            int(year), MONTHS[month], int(day),
            hour, minute, second, 0, 0, -1,
        ))
        return int(timestamp * 1000)
    except (KeyError, TypeError, ValueError, OverflowError):
        return None


def get_host_process_start_times():
    try:
        result = subprocess.run(
            ["ps", "-axo", "pid=,lstart=,command="],
            capture_output=True,
            text=True,
            timeout=10,
        )
        if result.returncode != 0:
            return {}
    except (OSError, subprocess.SubprocessError):
        return {}

    starts_by_command = {}
    for line in result.stdout.splitlines():
        match = re.match(r"^\s*\d+\s+(.{24})\s+(.*)$", line)
        if not match:
            continue
        started, command = match.groups()
        created_at = parse_host_start_time(started)
        normalized = normalize_process_command(command)
        if created_at is None or not normalized:
            continue
        starts_by_command.setdefault(normalized, []).append(created_at)
    return starts_by_command


def add_process_session_metadata(processes, starts_by_command=None):
    if not processes:
        return
    if starts_by_command is None:
        starts_by_command = get_host_process_start_times()

    for process in processes:
        path = process.get("path")
        if not isinstance(path, str):
            continue
        matches = starts_by_command.get(normalize_process_command(path), [])
        if len(matches) == 1:
            process["session"] = {"processCreatedAt": matches[0]}


def parse_wmic_output(output, bottle):
    lowered = output.lower()
    if not all(field in lowered for field in ("executablepath", "processid", "name")):
        raise ValueError("Invalid WMIC response")

    processes = []
    for line in output.splitlines():
        match = re.match(
            r"^\s*(.+?\.exe)\s+(.+?\.exe)\s+(\d+)\s*$",
            line,
            re.IGNORECASE,
        )
        if not match:
            continue

        path, name, pid = match.groups()
        executable = name.lower()
        if executable in IGNORED or executable.startswith("unitycrashhandler"):
            continue
        if "\\windows\\" in path.lower():
            continue

        processes.append({
            "executable": name,
            "path": path,
            "pid": pid,
            "bottle": bottle,
        })
    return processes


def scan_bottle(wine, bottle):
    try:
        result = subprocess.run(
            [wine, "--bottle", bottle, "wmic", "process",
             "get", "Name,ProcessId,ExecutablePath"],
            capture_output=True,
            text=True,
            timeout=20,
        )
        if result.returncode != 0:
            return None, result.stderr.strip() or f"WMIC exited with code {result.returncode}"
        return parse_wmic_output(result.stdout, bottle), None
    except (OSError, subprocess.SubprocessError, ValueError) as error:
        return None, str(error)


def detect_native_bundles():
    bundles = []
    roots = (Path.home() / "Applications/CrossOver", Path("/Applications/CrossOver"))

    for root in roots:
        if not root.is_dir():
            continue
        for app in root.glob("*.app"):
            try:
                with open(app / "Contents/Info.plist", "rb") as file:
                    info = plistlib.load(file)
                identifier = info.get("CFBundleIdentifier", "")
                bottle = info.get("CXHelperAppBottleName")
                if not identifier.startswith("com.codeweavers.CrossOverHelper.") or not bottle:
                    continue
                bundles.append({
                    "name": info.get("CFBundleName", app.stem),
                    "menuName": info.get("CXOriginalMenuName", app.stem),
                    "bottle": bottle,
                    "bundlePath": str(app),
                })
            except (OSError, ValueError, plistlib.InvalidFileException):
                continue
    return bundles


class BundleCache:
    def __init__(self, ttl=BUNDLE_CACHE_TTL):
        self.ttl = ttl
        self.updated_at = float("-inf")
        self.bundles = []

    def get(self, now=None):
        now = time.monotonic() if now is None else now
        if now - self.updated_at >= self.ttl:
            self.bundles = detect_native_bundles()
            self.updated_at = now
        return self.bundles


class BottleScanner:
    def __init__(self):
        self.states = {}
        self.scan_errors = {}

    def _active_processes(self, now):
        active = []
        for bottle, state in self.states.items():
            if bottle not in self.scan_errors or now - state["last_success"] < SCAN_GRACE_PERIOD:
                active.extend(state["processes"])
        return active

    def scan(self, wine, bottles_path=BOTTLES, now=None, scan_function=scan_bottle):
        now = time.monotonic() if now is None else now
        try:
            bottles = sorted(
                bottle for bottle in os.listdir(bottles_path)
                if os.path.isdir(os.path.join(bottles_path, bottle))
            )
        except OSError as error:
            logging.getLogger("gamepresence.error").warning(
                "Bottle directory unavailable: %s", error
            )
            self.scan_errors["detector"] = "Bottle directory unavailable"
            active = [
                process
                for state in self.states.values()
                if now - state["last_success"] < SCAN_GRACE_PERIOD
                for process in state["processes"]
            ]
            return active, min(IDLE_SCAN_INTERVAL, SCAN_GRACE_PERIOD)

        self.scan_errors.pop("detector", None)

        bottle_set = set(bottles)
        for bottle in list(self.states):
            if bottle not in bottle_set:
                self.states.pop(bottle, None)
                self.scan_errors.pop(bottle, None)

        due = [
            bottle for bottle in bottles
            if bottle not in self.states or now >= self.states[bottle]["next_scan"]
        ]
        if due:
            with ThreadPoolExecutor(max_workers=min(4, len(due))) as pool:
                results = list(pool.map(lambda bottle: scan_function(wine, bottle), due))

            for bottle, (processes, error) in zip(due, results):
                state = self.states.setdefault(bottle, {
                    "processes": [],
                    "last_success": float("-inf"),
                    "next_scan": now,
                    "failures": 0,
                })
                if processes is not None:
                    if bottle in self.scan_errors:
                        logging.getLogger("gamepresence.output").info("%s: Scan recovered", bottle)
                    self.scan_errors.pop(bottle, None)
                    state.update({
                        "processes": processes,
                        "last_success": now,
                        "next_scan": now + (ACTIVE_SCAN_INTERVAL if processes else IDLE_SCAN_INTERVAL),
                        "failures": 0,
                    })
                    continue

                if self.scan_errors.get(bottle) != error:
                    logging.getLogger("gamepresence.error").warning("%s: %s", bottle, error)
                self.scan_errors[bottle] = error
                state["failures"] += 1
                backoff = min(
                    ACTIVE_SCAN_INTERVAL * (2 ** (state["failures"] - 1)),
                    MAX_FAILURE_BACKOFF,
                )
                state["next_scan"] = now + backoff

        active = self._active_processes(now)
        next_scans = [state["next_scan"] for state in self.states.values()]
        delay = max(1, min(IDLE_SCAN_INTERVAL, min(next_scans, default=now + IDLE_SCAN_INTERVAL) - now))
        return active, delay


def write_private_json(path, data):
    ensure_private_directory(os.path.dirname(path))
    temporary = path + ".tmp"
    descriptor = os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    try:
        with os.fdopen(descriptor, "w", encoding="utf-8") as file:
            json.dump(data, file, indent=2)
    except Exception:
        try:
            os.close(descriptor)
        except OSError:
            pass
        raise
    os.chmod(temporary, 0o600)
    os.replace(temporary, path)
    os.chmod(path, 0o600)


def main():
    os.umask(0o077)
    configure_logging()
    scanner = BottleScanner()
    bundle_cache = BundleCache()
    last_signature = None
    last_log = 0
    missing_installation_logged = False

    print("GamePresence detector started", flush=True)
    while True:
        wine = discover_wine()
        if wine is None:
            if not missing_installation_logged:
                logging.getLogger("gamepresence.error").warning("CrossOver installation not found")
                missing_installation_logged = True
            processes = []
            delay = 30
            scan_errors = {"detector": "CrossOver installation not found"}
        else:
            missing_installation_logged = False
            processes, delay = scanner.scan(wine)
            scan_errors = scanner.scan_errors

        add_process_session_metadata(processes)
        data = {
            "schemaVersion": 2,
            "updatedAt": int(time.time() * 1000),
            "games": processes,
            "scanErrors": scan_errors,
            "nativeBundles": bundle_cache.get(),
        }
        write_private_json(OUTPUT, data)

        signature = sorted((p["bottle"], p["executable"], p["pid"]) for p in processes)
        now = time.monotonic()
        if signature != last_signature or now - last_log >= 300:
            print(time.strftime("%H:%M:%S"), "- Detected", len(processes), "candidate processes", flush=True)
            last_signature = signature
            last_log = now
        time.sleep(delay)


if __name__ == "__main__":
    main()
