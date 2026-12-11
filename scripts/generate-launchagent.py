#!/usr/bin/env python3

import plistlib
import sys
from pathlib import Path

home = Path.home()
runtime = home / "Library/Application Support/AutoRPC"
destination = home / "Library/LaunchAgents/com.autorpc.detector.plist"

config = {
    "Label": "com.autorpc.detector",
    "ProgramArguments": [
        sys.executable,
        str(runtime / "detector.py"),
    ],
    "RunAtLoad": True,
    "KeepAlive": True,
    "ThrottleInterval": 10,
    "StandardOutPath": str(runtime / "logs/output.log"),
    "StandardErrorPath": str(runtime / "logs/error.log"),
}

def main():
    plistlib.dump(config, sys.stdout.buffer)

if __name__ == "__main__":
    main()
