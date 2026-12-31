#!/bin/sh
set -eu

REPO=/home/ma7ito/dev/blood-projects/draconarium
ROOT=${BAKU_ROOT:-/home/ma7ito/.local/share/draconarium/baku-dev-next}
BLOOD_DIR=${BLOOD_DIR:-/home/ma7ito/.blood/toolchains/v0.0.28}
OUT="$REPO/renders/hito-3/baku/v5/entrega/diagnostico"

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

mkdir -p "$HOME" "$BAKU_RUNTIME_DIR" "$BAKU_CACHE_DIR" "$TMPDIR" "$BLOOD_DB" "$OUT"
cd "$REPO"

"$ROOT/bin/ba" run renders/hito-3/baku/v5/entrega/diagnostico/guard_v5_sparse_diag.blood --root . \
  --arg mode=preview --arg dry=false \
  --arg body=/home/ma7ito/.local/share/draconarium/emberclaw-v5-release/family/body.obj \
  --arg parts=/home/ma7ito/.local/share/draconarium/emberclaw-v5-release/family/emberclaw.obj \
  --arg channels_dir=/home/ma7ito/.local/share/draconarium/emberclaw-v5-release/channels \
  --arg blink_half=/home/ma7ito/.local/share/draconarium/emberclaw-v5-release/family/emberclaw-half.obj \
  --arg blink_target=/home/ma7ito/.local/share/draconarium/emberclaw-v5-release/family/emberclaw-close.obj \
  --arg frames=360 --arg fps=30 --arg start_frame=1 --arg end_frame=360 \
  --arg width=480 --arg height=270 --arg spp=4 --arg device=CPU --arg out="$OUT"

"$ROOT/bin/ba" render.contact_sheet --json \
  "{\"images\":[\"$OUT/frame-1.png\",\"$OUT/frame-19.png\",\"$OUT/frame-21.png\",\"$OUT/frame-22.png\",\"$OUT/frame-25.png\",\"$OUT/frame-28.png\",\"$OUT/frame-49.png\",\"$OUT/frame-145.png\",\"$OUT/frame-360.png\"],\"path\":\"$OUT/lamina.png\",\"cols\":3,\"tile_width\":480,\"tile_height\":270,\"labels\":[\"Inicio f1\",\"Abierto f19\",\"Medio f21\",\"Cerrado f22\",\"Reabre f25\",\"Abierto f28\",\"Giro f49\",\"Carga f145\",\"Final f360\"],\"label_position\":\"above\",\"title\":\"Guard V5 copper · 360 / 30 fps\"}"
