#!/bin/bash
# Builds Anesis.apk without Gradle. Needs: JDK, aapt2, dalvik-exchange (dx), zipalign, apksigner, android.jar (API 36).
set -euo pipefail
cd "$(dirname "$0")"
: "${ANDROID_JAR:?path to android.jar (API 36), for the code}" "${RES_JAR:?path to an android.jar that this aapt2 can read, for the resources}" "${AAPT2:?path to aapt2}" "${KEYSTORE:?path to the signing key}" "${KEYPASS:?its password}"
VERSION=1.2 CODE=3
rm -rf build && mkdir -p build/{gen,classes}
sed 's/<manifest /<manifest package="io.github.mt24learning.anesis" /' app/src/main/AndroidManifest.xml > build/AndroidManifest.xml
"$AAPT2" compile --dir app/src/main/res -o build/res.zip
"$AAPT2" link -o build/base.apk -I "$RES_JAR" --manifest build/AndroidManifest.xml --min-sdk-version 26 --target-sdk-version 36 \
  --version-code $CODE --version-name $VERSION -A app/src/main/assets --java build/gen --auto-add-overlay build/res.zip
javac -nowarn -proc:none -source 8 -target 8 -encoding UTF-8 -bootclasspath "$ANDROID_JAR" -d build/classes $(find app/src/main/java build/gen -name '*.java')
dalvik-exchange --dex --min-sdk-version=26 --output=build/classes.dex build/classes
(cd build && zip -q base.apk classes.dex)
zipalign -f 4 build/base.apk build/aligned.apk
apksigner sign --ks "$KEYSTORE" --ks-pass env:KEYPASS --min-sdk-version 26 --out build/Anesis.apk build/aligned.apk
apksigner verify --min-sdk-version 26 --print-certs build/Anesis.apk
# The version for computers, in web/, is this same page with a browser in the place of Android.
python3 web/build.py
