#!/bin/bash
# Rebuild the Westside's blockout: Baylor Ave, the streets it joins, and the shops without art yet.
# Usage: art/reservoir/scripts/build_westside.sh [ids...]   (default: everything below)
# Needs the setup at the top of art/strip/scripts/build_street.sh (tileables in /tmp/lj/tex, npm tools in $TOOLS).
set -euo pipefail
REPO=$(cd "$(dirname "$0")/../../.." && pwd); TOOLS=${TOOLS:-/tmp/tools}
S=$REPO/art/reservoir/scripts; A=$REPO/art/reservoir; OUT=/tmp/lj/out; DST=$REPO/public/assets/reservoir
SHOPS="mr-phams laundromat corner-flats check-cashing dollar-store phone-repair"
IDS=${*:-"baylor big-mouth dirty-money no-refund blocc-boy $SHOPS"}
mkdir -p "$OUT"
cp "$REPO/art/strip/scripts/lib3d.py" /tmp/lj/; cp "$S/pack_building.mjs" "$S/share_textures.mjs" "$TOOLS/"
python3 "$S/blockout_fronts.py" "$A/buildings.json" "$A/ref" /tmp/lj/tex
python3 -c "import json;d=json.load(open('$A/buildings.json'));json.dump({k:v for k,v in d.items() if k=='_doc' or v.get('blockout')},open('/tmp/lj/blockout.json','w'))"
python3 "$S/prep_textures.py" /tmp/lj/blockout.json "$A/ref" /tmp/lj/tex > /dev/null
build() {
  local id=$1 file
  case $id in
    baylor) file=baylor-ave;; big-mouth) file=big-mouth-blvd;; dirty-money) file=dirty-money-drive;; no-refund) file=no-refund-road;;
    blocc-boy) file=blocc-boy-blvd;; *) file=$id;; esac
  if [ "$id" = blocc-boy ]; then python3 "$S/blocc_boy_street.py" -- "$OUT/$id.blend"
  elif [[ " $SHOPS " == *" $id "* ]]; then python3 "$S/storefront.py" -- "$A/buildings.json" "$id" "$OUT/$id.blend"
  else python3 "$S/avenue.py" -- "$A/streets.json" "$id" "$OUT/$id.blend"; fi
  python3 "$REPO/art/strip/scripts/bake_export.py" -- "$OUT/$id.blend" "$OUT/$id.glb" "${SIZE:-1024}" 32
  (cd "$TOOLS" && node pack_building.mjs "$OUT/$id.glb" "$OUT/$id.packed.glb" && node share_textures.mjs "$REPO/public/assets/tex" "$OUT/$id.packed.glb")
  cp "$OUT/$id.packed.glb" "$DST/$file.glb"
}
N=0
for id in $IDS; do
  (build "$id" > "$OUT/$id.log" 2>&1 && echo "built $id" || echo "FAILED $id (see $OUT/$id.log)") & N=$((N+1))
  if (( N % 3 == 0 )); then wait; fi
done; wait
