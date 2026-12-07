#!/bin/bash
# Deformation captures for review: Cycles clay renders of the GAME skeleton and mesh (what three.js plays).
#   BL=<blender python> ./captures.sh game.blend out_dir
set -e
BL=${BL:?set BL to the Blender python}; G=$1; O=$2; T=$O/tiles; mkdir -p $T
D=$(cd "$(dirname "$0")" && pwd)
R() { $BL $D/render_views.py -- $G $T/$1 --size ${SIZE:-300} --samples ${SAMPLES:-14} "${@:2}" 2>&1 | grep TILES | cut -d' ' -f2-; }
S() { python3 $D/sheet.py $O/$1.png $2 "${@:3}"; }
S 01_rest 4 $(R rest --views front,side,back,3q)
S 02_squat_jump 6 $(R sq --action Squat --frames 1,20,34,60 --views side) $(R sqf --action Squat --frames 34 --views front,3q) \
  $(R jp --action Jump --frames 1,10,16,22,28,40 --views side)
S 03_walk_run_sprint 4 $(R wk --action Walk --frames 1,9,17,25 --views side) $(R rn --action Run --frames 1,6,12,17 --views side) \
  $(R sp --action Sprint --frames 1,6,11,16 --views side) $(R wk3 --action Walk --frames 1,17 --views 3q,front)
S 04_turns 4 $(R tl --action TurnLeft --frames 1,14,28,50 --views 3q) $(R tr --action TurnRight --frames 1,14,28,50 --views 3q)
S 05_head_neck 5 $(R hn --action HeadNeck --frames 20,40,70,85,115 --views front --focus 0,0,1.45,1.3)
S 06_arms_shoulders_elbows 4 $(R ar --action Arms --frames 25,45,65,85,105,125,145,170 --views front) \
  $(R arc --action Arms --frames 85,105,145,170 --views 3q --focus 0.25,0,1.3,1.1)
S 07_hips_knees 4 $(R hk --action HipKnee --frames 30,48,66,84 --views 3q) $(R hkc --action HipKnee --frames 30,48,66,84 --views 3q --focus 0,0,0.75,1.5)
S 08_weapon_low_aim 4 $(R wl --action RunWeaponLow --frames 1,6,12,17 --views side) $(R am --action AimRaised --frames 30 --views front,side,3q,back)
rm -rf $T
