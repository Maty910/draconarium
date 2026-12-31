#!/bin/sh
set -eu

REPO=/home/ma7ito/dev/blood-projects/draconarium
ROOT=${BAKU_ROOT:-/home/ma7ito/.local/share/draconarium/baku-dev-next}
BLOOD_DIR=${BLOOD_DIR:-/home/ma7ito/.blood/toolchains/v0.0.28}
ASSETS=/home/ma7ito/.local/share/draconarium/emberclaw-v5-release
OUT="$REPO/renders/hito-3/baku/v5/entrega/guardia"
FRAMES="$OUT/frames"
SOURCE="$OUT/render-source.mp4"

export BLOOD_TOOLCHAIN=local
export HOME="$ROOT/guard-v5-diagnostic/home"
export BAKU_PREFIX="$ROOT/baku-dev"
export BAKU_RUNTIME_DIR="$ROOT/rt-v5diag"
export BAKU_CACHE_DIR="$ROOT/guard-v5-diagnostic/cache"
export TMPDIR="$ROOT/guard-v5-diagnostic/tmp"
export BLOOD_DB="$ROOT/guard-v5-diagnostic/blood-db-run"
export BLOOD="$BLOOD_DIR/blood"
export PATH="$ROOT/bin:$BLOOD_DIR:$PATH"
export LD_LIBRARY_PATH="$BAKU_PREFIX/current/lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"

mkdir -p "$HOME" "$BAKU_RUNTIME_DIR" "$BAKU_CACHE_DIR" "$TMPDIR" "$BLOOD_DB" "$FRAMES"
cd "$REPO"

"$ROOT/bin/ba" run studies/baku/guard_v5.blood --root . \
  --arg mode=render --arg dry=false \
  --arg body="$ASSETS/family/body.obj" \
  --arg parts="$ASSETS/family/emberclaw.obj" \
  --arg channels_dir="$ASSETS/channels" \
  --arg blink_half="$ASSETS/family/emberclaw-half.obj" \
  --arg blink_target="$ASSETS/family/emberclaw-close.obj" \
  --arg frames=360 --arg fps=30 --arg start_frame=1 --arg end_frame=360 \
  --arg width=960 --arg height=540 --arg spp=16 --arg device=CPU --arg out="$SOURCE"

ffmpeg -hide_banner -y -i "$SOURCE" -map 0:v:0 -an -r 30 -frames:v 360 \
  -c:v libx264 -preset slow -crf 17 -pix_fmt yuv420p \
  -movflags +faststart "$OUT/guardia-v5-copper.mp4"

for spec in "1:0" "19:18" "22:21" "49:48" "145:144" "180:179" "289:288" "360:359"; do
  frame=${spec%%:*}
  index=${spec#*:}
  ffmpeg -hide_banner -y -i "$OUT/guardia-v5-copper.mp4" \
    -vf "select=eq(n\\,$index)" -frames:v 1 "$FRAMES/frame-$frame.png"
done

cp "$FRAMES/frame-145.png" "$OUT/poster.png"

"$ROOT/bin/ba" render.contact_sheet --json \
  "{\"images\":[\"$FRAMES/frame-1.png\",\"$FRAMES/frame-19.png\",\"$FRAMES/frame-22.png\",\"$FRAMES/frame-49.png\",\"$FRAMES/frame-145.png\",\"$FRAMES/frame-180.png\",\"$FRAMES/frame-289.png\",\"$FRAMES/frame-360.png\"],\"path\":\"$OUT/lamina.png\",\"cols\":4,\"tile_width\":480,\"tile_height\":270,\"labels\":[\"Inicio f1\",\"Parpadeo f19\",\"Cerrado f22\",\"Giro f49\",\"Carga f145\",\"Medio f180\",\"Retorno f289\",\"Final f360\"],\"label_position\":\"above\",\"title\":\"Guard V5 copper · 360 / 30 fps\"}"

sha256sum "$OUT/guardia-v5-copper.mp4" "$OUT/poster.png" "$OUT/lamina.png" > "$OUT/SHA256SUMS.txt"
