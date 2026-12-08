#!/usr/bin/env bash
# Build Streets 3 (Lorena Rd), 4 (Santa Rosa St), and 5 (Guapa Rd) + side-by-side review plates.
set -e
export PYTHONDONTWRITEBYTECODE=1
PY=/tmp/bpy-venv/bin/python
ART="${1:-/tmp/eastside/sbs}"
mkdir -p "$ART"

bake_pack_preview() {
  local bid="$1"
  local samples="${2:-48}"
  local do_preview="${3:-1}"
  $PY art/strip/scripts/bake_export.py -- "/tmp/eastside/out/${bid}.blend" "/tmp/eastside/out/${bid}.glb" 1024 "$samples"
  (cd /tmp/eastside-tools && node pack_building.mjs "/tmp/eastside/out/${bid}.glb" "/home/antigravity/kalikeefbiz/Hood-Hero-Lab/public/assets/eastside/${bid}.glb")
  (cd /tmp/eastside-tools && node share_textures_readonly.mjs "/home/antigravity/kalikeefbiz/Hood-Hero-Lab/public/assets/tex" "/home/antigravity/kalikeefbiz/Hood-Hero-Lab/public/assets/eastside/${bid}.glb")
  if [ "$do_preview" = "1" ]; then
    $PY art/eastside/scripts/preview.py -- "/tmp/eastside/out/${bid}.blend" "/tmp/eastside/preview/${bid}"
  fi
}

case "${2:-all}" in
  street3)
    echo "=== STREET 3: LORENA RD ==="
    $PY art/eastside/scripts/courtyard_apts.py -- art/eastside/ref /tmp/eastside/out/rio-courtyard.blend
    bake_pack_preview rio-courtyard 48 1
    $PY art/eastside/scripts/storefront.py -- art/eastside/guide_buildings.json rio-apt-1426 /tmp/eastside/out/rio-apt-1426.blend
    bake_pack_preview rio-apt-1426 48 1
    $PY art/eastside/scripts/avenue.py -- art/eastside/streets.json lorena-rd /tmp/eastside/out/lorena-rd.blend
    bake_pack_preview lorena-rd 32 0
    $PY art/eastside/scripts/side_by_side.py art/eastside/ref/owner/standalone-courtyard-apartments.png /tmp/eastside/preview/rio-courtyard_q34.png /tmp/eastside/preview/rio-courtyard_street.png art/eastside/preview/sbs-rio-courtyard.jpg "Courtyard Apartments (rio.courtyard)"
    $PY art/eastside/scripts/side_by_side.py art/eastside/ref/front-rio-apt-1426.png /tmp/eastside/preview/rio-apt-1426_q34.png /tmp/eastside/preview/rio-apt-1426_street.png art/eastside/preview/sbs-rio-apt-1426.jpg "Courtyard Apt 1426"
    cp art/eastside/preview/sbs-rio-courtyard.jpg art/eastside/preview/sbs-rio-apt-1426.jpg "$ART/"
    echo "STREET 3 DONE"
    ;;
  street4a)
    echo "=== STREET 4A: SANTA ROSA ST MULTI-UNIT ==="
    for bid in rio-duplex-1508 rio-terracotta-apt; do
      $PY art/eastside/scripts/storefront.py -- art/eastside/guide_buildings.json "$bid" "/tmp/eastside/out/${bid}.blend"
      bake_pack_preview "$bid" 48 1
    done
    $PY art/eastside/scripts/side_by_side.py art/eastside/ref/front-rio-duplex-1508.png /tmp/eastside/preview/rio-duplex-1508_q34.png /tmp/eastside/preview/rio-duplex-1508_street.png art/eastside/preview/sbs-rio-duplex-1508.jpg "Stucco Duplex 1508/1510"
    $PY art/eastside/scripts/side_by_side.py art/eastside/ref/front-rio-terracotta-apt.png /tmp/eastside/preview/rio-terracotta-apt_q34.png /tmp/eastside/preview/rio-terracotta-apt_street.png art/eastside/preview/sbs-rio-terracotta-apt.jpg "Terracotta Multi-Unit"
    cp art/eastside/preview/sbs-rio-duplex-1508.jpg art/eastside/preview/sbs-rio-terracotta-apt.jpg "$ART/"
    echo "STREET 4A DONE"
    ;;
  street4b)
    echo "=== STREET 4B: SANTA ROSA ST HOMES + ROAD ==="
    for hid in rio-home-blue-stucco rio-home-corner-bungalow rio-home-courtyard-end; do
      $PY art/eastside/scripts/rio_homes.py -- "$hid" "/tmp/eastside/out/${hid}.blend"
      bake_pack_preview "$hid" 48 1
    done
    $PY art/eastside/scripts/avenue.py -- art/eastside/streets.json santa-rosa-st /tmp/eastside/out/santa-rosa-st.blend
    bake_pack_preview santa-rosa-st 32 0
    $PY art/eastside/scripts/side_by_side.py art/eastside/ref/master/eastside-material-board.jpg /tmp/eastside/preview/rio-home-blue-stucco_q34.png /tmp/eastside/preview/rio-home-blue-stucco_street.png art/eastside/preview/sbs-rio-home-blue-stucco.jpg "Rio Home: Blue Stucco (home.rio.1)"
    $PY art/eastside/scripts/side_by_side.py art/eastside/ref/master/eastside-material-board.jpg /tmp/eastside/preview/rio-home-corner-bungalow_q34.png /tmp/eastside/preview/rio-home-corner-bungalow_street.png art/eastside/preview/sbs-rio-home-corner-bungalow.jpg "Rio Home: Corner Bungalow (home.rio.2)"
    $PY art/eastside/scripts/side_by_side.py art/eastside/ref/master/eastside-material-board.jpg /tmp/eastside/preview/rio-home-courtyard-end_q34.png /tmp/eastside/preview/rio-home-courtyard-end_street.png art/eastside/preview/sbs-rio-home-courtyard-end.jpg "Rio Home: Courtyard End (home.rio.3)"
    cp art/eastside/preview/sbs-rio-home-*.jpg "$ART/"
    echo "STREET 4B DONE"
    ;;
  homes)
    echo "=== REBUILD FIXED RIO HOMES ==="
    for hid in rio-home-blue-stucco rio-home-corner-bungalow rio-home-courtyard-end; do
      $PY art/eastside/scripts/rio_homes.py -- "$hid" "/tmp/eastside/out/${hid}.blend"
      bake_pack_preview "$hid" 48 1
    done
    $PY art/eastside/scripts/side_by_side.py art/eastside/ref/master/eastside-material-board.jpg /tmp/eastside/preview/rio-home-blue-stucco_q34.png /tmp/eastside/preview/rio-home-blue-stucco_street.png art/eastside/preview/sbs-rio-home-blue-stucco.jpg "Rio Home: Blue Stucco (home.rio.1)"
    $PY art/eastside/scripts/side_by_side.py art/eastside/ref/master/eastside-material-board.jpg /tmp/eastside/preview/rio-home-corner-bungalow_q34.png /tmp/eastside/preview/rio-home-corner-bungalow_street.png art/eastside/preview/sbs-rio-home-corner-bungalow.jpg "Rio Home: Corner Bungalow (home.rio.2)"
    $PY art/eastside/scripts/side_by_side.py art/eastside/ref/master/eastside-material-board.jpg /tmp/eastside/preview/rio-home-courtyard-end_q34.png /tmp/eastside/preview/rio-home-courtyard-end_street.png art/eastside/preview/sbs-rio-home-courtyard-end.jpg "Rio Home: Courtyard End (home.rio.3)"
    cp art/eastside/preview/sbs-rio-home-*.jpg "$ART/"
    echo "HOMES REBUILD DONE"
    ;;
  street5)
    echo "=== STREET 5: GUAPA RD + CERVEZA BLVD TRIM ==="
    $PY art/eastside/scripts/warehouse_4dock.py -- art/eastside/ref /tmp/eastside/out/rio-warehouse.blend
    bake_pack_preview rio-warehouse 48 1
    $PY art/eastside/scripts/avenue.py -- art/eastside/streets.json guapa-rd /tmp/eastside/out/guapa-rd.blend
    bake_pack_preview guapa-rd 32 0
    $PY art/eastside/scripts/avenue.py -- art/eastside/streets.json cerveza-blvd /tmp/eastside/out/cerveza-blvd.blend
    bake_pack_preview cerveza-blvd 32 0
    $PY art/eastside/scripts/side_by_side.py art/eastside/ref/owner/standalone-warehouse-4dock.png /tmp/eastside/preview/rio-warehouse_q34.png /tmp/eastside/preview/rio-warehouse_street.png art/eastside/preview/sbs-rio-warehouse.jpg "Rio Gabriel Freight Warehouse (4-Dock)"
    cp art/eastside/preview/sbs-rio-warehouse.jpg "$ART/"
    echo "STREET 5 DONE"
    ;;
esac
