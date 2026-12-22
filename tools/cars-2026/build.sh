#!/bin/sh
# usage: build.sh <modules folder> <folder with the exported cars> [car ...]   (three cars at a time)
# Full car: every triangle is kept, because the paint and the logos crease as soon as the surface under them moves.
# Opponent: only what has no print on it gets lighter, and what sits inside the cockpit is left out.
set -e
modules=$1; cars=$2; shift 2
[ $# -gt 0 ] || set -- aston audi cadillac ferrari mclaren mercedes rb redbull williams
root=$(cd "$(dirname "$0")/../.." && pwd)
printf '%s\n' "$@" | xargs -P3 -n1 sh -c '
  node "$1/tools/perf/optimize-glb.mjs" --modules="$2" --in="$3/$4.glb" --out="$1/pages-build212/assets/car-$4-b214.glb" \
    --kind=car --simplify=off --maxTex=2048 --quality=84 --uvBits=16
  node "$1/tools/perf/optimize-glb.mjs" --modules="$2" --in="$3/$4.glb" --out="$1/pages-build212/assets/car-$4-race-b214.glb" \
    --kind=car --baseError=0.001 --sceneryError=0.001 --normalWeight=1 --maxTex=1024 --quality=78 --uvBits=16 \
    --exact="paint|livery|cha[s]+is|decal|number|detail|sidewall|tire_sides|mirror" \
    --drop="steer|_sw|sw_|rtt_|lcd|kers|cinture|clearled|indicator|revs|tag_drs|cockpit_metal"
' sh "$root" "$modules" "$cars"
