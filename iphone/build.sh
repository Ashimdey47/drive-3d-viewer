#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
build="$(mktemp -d)"
app="$build/Payload/OrbitCapture.app"
mkdir -p "$app"
cp iphone/Info.plist "$app/Info.plist"
# Compile a real iPhone app icon set including notification, settings,
# Spotlight and the 120/180 px Home Screen variants.
catalog="$build/Assets.xcassets"
icons="$catalog/AppIcon.appiconset"
mkdir -p "$icons"
echo '{"info":{"author":"xcode","version":1}}' > "$catalog/Contents.json"
{
  echo '{"images":['
  for size in 20 29 40 60; do
    for scale in 2 3; do
      side=$((size * scale))
      file="Icon-$size@$scale.png"
      sips -z "$side" "$side" iphone/AppIcon.png --out "$icons/$file" >/dev/null
      printf '{"idiom":"iphone","size":"%sx%s","scale":"%sx","filename":"%s"},\n' "$size" "$size" "$scale" "$file"
    done
  done
  sips -z 1024 1024 iphone/AppIcon.png --out "$icons/Store.png" >/dev/null
  echo '{"idiom":"ios-marketing","size":"1024x1024","scale":"1x","filename":"Store.png"}],"info":{"version":1,"author":"xcode"}}'
} > "$icons/Contents.json"
xcrun actool "$catalog" --compile "$app" --app-icon AppIcon --platform iphoneos \
  --minimum-deployment-target 16.0 --target-device iphone --warnings --errors \
  --output-partial-info-plist "$build/icon.plist"
/usr/libexec/PlistBuddy -c "Merge $build/icon.plist" "$app/Info.plist"
plutil -lint "$app/Info.plist"
plutil -extract CFBundleIcons.CFBundlePrimaryIcon.CFBundleIconFiles xml1 -o - "$app/Info.plist"
test -s "$app/Assets.car"
test -s "$app/AppIcon60x60@2x.png"
# Exercise the same storage code on macOS before packaging the device binary.
xcrun --sdk macosx swiftc -swift-version 5 -parse-as-library iphone/ScanStorage.swift iphone/StorageTests.swift -lz -o "$build/check-storage"
"$build/check-storage" "$build"
unzip -t "$build/test-outside.orbit.zip"
unzip -t "$build/test-room.orbit.zip"
unzip -t "$build/test-retry.orbit.zip"
sdk="$(xcrun --sdk iphoneos --show-sdk-path)"
xcrun --sdk iphoneos swiftc -swift-version 5 -O -parse-as-library -sdk "$sdk" \
  -target arm64-apple-ios16.0 -module-name OrbitCapture iphone/OrbitCapture.swift iphone/ScanStorage.swift \
  -framework UIKit -framework ARKit -framework SceneKit -framework AVFoundation \
  -framework CoreMotion -lz -o "$app/OrbitCapture"
file "$app/OrbitCapture"
(cd "$build" && zip -q -r OrbitCapture.ipa Payload)
cp "$build/OrbitCapture.ipa" .
unzip -t OrbitCapture.ipa
shasum -a 256 OrbitCapture.ipa | tee SHA256.txt
