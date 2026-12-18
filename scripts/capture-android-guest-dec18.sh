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
  local role="${3:-any}"
  local point
  for (( n=1; n<=attempts; n++ )); do
    timeout 15s adb shell uiautomator dump /sdcard/guest-capture-ui.xml >/dev/null || continue
    adb exec-out cat /sdcard/guest-capture-ui.xml > "$state"
    if point="$(python - "$state" "$pattern" "$app" "$role" <<'PY'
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
    if sys.argv[4] == "edit" and not attrs.get("class", "").endswith("EditText"):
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
  point="$(locate "$1" "${2:-6}" "${3:-any}")" || return 1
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
# Use physical coordinates from Android's own accessibility tree. Do not
# mistake autofocus / the on-screen keyboard for successful query docking.
height="$(adb shell wm size | tr -d '\r' | awk -F'x' '/Physical size/{print $2}')"
echo "Physical display height: $height"

field_point() {
  locate "$1" 2 edit || locate "$1" 2 any
}

open_media() {
  if ! tap 'Search videos & moments|Search videos and moments' 4; then
    tap '^More$' 2 && tap '^Search$' 3 || return 1
  fi
}

media_hint='Search videos and shorts|Search videos\.\.\.|Search shorts\.\.\.'
shot 00-post-merge-guest-shell
if open_media; then
  printf '%s\n' '- Invoked the media-search control in the guest feed.' >> "$manifest"
else
  # Explicit local Android intent, not a browser or outbound HTTPS request.
  adb shell am start -W -n "$app/$activity" -a android.intent.action.VIEW \
    -d 'https://christianapp.vercel.app/search'
  printf '%s\n' '- Tried the local media-search route intent because the toolbar control was not accessible.' >> "$manifest"
fi
sleep 2
# Keep this diagnostic image even when the accessibility text field cannot
# be located. The visual inspection can then distinguish layout from harness.
shot 01-media-search-idle
printf '%s\n' '- Saved the visible Android state after attempting the media-search route.' >> "$manifest"
if first="$(field_point "$media_hint")"; then
  read -r first_x first_y <<< "$first"
  echo "Idle media accessibility field center: $first_x,$first_y; screen height $height"
  if (( first_y * 100 > height * 29 && first_y * 100 < height * 62 )); then
    printf '%s\n' "- Media idle field verified in the center region: y=$first_y of $height." >> "$manifest"
  else
    printf '%s\n' "- Media accessibility field outside the expected center region: y=$first_y of $height. Review the captured screen." >> "$manifest"
  fi
  adb shell input tap "$first_x" "$first_y"
  sleep 2
  adb shell input text hope
  if field_point '\bhope\b' >/dev/null; then
    if ! tap '^Search$' 2; then
      adb shell input keyevent 66
    fi
    sleep 2
    # Hide the IME only if it is actually shown, then verify the query still
    # docks. If the query never submitted the layout returns to the center.
    if adb shell dumpsys input_method | grep -E 'mInputShown=true|mIsInputViewShown=true' >/dev/null; then
      adb shell input keyevent 4
      sleep 1
    fi
    if adb shell dumpsys input_method | grep -E 'mInputShown=false' >/dev/null &&
       docked="$(field_point '\bhope\b')"; then
      read -r after_x after_y <<< "$docked"
      if (( after_y * 100 < height * 20 && after_y < first_y )); then
        shot 02-media-docked-query
        printf '%s\n' "- Submitted the local query “hope”. Input stayed docked after IME dismissal: y=$after_y of $height. No live results were checked." >> "$manifest"
      fi
    fi
  fi
else
  printf '%s\n' '- The media accessibility field was not identified; use the saved screen for visual verification.' >> "$manifest"
fi
if [[ ! -s emulator-captures/02-media-docked-query.png ]]; then
  printf '%s\n' '- Query docking was not verified on this emulator. Focus and keyboard alone cannot count as a pass.' >> "$manifest"
fi

if tap '^Shorts$' 3 && field_point 'Search shorts' >/dev/null; then
  printf '%s\n' '- Shorts scope selected on the same search route, and its input hint updated.' >> "$manifest"
  # Return media to its empty state before navigating to Bible.
  if tap '^Clear search$' 1; then
    if adb shell dumpsys input_method | grep -E 'mInputShown=true|mIsInputViewShown=true' >/dev/null; then
      adb shell input keyevent 4
    fi
  fi
fi

adb shell input keyevent 4
if tap '^Bible$|tab_Bible' 5 && tap '^Search Bible$' 4; then
  if bible="$(field_point 'Search verses, topics')"; then
    read -r bible_x bible_y <<< "$bible"
    shot 03-bible-search-idle
    if (( bible_y * 100 > height * 29 && bible_y * 100 < height * 62 )); then
      printf '%s\n' "- Bible search opened from the Bible tab; idle input center: y=$bible_y of $height." >> "$manifest"
    fi
  fi
fi
if [[ ! -s emulator-captures/03-bible-search-idle.png ]]; then
  printf '%s\n' '- Bible search was not verified through the offline Bible tab and toolbar, so it is not shown.' >> "$manifest"
fi
