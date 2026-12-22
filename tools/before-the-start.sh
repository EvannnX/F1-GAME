#!/bin/zsh
# before-the-start.sh <shanghai-final-no-music.mp4> <out.mp4>: close views on the grid, shown while a race loads.
# None of them shows which circuit it is. Each part is <first frame>:<last frame>; the sound runs through.
parts=(120:142 150:172 180:201 210:232 240:262 384:405)
f=""; j=""; n=0
for p in $parts; do f+="[0:v]trim=start_frame=${p%:*}:end_frame=${p#*:},setpts=PTS-STARTPTS[v$n];"; j+="[v$n]"; n=$((n+1)); done
ffmpeg -loglevel error -y -i $1 -filter_complex "${f}${j}concat=n=$n:v=1,crop=1920:804,scale=1720:720:flags=lanczos,format=yuv420p[v];[0:a]atrim=5:10.5,asetpts=PTS-STARTPTS,volume=5dB[a]" -map "[v]" -map "[a]" -shortest -c:v libx264 -preset slow -crf 25 -c:a aac -b:a 128k -movflags +faststart $2
