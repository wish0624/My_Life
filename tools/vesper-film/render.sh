#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p build
export OMP_NUM_THREADS="${OMP_NUM_THREADS:-4}"
blender --background --factory-startup --threads "$OMP_NUM_THREADS" --python-exit-code 2 --python stage.py
for name in dawn sky; do
    ffmpeg -nostdin -loglevel error -y -i "assets/$name.png" -f rawvideo -pix_fmt rgb24 "build/$name.rgb"
done
g++ -std=c++17 -Wall -O3 -ffast-math -march=native -fopenmp light.cpp -o build/light
for mode in wide portrait; do
    if [[ "$mode" == wide ]]; then
        name=vesper-worlds
        view=()
        vf=''
        rate=7300k
    else
        name=vesper-portrait
        view=(portrait)
        vf='crop=720:900:440:0,'
        rate=3450k
    fi
    build/light 0 720 1 "${view[@]}" | ffmpeg -nostdin -hide_banner -loglevel error -y \
        -f rawvideo -vcodec rawvideo -s 1600x900 -pix_fmt rgb24 -framerate 30 -i - \
        -vf "${vf}scale=out_color_matrix=bt709:out_range=tv,format=yuv420p" \
        -color_primaries bt709 -colorspace bt709 -color_trc bt709 -an -c:v libx264 -threads 3 \
        -preset medium -crf 17 -maxrate "$rate" -bufsize "$rate" -g 60 -movflags +faststart "build/$name.mp4"
    ffmpeg -loglevel error -y -i "build/$name.mp4" -frames:v 1 -q:v 2 "build/$name-poster.jpg"
    du -h build/"$name"*
done
