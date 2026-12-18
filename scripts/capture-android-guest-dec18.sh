#!/usr/bin/env bash
set -euo pipefail

app=org.rozario.christiantube.mobile.alpha
activity=org.rozario.christiantube.mobile.MainActivity
mkdir -p emulator-captures
state="$(mktemp)"
trap 'rm -f "$state"' EXIT
manifest=emulator-captures/capture-details.md

cat > "$manifest" <<EOF
# ChristianApp Android emulator capture

- App source: $(git -C app-source rev-parse HEAD)
- Build: Alpha-branded debug APK, x86_64, local emulator only (not the published APK)
- Device: Pixel 6 profile, Android $(adb shell getprop ro.build.version.release | tr -d '\r'), $(adb shell wm size | tr -d '\r')
- Fixture: fresh guest install; only the device-local onboarding-completed flag was seeded. No account or content was seeded.
- Network: airplane mode, Wi-Fi and mobile data disabled; Alpha API set to a loopback address and Firebase config omitted.

## Checks
EOF

adb shell svc power stayon true
adb shell cmd connectivity airplane-mode enable
adb shell svc wifi disable
adb shell svc data disable
test "$(adb shell settings get global airplane_mode_on | tr -d '\r')" = 1
adb install app-source/apps/mobile/build/app/outputs/flutter-apk/app-debug.apk
adb shell pm grant "$app" android.permission.POST_NOTIFICATIONS || true
adb shell run-as "$app" mkdir -p shared_prefs
# Local test fixture only. The SharedPreferences plugin prefixes persisted keys.
printf '%s\n' '<map><boolean name="flutter.ct_device_onboarding_completed_v1" value="true" /></map>' |
  adb shell "run-as $app sh -c 'cat > shared_prefs/FlutterSharedPreferences.xml'"
adb shell am start -W -n "$app/$activity"

locate() {
  local pattern="$1"
  local attempts="${2:-6}"
  local point
  for (( n=1; n<=attempts; n++ )); do
    adb shell uiautomator dump /sdcard/guest-capture-ui.xml >/dev/null || continue
    adb exec-out cat /sdcard/guest-capture-ui.xml > "$state"
    if point="$(python - "$state" "$pattern" "$app" <<'PY'
import re
import sys
import xml.etree.ElementTree as ET

try:
    root = ET.parse(sys.argv[1])
except ET.ParseError:
    sys.exit(1)
for node in root.iter("node"):
    attrs = node.attrib
    if attrs.get("package") != sys.argv[3]:
        continue
    labels = [attrs.get(key, "") for key in ("text", "content-desc", "resource-id")]
    if not any(re.search(sys.argv[2], label, re.I) for label in labels):
        continue
    bounds = [int(num) for num in re.findall(r"\d+", attrs.get("bounds", ""))]
    if len(bounds) == 4:
        x0, y0, x1, y1 = bounds
        if x1 > x0 and y1 > y0:
            print((x0 + x1) // 2, (y0 + y1) // 2)
            sys.exit(0)
sys.exit(1)
PY
    )"; then
      printf '%s\n' "$point"
      return 0
    fi
    sleep 2
  done
  return 1
}

tap() {
  local point
  point="$(locate "$1" "${2:-6}")" || return 1
  read -r x y <<< "$point"
  adb shell input tap "$x" "$y"
}

shot() {
  local file="emulator-captures/$1.png"
  adb exec-out screencap -p > "$file"
  python - "$file" <<'PY'
import struct
import sys
with open(sys.argv[1], 'rb') as file:
    assert file.read(8) == b'\x89PNG\r\n\x1a\n'
    assert file.read(8) == b'\x00\x00\x00\rIHDR'
    width, height = struct.unpack('>II', file.read(8))
    assert width > 0 and height > 0
    print(f"Captured {sys.argv[1]}: {width}x{height}")
PY
}

if ! locate 'ChristianApp|tab_Videos|Search videos & moments' 10 >/dev/null; then
  printf '%s\n' '- Failed to verify guest shell by accessibility. No screen is labeled as verified.' >> "$manifest"
  exit 1
fi
shot 01-guest-feed
printf '%s\n' '- Feed shell verified by Android accessibility (app title, Videos tab, or search control).' >> "$manifest"

if tap 'Search videos & moments|Search videos and moments' 5 &&
   locate 'Search videos|Search sermon moments|Recent searches' 5 >/dev/null; then
  shot 02-media-search
  printf '%s\n' '- Media search opened from the feed; search UI verified by Android accessibility.' >> "$manifest"
  if tap 'Search videos|Search sermon moments' 4; then
    adb shell input text hope
    adb shell input keyevent 66
    sleep 2
    if locate '^hope$|[“"]hope[”"]' 3 >/dev/null; then
      shot 03-media-search-query
      printf '%s\n' '- Confirmed the local query text “hope” in search. Live results are not checked offline.' >> "$manifest"
    fi
  fi
else
  printf '%s\n' '- Media search could not be verified; only the verified feed screenshot is included.' >> "$manifest"
fi
