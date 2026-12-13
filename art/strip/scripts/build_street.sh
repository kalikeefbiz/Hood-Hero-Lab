#!/bin/bash
# Rebuild Lil Bit Lane's street (public/assets/strip/street.glb) and its collision
# (src/strip/generated/lilBitLane.json) from art/strip/scripts/street.py. Reproducible end to end:
#   1. tileable textures come out of the shipped KTX2 files (public/assets/tex, plus the three alpha
#      textures embedded in the current street.glb) as PNGs in /tmp/lj/tex;
#   2. headless Blender (pip install bpy) runs street.py, then bake_export.py bakes AO and exports;
#   3. pack_building.mjs (meshopt + KTX2) and share_textures.mjs (moves the shared tileables out).
# Needs: python3 with bpy; node with @gltf-transform/{core,extensions,functions}, meshoptimizer,
# sharp and ktx2-encoder installed in $TOOLS (default /tmp/tools).
set -euo pipefail
REPO=$(cd "$(dirname "$0")/../../.." && pwd)
TOOLS=${TOOLS:-/tmp/tools}
mkdir -p /tmp/lj/tex /tmp/lj/out /tmp/lj/emb
cp "$REPO/art/strip/scripts/lib3d.py" /tmp/lj/
cp "$REPO/art/reservoir/scripts/pack_building.mjs" "$REPO/art/reservoir/scripts/share_textures.mjs" "$REPO/art/strip/scripts/extract_textures.mjs" "$TOOLS/"
sed 's#/tmp/tools/node_modules/sharp#sharp#' "$REPO/art/southside/scripts/ktx2png.cjs" > "$TOOLS/ktx2png.cjs"
cp "$REPO/public/basis/basis_transcoder.js" /tmp/basis.cjs
( cd "$TOOLS"
  [ -f /tmp/lj/tex/chainlink.png ] || { node extract_textures.mjs "$REPO/public/assets/strip/street.glb" /tmp/lj/emb
    node ktx2png.cjs "$REPO/public/basis" /tmp/lj/tex /tmp/lj/emb/*.ktx2; }
  [ -f /tmp/lj/tex/asphalt_albedo.png ] || node ktx2png.cjs "$REPO/public/basis" /tmp/lj/tex "$REPO"/public/assets/tex/*.ktx2 )
( cd /tmp/lj
  python3 "$REPO/art/strip/scripts/street.py" -- /tmp/lj/out/street.blend "$REPO/src/strip/generated/lilBitLane.json"
  python3 "$REPO/art/strip/scripts/bake_export.py" -- /tmp/lj/out/street.blend /tmp/lj/out/street.glb 1024 32 )
( cd "$TOOLS"
  node pack_building.mjs /tmp/lj/out/street.glb /tmp/lj/out/street.packed.glb
  # Shared tileables already in public/assets/tex are referenced, never rewritten.
  node share_textures.mjs "$REPO/public/assets/tex" /tmp/lj/out/street.packed.glb )
cp /tmp/lj/out/street.packed.glb "$REPO/public/assets/strip/street.glb"
ls -la "$REPO/public/assets/strip/street.glb"
