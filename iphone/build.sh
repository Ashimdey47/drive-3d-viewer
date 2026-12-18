#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
build="$(mktemp -d)"
app="$build/Payload/OrbitCapture.app"
mkdir -p "$app"
cp iphone/Info.plist "$app/Info.plist"
plutil -lint "$app/Info.plist"
sdk="$(xcrun --sdk iphoneos --show-sdk-path)"
xcrun --sdk iphoneos swiftc -swift-version 5 -O -parse-as-library -sdk "$sdk" \
  -target arm64-apple-ios16.0 -module-name OrbitCapture iphone/OrbitCapture.swift \
  -framework UIKit -framework ARKit -framework SceneKit -framework AVFoundation \
  -framework CoreMotion -lz -o "$app/OrbitCapture"
file "$app/OrbitCapture"
(cd "$build" && zip -q -r OrbitCapture.ipa Payload)
cp "$build/OrbitCapture.ipa" .
unzip -t OrbitCapture.ipa
shasum -a 256 OrbitCapture.ipa | tee SHA256.txt
