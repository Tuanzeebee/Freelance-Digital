#!/usr/bin/env bash
# Builds and checks the Google Play bundle (ADR-055).
# Needs apps/mobile/android/key.properties and apps/mobile/dart_defines.local.json.
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$root/apps/mobile"

[ -f dart_defines.local.json ] || { echo "apps/mobile/dart_defines.local.json is missing" >&2; exit 1; }

flutter build appbundle --release \
  --dart-define-from-file=dart_defines.local.json \
  --dart-define=PROVA_STORE_BUILD=true

aab=build/app/outputs/bundle/release/app-release.aab
manifest="$(find build/app/intermediates -path '*release*' -name AndroidManifest.xml \
  -path '*merged_manifest*' | head -n 1)"
[ -n "$manifest" ] || { echo "merged manifest not found" >&2; exit 1; }

python "$root/scripts/verify-play-bundle.py" "$aab" "$manifest"
echo "$root/apps/mobile/$aab"
