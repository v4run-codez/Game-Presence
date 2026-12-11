"""
GamePresence detector regression tests
Copyright (c) 2026 wsquarepa
SPDX-License-Identifier: GPL-3.0-or-later
"""

import json
import os
from pathlib import Path
import stat
import tempfile
import unittest

import detector


class DetectorTests(unittest.TestCase):
    def test_discovers_standard_crossover(self):
        with tempfile.TemporaryDirectory() as directory:
            standard = Path(directory) / "CrossOver.app" / "wine"
            standard.parent.mkdir()
            standard.touch()
            self.assertEqual(detector.discover_wine((str(standard),)), str(standard))

    def test_discovers_crossover_preview(self):
        with tempfile.TemporaryDirectory() as directory:
            preview = Path(directory) / "CrossOver Preview.app" / "wine"
            preview.parent.mkdir()
            preview.touch()
            self.assertEqual(detector.discover_wine((str(preview),)), str(preview))

    def test_missing_crossover_is_graceful(self):
        self.assertIsNone(detector.discover_wine(("/not/installed/wine",)))

    def test_parses_wmic_output_and_filters_helpers(self):
        output = """ExecutablePath  Name  ProcessId
Y:\\Games\\DDLC Plus.exe  DDLC Plus.exe  288
C:\\windows\\system32\\services.exe  services.exe  52
Y:\\Games\\UnityCrashHandler64.exe  UnityCrashHandler64.exe  324
"""
        self.assertEqual(detector.parse_wmic_output(output, "OMORI"), [{
            "executable": "DDLC Plus.exe",
            "path": "Y:\\Games\\DDLC Plus.exe",
            "pid": "288",
            "bottle": "OMORI",
        }])

    def test_persistent_failure_uses_backoff_and_expires_cached_process(self):
        with tempfile.TemporaryDirectory() as bottles:
            os.mkdir(os.path.join(bottles, "OMORI"))
            scanner = detector.BottleScanner()
            calls = 0

            def scan(_wine, _bottle):
                nonlocal calls
                calls += 1
                if calls == 1:
                    return [{"executable": "Game.exe", "path": "Y:\\Game.exe", "pid": "10", "bottle": "OMORI"}], None
                return None, "failed"

            active, _ = scanner.scan("wine", bottles, now=0, scan_function=scan)
            self.assertEqual(len(active), 1)
            active, _ = scanner.scan("wine", bottles, now=3, scan_function=scan)
            self.assertEqual(len(active), 1)
            scanner.scan("wine", bottles, now=4, scan_function=scan)
            self.assertEqual(calls, 2)
            active, _ = scanner.scan("wine", bottles, now=61, scan_function=scan)
            self.assertEqual(active, [])

    def test_ambiguous_host_start_times_are_not_assigned(self):
        process = {"path": "Y:\\Games\\Game.exe"}
        command = detector.normalize_process_command(process["path"])
        detector.add_process_session_metadata([process], {command: [1000, 1000]})
        self.assertNotIn("session", process)

    def test_runtime_files_are_private(self):
        with tempfile.TemporaryDirectory() as parent:
            runtime = os.path.join(parent, "runtime")
            output = os.path.join(runtime, "activity.json")
            detector.write_private_json(output, {"games": []})
            self.assertEqual(stat.S_IMODE(os.stat(runtime).st_mode), 0o700)
            self.assertEqual(stat.S_IMODE(os.stat(output).st_mode), 0o600)
            self.assertEqual(json.loads(Path(output).read_text()), {"games": []})


if __name__ == "__main__":
    unittest.main()
