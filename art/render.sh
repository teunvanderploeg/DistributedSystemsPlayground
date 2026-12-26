#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
if [ -z "${BLENDER:-}" ]; then
  BLENDER=blender
  if [ -x /Applications/Blender.app/Contents/MacOS/Blender ]; then
    BLENDER=/Applications/Blender.app/Contents/MacOS/Blender
  fi
fi
"$BLENDER" --background --factory-startup --python-exit-code 1 --python art/rack.py
mkdir -p public/hardware
for state in follower leader candidate offline; do
  cwebp -quiet -m 6 -q 93 -alpha_q 100 -sharp_yuv ".capture/$state.png" -o "public/hardware/$state.webp"
done
