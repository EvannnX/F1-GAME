#!/bin/zsh
# home-film.sh <shanghai-final.mp4> <out.mp4>: the moving picture behind the main menu, cut from the Shanghai film.
# Each part is <first frame>:<last frame> of the film.
parts=(1064:1098 541:596 1222:1248 1702:1758 1806:1864 1654:1696 1592:1618 1942:2002)
f=""; j=""; n=0
for p in $parts; do f+="[0:v]trim=start_frame=${p%:*}:end_frame=${p#*:},setpts=PTS-STARTPTS[v$n];"; j+="[v$n]"; n=$((n+1)); done
ffmpeg -loglevel error -y -i $1 -an -filter_complex "${f}${j}concat=n=$n:v=1,crop=1920:804,scale=1376:576:flags=lanczos,format=yuv420p" -c:v libx264 -preset veryslow -tune film -crf 31 -movflags +faststart $2
