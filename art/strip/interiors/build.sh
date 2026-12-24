#!/usr/bin/env bash
# Rebuild Lil Jay's Market's inside: pictures, room, baked light, collision, packed GLB (docs/INTERIORS.md).
#   art/strip/interiors/build.sh [work dir]
# Needs: pip install bpy opencv-python-headless pillow, and a tools folder ($TOOLS, default /tmp/tools) with
#   npm i @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions ktx2-encoder meshoptimizer sharp
# Painted pictures in pictures/ (shelf.png, cooler.png, backwall.png at 3:2, signs.png square, 3 by 3) replace the stand-ins.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; repo="$(cd "$here/../../.." && pwd)"
work="${1:-/tmp/store-interior}"; tools="${TOOLS:-/tmp/tools}"
mkdir -p "$work/pics"
[ -f "$work/pics/backwall.png" ] || python3 "$here/goods.py" -- "$work/pics"
python3 "$here/store.py" -- "$work/pics" "$work/store.glb" "$repo/src/strip/generated/lilJaysInterior.json" 1024 64
cp "$here/pack.mjs" "$tools/pack_room.mjs"
(cd "$tools" && node pack_room.mjs "$work/store.glb" "$repo/public/assets/strip/lil-jays-inside.glb")
ls -la "$repo/public/assets/strip/lil-jays-inside.glb"
