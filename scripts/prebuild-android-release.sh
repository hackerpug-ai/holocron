#!/bin/bash
# Build standalone Android APK (no Metro required)
# Usage: pnpm build:android:standalone

set -e

# Expo lives in packages/mobile since the monorepo move; prebuild + Gradle run there.
MOBILE_DIR="packages/mobile"
cd "$(dirname "$0")/.."
cd "$MOBILE_DIR"

echo "🔨 Generating native files..."
expo prebuild --clean

echo "🤖 Building release APK with Gradle..."
cd android

# Build release APK
./gradlew assembleRelease --no-daemon

echo "✅ APK ready at: $MOBILE_DIR/android/app/build/outputs/apk/release/app-release.apk"
echo "📲 Install via: adb install $MOBILE_DIR/android/app/build/outputs/apk/release/app-release.apk"
