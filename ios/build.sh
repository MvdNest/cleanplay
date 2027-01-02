#!/bin/bash
# Run from any directory on a Mac with Xcode 26 selected.
# bash ios/build.sh              -> dist/CleanPlay.ipa (unsigned, for sideloading)
# bash ios/build.sh --simulator  -> dist/simulator/CleanPlay.app (ad hoc signed)
set -euo pipefail

if [[ $# -gt 1 || ( $# -eq 1 && "$1" != --simulator ) ]]; then
    echo "Usage: bash ios/build.sh [--simulator]" >&2
    exit 2
fi
ios="$(cd "$(dirname "$0")" && pwd -P)"
root="$(dirname "$ios")"
dist="$root/dist"
sources=("$ios"/Sources/*.swift)
[[ -f "${sources[0]}" ]] || { echo "No Swift sources found in $ios/Sources" >&2; exit 1; }
command -v xcrun >/dev/null || { echo "Select Xcode on macOS to build CleanPlay." >&2; exit 1; }

min_os="$(plutil -extract MinimumOSVersion raw "$ios/Info.plist")"
sdk=iphoneos
target="arm64-apple-ios$min_os"
if [[ ${1:-} == --simulator ]]; then
    sdk=iphonesimulator
    target="$(uname -m)-apple-ios$min_os-simulator"
fi
sdk_path="$(xcrun --sdk "$sdk" --show-sdk-path)"
node "$ios/make-shell.mjs"
mkdir -p "$dist"
work="$(mktemp -d "$dist/.cleanplay-$sdk.XXXXXX")"
trap 'rm -rf "$work"' EXIT
cd "$work"
app="$work/Payload/CleanPlay.app"
mkdir -p "$app"
if [[ -d "$ios/Resources" ]]; then
    ditto --norsrc --noextattr --noacl "$ios/Resources" "$app"
fi

# Compile icons and the launch color separately from the app resources.
catalog="$work/Assets.xcassets"
icons="$catalog/AppIcon.appiconset"
mkdir -p "$icons" "$catalog/LaunchBackground.colorset"
echo '{"info":{"author":"xcode","version":1}}' > "$catalog/Contents.json"
cat > "$catalog/LaunchBackground.colorset/Contents.json" <<'JSON'
{
  "info": {"author": "xcode", "version": 1},
  "colors": [{
    "idiom": "universal",
    "color": {
      "color-space": "srgb",
      "components": {"red": "0.063", "green": "0.063", "blue": "0.098", "alpha": "1.000"}
    }
  }]
}
JSON
icon() {
    local points="$1" scale="$2" idiom="$3"
    local px=$((points * scale)) name="Icon-${points}@${scale}x.png"
    sips -z "$px" "$px" "$root/icons/icon-512.png" --out "$icons/$name" >/dev/null
    printf '{"filename":"%s","idiom":"%s","size":"%sx%s","scale":"%sx"}' \
        "$name" "$idiom" "$points" "$points" "$scale"
}
{
    echo '{"info":{"author":"xcode","version":1},"images":['
    for points in 20 29 40 60; do
        icon "$points" 2 iphone; echo ','
        icon "$points" 3 iphone; echo ','
    done
    icon 1024 1 ios-marketing
    echo ']}'
} > "$icons/Contents.json"
xcrun --sdk "$sdk" actool --compile "$app" --platform "$sdk" --target-device iphone \
    --minimum-deployment-target "$min_os" --app-icon AppIcon \
    --output-partial-info-plist "$work/icons.plist" "$catalog"

cp "$ios/Info.plist" "$app/Info.plist"
/usr/libexec/PlistBuddy -c 'Merge icons.plist' "$app/Info.plist"
if [[ $sdk == iphonesimulator ]]; then
    plutil -replace CFBundleSupportedPlatforms.0 -string iPhoneSimulator "$app/Info.plist"
fi
plutil -convert binary1 "$app/Info.plist"
plutil -lint "$app/Info.plist"

xcrun --sdk "$sdk" swiftc -swift-version 5 -parse-as-library \
    -sdk "$sdk_path" -target "$target" -module-name CleanPlay -O \
    -Xlinker -rpath -Xlinker @executable_path/Frameworks \
    "${sources[@]}" -o "$app/CleanPlay"
chmod 755 "$app/CleanPlay"

if [[ $sdk == iphonesimulator ]]; then
    codesign --force --sign - --timestamp=none "$app"
    codesign --verify --strict "$app"
    mkdir -p "$dist/simulator"
    output="$dist/simulator/CleanPlay.app"
    if [[ -e "$output" ]]; then mv "$output" "$work/previous.app"; fi
    mv "$app" "$output"
else
    # A linker-generated ad hoc signature must not survive in the device IPA.
    if codesign --display "$app/CleanPlay" >/dev/null 2>&1; then
        codesign --remove-signature "$app/CleanPlay"
    fi
    output="$dist/CleanPlay.ipa"
    zip -q -r -X CleanPlay.ipa Payload
    unzip -q CleanPlay.ipa -d verify
    [[ -x verify/Payload/CleanPlay.app/CleanPlay ]] || { echo "IPA executable bit lost" >&2; exit 1; }
    mv -f CleanPlay.ipa "$output"
fi
printf 'Built %s\n' "$output"
