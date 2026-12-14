#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
export OMP_NUM_THREADS="${OMP_NUM_THREADS:-4}"
export SIZE="${SIZE:-2048}"
mkdir -p build
export BLENDER_USER_EXTENSIONS="$PWD/build/extensions"
mkdir -p "$BLENDER_USER_EXTENSIONS"
target=../../apps/design-preview/public/assets/house
mkdir -p "$target"
blender --background --factory-startup --threads "$OMP_NUM_THREADS" --python-exit-code 2 --python lake.py
g++ -std=c++17 -Wall -O3 -ffast-math -fopenmp -I"${EMBREE_INCLUDE:-/usr/include}" bake.cpp -l:libembree4.so.4 -o build/bake
build/bake "${RAYS:-256}"
python3 pack.py
g++ -std=c++17 -Wall -O3 grain.cpp -o build/grain
build/grain | ffmpeg -y -loglevel error -f rawvideo -s 1024x1024 -pix_fmt rgb24 -i - -frames:v 1 -lossless 1 "$target/detail.webp"
ffmpeg -y -loglevel error -f rawvideo -s "${SIZE}x${SIZE}" -pix_fmt rgb24 -i build/irradiance.rgb -frames:v 1 -lossless 1 "$target/light.webp"
du -h "$target"/*
