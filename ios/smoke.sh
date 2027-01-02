#!/bin/bash
# Run after: bash ios/build.sh --simulator
set -euo pipefail
cd "$(dirname "$0")/.."

# Use only the Mac's Python standard library and Xcode command-line tools.
exec python3 -u - <<'PY'
import json
from pathlib import Path
import re
import subprocess
import time

bundle_id = "za.co.cleanplay.player"
dist = Path("dist").resolve()
app = dist / "simulator" / "CleanPlay.app"
report = dist / "Smoke.json"
screenshot = dist / "Simulator.png"

def simctl(*args, timeout=150):
    print(f"Running simctl {args[0]}...", flush=True)
    result = subprocess.run(["xcrun", "simctl", *args], timeout=timeout,
                            stdout=subprocess.PIPE, encoding="utf-8", check=True)
    return result.stdout.strip()

def choose_phone():
    # Favor the latest compatible iOS runtime, then an already booted phone.
    devices = json.loads(simctl("list", "devices", "available", "--json"))["devices"]
    phones = []
    for runtime, entries in devices.items():
        match = re.search(r"\.iOS-(\d+(?:-\d+)*)$", runtime)
        if not match:
            continue
        os_version = tuple(map(int, match[1].split("-")))
        if os_version[0] < 16:
            continue
        for device in entries:
            model = device.get("deviceTypeIdentifier", device["name"]).split(".")[-1]
            if model.startswith("iPhone") and device.get("isAvailable", True):
                phones.append((os_version, device["state"] == "Booted", device["name"], device["udid"]))
    if not phones:
        raise SystemExit("No available iPhone simulator running iOS 16 or later.")
    version, _, name, udid = max(phones)
    print(f"Using {name} on iOS {'.'.join(map(str, version))} ({udid})")
    return udid

def wait_for_result(path):
    deadline = time.monotonic() + 120
    while time.monotonic() < deadline:
        try:
            data = path.read_bytes()
            result = json.loads(data.decode("utf-8"))
        except (FileNotFoundError, UnicodeDecodeError, json.JSONDecodeError):
            # The first read can race creation of the app's report.
            time.sleep(0.5)
            continue
        report.write_bytes(data)
        if (not isinstance(result, dict) or not isinstance(result.get("passed"), bool)
                or not isinstance(result.get("summary"), str)):
            raise SystemExit("Invalid Smoke.json: expected a boolean passed and string summary.")
        print(result["summary"])
        if not result["passed"]:
            raise SystemExit("CleanPlay reported a failed smoke test.")
        return
    if path.is_file():
        report.write_bytes(path.read_bytes())
    raise SystemExit("No complete UTF-8 Documents/Smoke.json within 120 seconds.")

report.unlink(missing_ok=True)
screenshot.unlink(missing_ok=True)
if not (app / "CleanPlay").is_file():
    raise SystemExit("Missing simulator app. Run bash ios/build.sh --simulator first.")
phone = choose_phone()
simctl("bootstatus", phone, "-b", timeout=330)
try:
    simctl("install", phone, str(app))
    # On busy runners the app may already be installed while LaunchServices
    # is still indexing a freshly booted iPhone. Retry the read-only lookup.
    try:
        container = simctl("get_app_container", phone, bundle_id, "data", timeout=90)
    except (subprocess.TimeoutExpired, subprocess.CalledProcessError):
        container = simctl("get_app_container", phone, bundle_id, "data")
    if not Path(container).is_absolute():
        raise SystemExit("Simulator did not return the app data container.")
    source = Path(container) / "Documents" / "Smoke.json"
    source.unlink(missing_ok=True)
    print(simctl("launch", "--terminate-running-process", phone, bundle_id, "-CleanPlaySmoke"))
    wait_for_result(source)
finally:
    # Preserve the failing screen as well as successful runs.
    simctl("io", phone, "screenshot", str(screenshot))
    if not report.exists():
        subprocess.run(["xcrun", "simctl", "spawn", phone, "log", "show",
                        "--last", "2m", "--style", "compact",
                        "--predicate", 'process == "CleanPlay" AND (messageType == error OR messageType == fault)'],
                       timeout=30, check=False)
print(f"Smoke test passed. Saved {report.name} and {screenshot.name}.")
PY
