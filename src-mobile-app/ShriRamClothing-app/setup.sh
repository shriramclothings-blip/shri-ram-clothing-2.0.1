#!/bin/sh
# Run with Flutter 3.27.4 to scaffold & configure Android build cleanly
set -e

if [ ! -f "android/app/build.gradle" ]; then
  flutter create --platforms android --org com.shriramclothing .
fi

rm -f test/widget_test.dart

# AndroidManifest permissions + app name + HTTPS-only policy (usesCleartextTraffic=false)
M="android/app/src/main/AndroidManifest.xml"
grep -q POST_NOTIFICATIONS "$M" || sed -i '/<manifest/a <uses-permission android:name="android.permission.INTERNET"/><uses-permission android:name="android.permission.POST_NOTIFICATIONS"/><uses-permission android:name="android.permission.CAMERA"/>' "$M"
sed -i "s/android:label=\"[^\"]*\"/android:label=\"Shri Ram Clothing's\"/" "$M"
grep -q usesCleartextTraffic "$M" || sed -i 's/<application/<application android:usesCleartextTraffic="false"/' "$M"

# Notification chime raw resource & ProGuard keep rule
mkdir -p android/app/src/main/res/raw
cp chime.wav android/app/src/main/res/raw/
echo '<resources xmlns:tools="http://schemas.android.com/tools" tools:keep="@raw/chime"/>' > android/app/src/main/res/raw/keep.xml

# Wire Google Services plugin cleanly in Flutter 3.27.4 settings.gradle
SETTINGS_GRADLE="android/settings.gradle"
if [ -f "$SETTINGS_GRADLE" ] && ! grep -q "com.google.gms.google-services" "$SETTINGS_GRADLE"; then
  sed -i '/org.jetbrains.kotlin.android/a \    id "com.google.gms.google-services" version "4.4.2" apply false' "$SETTINGS_GRADLE"
fi

# Configure minSdk=21, desugaring, release signing, and optional Google Services in android/app/build.gradle
GRADLE_FILE="android/app/build.gradle"
if [ -f "$GRADLE_FILE" ] && ! grep -q "hasReleaseKeystore" "$GRADLE_FILE"; then
  python3 - <<'PY' || true
from pathlib import Path
p = Path("android/app/build.gradle")
text = p.read_text()
text = text.replace("minSdk = flutter.minSdkVersion", "minSdk = 21")
text = text.replace("signingConfig = signingConfigs.debug", "if (hasReleaseKeystore) { signingConfig = signingConfigs.release } else if (System.getenv(\"REQUIRE_RELEASE_SIGNING\") == \"true\") { throw new GradleException(\"Release signing keystore missing!\") }")
if "coreLibraryDesugaringEnabled" not in text:
    text = text.replace("compileOptions {", "compileOptions {\n        coreLibraryDesugaringEnabled = true")
p.write_text(text)
PY
  cat >> "$GRADLE_FILE" <<'G'

dependencies {
    coreLibraryDesugaring 'com.android.tools:desugar_jdk_libs:2.1.4'
}

if (file("google-services.json").exists()) {
    apply plugin: 'com.google.gms.google-services'
}
G
fi

flutter pub get
