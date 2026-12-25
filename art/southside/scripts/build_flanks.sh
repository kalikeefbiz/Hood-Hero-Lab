#!/bin/bash
# Rebuild South-West and South-East: street pieces, lots and src/strip/southFlanksMap.ts.
# Usage: art/southside/scripts/build_flanks.sh [piece ids from flank_streets.json...]   (default: all of them)
# Needs the setup at the top of art/strip/scripts/build_street.sh (tileables in /tmp/lj/tex, npm tools and gltfpack in $TOOLS).
set -euo pipefail
REPO=$(cd "$(dirname "$0")/../../.." && pwd); TOOLS=${TOOLS:-/tmp/tools}; OUT=/tmp/lj/out; DST=$REPO/public/assets/southside
export PATH=$PATH:$TOOLS/node_modules/.bin PYTHONDONTWRITEBYTECODE=1
IDS=${*:-"southwest-street southeast-street southeast-lower-street southwest-ends southeast-ends"}
mkdir -p "$OUT"
cp "$REPO/art/strip/scripts/lib3d.py" /tmp/lj/; cp "$REPO/art/reservoir/scripts/"{pack_building,share_textures}.mjs "$TOOLS/"
(cd "$REPO/art/streets" && python3 south_lots.py)
python3 "$REPO/art/southside/scripts/gen_flanks.py" "$REPO"
build() {
  python3 "$REPO/art/eastside/scripts/avenue.py" -- "$REPO/art/southside/flank_streets.json" "$1" "$OUT/$1.blend"
  python3 "$REPO/art/strip/scripts/bake_export.py" -- "$OUT/$1.blend" "$OUT/$1.glb" 1024 32
  (cd "$TOOLS" && node pack_building.mjs "$OUT/$1.glb" "$OUT/$1.packed.glb" && node share_textures.mjs "$REPO/public/assets/tex" "$OUT/$1.packed.glb")
  cp "$OUT/$1.packed.glb" "$DST/$1.glb"
}
for id in $IDS; do
  (build "$id" > "$OUT/$id.log" 2>&1 && echo "built $id" || echo "FAILED $id (see $OUT/$id.log)") &
  while (( $(jobs -rp | wc -l) >= 3 )); do wait -n || true; done
done; wait
