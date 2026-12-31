#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"

ANDROID_HOME="${ANDROID_HOME:-${HOME}/Android/Sdk}"
BUILD_TOOLS_DIR="${ANDROID_HOME}/build-tools/36.0.0"
PLATFORM_JAR="${ANDROID_HOME}/platforms/android-36/android.jar"

AAPT2="${BUILD_TOOLS_DIR}/aapt2"
APKSIGNER="${BUILD_TOOLS_DIR}/apksigner"
D8="${BUILD_TOOLS_DIR}/d8"
ZIPALIGN="${BUILD_TOOLS_DIR}/zipalign"

if [[ ! -x "${AAPT2}" || ! -f "${PLATFORM_JAR}" ]]; then
  echo "Android SDK/build-tools 36.0.0 or platform android-36 not found under ${ANDROID_HOME}" >&2
  echo "Set ANDROID_HOME to a valid Android SDK path and try again." >&2
  exit 1
fi

for tool in "${JAVAC:-javac}" "${ZIP:-zip}" "${UNZIP:-unzip}" keytool java; do
  if ! command -v "${tool}" >/dev/null 2>&1; then
    echo "Required tool not found: ${tool}" >&2
    exit 1
  fi
done

VERSION="$(node -p "require(process.argv[1]).version" "${ROOT_DIR}/package.json")"
BUILD_DIR="${SCRIPT_DIR}/build"
ASSETS_DIR="${BUILD_DIR}/assets"
WWW_DIR="${ASSETS_DIR}/www"
COMPILED_RES="${BUILD_DIR}/res-compiled"
GEN_DIR="${BUILD_DIR}/gen"
CLASSES_DIR="${BUILD_DIR}/classes"
DEX_DIR="${BUILD_DIR}/dex"
DIST_DIR="${ROOT_DIR}/dist"
OUT_APK="${DIST_DIR}/Bolkhata-OpenCode.apk"

rm -rf "${BUILD_DIR}"
mkdir -p "${WWW_DIR}" "${COMPILED_RES}" "${GEN_DIR}" "${CLASSES_DIR}" "${DEX_DIR}" "${DIST_DIR}"

WEB_ITEMS=(
  "index.html"
  "manifest.webmanifest"
  "sw.js"
  "app"
  "lib"
  "styles"
  "icons"
)

for item in "${WEB_ITEMS[@]}"; do
  if [[ ! -e "${ROOT_DIR}/${item}" ]]; then
    echo "Missing web asset: ${item}" >&2
    exit 1
  fi
  cp -R "${ROOT_DIR}/${item}" "${WWW_DIR}/${item}"
done

echo "Compiling resources..."
"${AAPT2}" compile --dir "${SCRIPT_DIR}/res" -o "${COMPILED_RES}/resources.zip"

echo "Linking base APK..."
"${AAPT2}" link \
  -o "${BUILD_DIR}/base.apk" \
  -I "${PLATFORM_JAR}" \
  --manifest "${SCRIPT_DIR}/AndroidManifest.xml" \
  -A "${ASSETS_DIR}" \
  --java "${GEN_DIR}" \
  --min-sdk-version 24 \
  --target-sdk-version 36 \
  --version-code 1 \
  --version-name "${VERSION}" \
  --auto-add-overlay \
  "${COMPILED_RES}/resources.zip"

JAVA_FILES=()
while IFS= read -r -d '' java_file; do
  JAVA_FILES+=("${java_file}")
done < <(find "${SCRIPT_DIR}/src" "${GEN_DIR}" -type f -name '*.java' -print0)

echo "Compiling Java (${#JAVA_FILES[@]} files)..."
"${JAVAC:-javac}" \
  -source 8 -target 8 \
  -encoding UTF-8 \
  -classpath "${PLATFORM_JAR}" \
  -d "${CLASSES_DIR}" \
  "${JAVA_FILES[@]}"

CLASS_FILES=()
while IFS= read -r -d '' class_file; do
  CLASS_FILES+=("${class_file}")
done < <(find "${CLASSES_DIR}" -type f -name '*.class' -print0)

echo "Dexing with d8..."
"${D8}" \
  --min-api 24 \
  --lib "${PLATFORM_JAR}" \
  --output "${DEX_DIR}" \
  "${CLASS_FILES[@]}"

if [[ ! -f "${DEX_DIR}/classes.dex" ]]; then
  echo "d8 did not produce classes.dex" >&2
  exit 1
fi

cp "${BUILD_DIR}/base.apk" "${BUILD_DIR}/unsigned.apk"
(
  cd "${DEX_DIR}"
  "${ZIP:-zip}" -q -j "${BUILD_DIR}/unsigned.apk" "classes.dex"
)

echo "Aligning..."
"${ZIPALIGN}" -f 4 "${BUILD_DIR}/unsigned.apk" "${BUILD_DIR}/aligned.apk"

KEYSTORE="${HOME}/.android/debug.keystore"
if [[ ! -f "${KEYSTORE}" ]]; then
  echo "Generating debug keystore at ${KEYSTORE}..."
  mkdir -p "$(dirname "${KEYSTORE}")"
  keytool -genkeypair \
    -keystore "${KEYSTORE}" \
    -storepass android \
    -alias androiddebugkey \
    -keypass android \
    -dname "CN=Android Debug,O=Android,C=US" \
    -keyalg RSA \
    -keysize 2048 \
    -validity 10000 >/dev/null
fi

echo "Signing..."
"${APKSIGNER}" sign \
  --ks "${KEYSTORE}" \
  --ks-key-alias androiddebugkey \
  --ks-pass pass:android \
  --key-pass pass:android \
  --out "${OUT_APK}" \
  "${BUILD_DIR}/aligned.apk"

echo "Verifying signature..."
"${APKSIGNER}" verify --verbose "${OUT_APK}"

SIZE_BYTES="$(wc -c < "${OUT_APK}" | tr -d ' ')"
SIZE_HUMAN="$(du -h "${OUT_APK}" | cut -f1 | tr -d ' ')"
echo "APK: ${OUT_APK}"
echo "Size: ${SIZE_HUMAN} (${SIZE_BYTES} bytes)"
echo "Version: ${VERSION}"
