"""Verify the device payload separately from the simulator build, on any OS."""
import hashlib
from pathlib import Path
import plistlib
import struct
import sys
from zipfile import ZipFile

root = Path(__file__).resolve().parent.parent
ipa = Path(sys.argv[1]) if len(sys.argv) > 1 else root / "dist" / "CleanPlay.ipa"
digest = hashlib.sha256(ipa.read_bytes()).hexdigest()
checksum = ipa.with_suffix(".sha256")
if checksum.is_file():
    assert digest == checksum.read_text(encoding="utf-8").split()[0], "Checksum mismatch"
prefix = "Payload/CleanPlay.app/"
with ZipFile(ipa) as package:
    assert package.testzip() is None
    assert all((n == "Payload/" or n.startswith(prefix)) and ".." not in n for n in package.namelist())
    assert len(package.namelist()) == len(set(package.namelist()))
    assert all("embedded.mobileprovision" not in n and "_CodeSignature" not in n for n in package.namelist())
    meta = plistlib.loads(package.read(prefix + "Info.plist"))
    assert meta["CFBundleIdentifier"] == "za.co.cleanplay.player"
    assert meta["CFBundleExecutable"] == "CleanPlay"
    assert meta["CFBundleSupportedPlatforms"] == ["iPhoneOS"]
    assert meta["UIDeviceFamily"] == [1] and meta["MinimumOSVersion"] == "16.0"
    assert meta["UIBackgroundModes"] == ["audio"]
    assert meta["CFBundleURLTypes"][0]["CFBundleURLSchemes"] == ["za.co.cleanplay.player.auth"]
    assert meta["CFBundleIcons"]["CFBundlePrimaryIcon"]["CFBundleIconName"] == "AppIcon"
    assert package.read(prefix + "Assets.car")
    assert (package.getinfo(prefix + "CleanPlay").external_attr >> 16) & 0o111
    binary = package.read(prefix + "CleanPlay")
    magic, cpu, _, kind, count = struct.unpack_from("<5I", binary)
    assert (magic, cpu, kind) == (0xfeedfacf, 0x0100000c, 2), "Expected arm64 Mach-O executable"
    offset = 32
    platform = None
    for _ in range(count):
        cmd, size = struct.unpack_from("<2I", binary, offset)
        if cmd == 0x32:
            platform = struct.unpack_from("<I", binary, offset + 8)[0]
        assert cmd != 0x1d, "Unexpected signature"
        assert size >= 8 and offset + size <= len(binary)
        offset += size
    assert platform == 2, "Only the iOS device target is installable"
    ui = package.read(prefix + "CleanPlay.html")
    assert ui == (root / "ios/Resources/CleanPlay.html").read_bytes()
    assert package.read(prefix + "PlaybackClock.js") == (root / "ios/Resources/PlaybackClock.js").read_bytes()
    assert b"sendPhoneClock(title,duration,position,data?.is_playing)" in ui
    assert b"enableMediaSession:true" in ui
    assert b"za.co.cleanplay.player.auth://callback" in ui
    assert b"navigator.serviceWorker" not in ui
    print("Verified iPhone arm64", meta["CFBundleShortVersionString"], digest)
