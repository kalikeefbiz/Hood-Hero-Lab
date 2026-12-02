#!/bin/bash
# Rebuild every Southside GLB from scratch: python textures, Blender build + AO bake, pack, share.
# Usage: art/southside/scripts/build_all.sh <repo> [ids...]   (default: every building and street)
# Needs the README pipeline step 1 done (/tmp/lj/tex tileables, /tmp/lj/lib3d.py) and an npm folder
# with @gltf-transform/{core,extensions,functions}, ktx2-encoder, meshoptimizer and sharp in $GTT.
set -e
REPO=$(cd "$1" && pwd); shift
GTT=${GTT:-/tmp/tools}
S=$REPO/art/southside/scripts; OUT=/tmp/lj/out; DST=$REPO/public/assets/southside
BUILDINGS="church community-center tower-a tower-b towers-court rowhouses two-flat two-flat-vacant bungalow vacant-house bando food-mart vacant-store liquor gym auto-repair the-court the-lot back-street-wall"
STREETS="mercy-st no-love-lane back-street-blvd hard-times-rd last-chance-ave"
IDS=${*:-"$BUILDINGS $STREETS"}
mkdir -p $OUT
rm -f $REPO/public/assets/tex/south_*.ktx2     # the kit is re-shared from this build
cp $REPO/art/reservoir/scripts/pack_building.mjs $REPO/art/reservoir/scripts/share_textures.mjs $GTT/
python3 $S/textures.py /tmp/lj/tex
python3 $S/materials.py /tmp/lj/tex
for i in gym food-mart liquor; do python3 $S/interiors.py -- $i /tmp/lj/tex > $OUT/int-$i.log 2>&1; done
build() {
  local id=$1
  if [[ " $STREETS " == *" $id "* ]]; then
    python3 $REPO/art/reservoir/scripts/avenue.py -- $REPO/art/southside/streets.json $id $OUT/$id.blend > $OUT/$id.log 2>&1
  else
    python3 $S/southside.py -- $id $OUT/$id.blend > $OUT/$id.log 2>&1
  fi
  python3 $REPO/art/strip/scripts/bake_export.py -- $OUT/$id.blend $OUT/$id.glb 1024 64 >> $OUT/$id.log 2>&1
  node $GTT/pack_building.mjs $OUT/$id.glb $DST/southside-$id.glb >> $OUT/$id.log 2>&1
  echo "built $id"
}
N=0
for id in $IDS; do build $id & N=$((N+1)); if (( N % 2 == 0 )); then wait; fi; done; wait
node $GTT/share_textures.mjs $REPO/public/assets/tex $(for id in $IDS; do echo $DST/southside-$id.glb; done) | grep -v "^Slice\|^Encoding\|^Total\|^Mode\|^basis"
