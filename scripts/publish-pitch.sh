#!/usr/bin/env bash
# Copies the UNIHACK pitch deck into the web app so it is served at /pitch (ADR-063 showcase).
# The organiser plays slides from an online link on their own laptop; the recorded demo
# (assets/demo.mp4, optional) plays inside slide 7. Re-run after editing the deck, then rebuild web.
set -euo pipefail
src=docs/presentations/unihack-2026
dst=apps/web/public/pitch
rm -rf "$dst"
mkdir -p "$dst/assets/brand"
cp "$src/prova-unihack.html" "$dst/index.html"
# Served at /pitch (no trailing slash: Next redirects /pitch/ there), so relative assets need a base.
sed -i 's#<head>#<head><base href="/pitch/">#' "$dst/index.html"
cp "$src"/assets/brand/*.png "$dst/assets/brand/"
if [ -f "$src/assets/demo.mp4" ]; then cp "$src/assets/demo.mp4" "$dst/assets/"; else echo "publish-pitch: no assets/demo.mp4 yet, slide 7 shows the static slide"; fi
echo "publish-pitch: $(du -sh "$dst" | cut -f1) in $dst"
