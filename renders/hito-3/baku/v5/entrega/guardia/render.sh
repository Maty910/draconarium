#!/bin/sh
# Render reanudable de la guardia V5 con look pro. Uso: render.sh [START END] (def. 1 360). Relanzar = reanudar.
# Variables: FAMILY_DIR CHANNELS_DIR (def. emberclaw-v5-pro2), W H SPP, LIGHTS=lamps|studio (def. lamps), CHUNK. Usar un frames/png nuevo o vacío: se reutilizan PNG válidos.
# CHUNK=360 (def.) tamaño de tramo; FAMILY_DIR / CHANNELS_DIR eligen la familia OBJ.
# VIDEO (def. guardia-v5-pro2.mp4) nombra el video; CLEAN=1 borra al final los PNG que no usan el póster ni la lámina. Al ensamblar registra el SSIM del cierre 360->1.
# BAKU_ROOT (def. ~/.local/share/draconarium/baku-dev-next, Baku dev-151; ver studies/baku/RESTORE.md) y BLOOD_DIR (def. ~/.blood/toolchains/v0.0.28) eligen ba y Blood 0.0.28.
set -u
REPO=/home/ma7ito/dev/blood-projects/draconarium
ROOT=${BAKU_ROOT:-/home/ma7ito/.local/share/draconarium/baku-dev-next}
BLOOD_DIR=${BLOOD_DIR:-/home/ma7ito/.blood/toolchains/v0.0.28}
ASSETS=${ASSETS:-/home/ma7ito/.local/share/draconarium/emberclaw-v5-pro2}
FAMILY_DIR=${FAMILY_DIR:-$ASSETS/family}
CHANNELS_DIR=${CHANNELS_DIR:-$ASSETS/channels}
OUT="$REPO/renders/hito-3/baku/v5/entrega/guardia"
VIDEO=${VIDEO:-guardia-v5-pro2.mp4}
PNG="$OUT/frames/png"; LOGS="$OUT/logs"; PROG="$OUT/progreso.txt"
SCENE=renders/hito-3/baku/v5/entrega/guardia/scene/guard_v5_render.blood
FIRST=${1:-1}; LAST=${2:-360}; CHUNK=${CHUNK:-360}
PRIV="$ROOT/guard-v5-final"
mkdir -p "$PNG" "$LOGS"

LOCK="$OUT/.render.lock"
if ! mkdir "$LOCK" 2>/dev/null; then
  op=$(cat "$LOCK/pid" 2>/dev/null || echo 0)
  if kill -0 "$op" 2>/dev/null; then echo "Ya hay un render en curso (pid $op)" >&2; exit 3; fi
  rm -rf "$LOCK"; mkdir "$LOCK"
fi
echo $$ > "$LOCK/pid"
trap 'kill ${PP:-0} 2>/dev/null; rm -rf "$LOCK"' EXIT INT TERM

log() { printf '%s | %s\n' "$(date +%H:%M:%S)" "$*" | tee -a "$PROG"; }

export BLOOD_TOOLCHAIN=local
export HOME="$PRIV/home"
export BAKU_PREFIX="$ROOT/baku-dev"
export BAKU_RUNTIME_DIR="$PRIV/rt"
export BAKU_CACHE_DIR="$PRIV/cache"
export TMPDIR="$PRIV/tmp"
export BLOOD_DB="$PRIV/blood-db"
export BLOOD="$BLOOD_DIR/blood"
export PATH="$ROOT/bin:$BLOOD_DIR:$PATH"
export LD_LIBRARY_PATH="$BAKU_PREFIX/current/lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
mkdir -p "$HOME" "$BAKU_RUNTIME_DIR" "$BAKU_CACHE_DIR" "$TMPDIR" "$BLOOD_DB"
chmod 700 "$PRIV" "$HOME" "$BAKU_RUNTIME_DIR" "$BAKU_CACHE_DIR" "$TMPDIR" "$BLOOD_DB"
cd "$REPO"

valid() { vf=$(printf "%s/frame-%04d.png" "$PNG" "$1"); [ -s "$vf" ] && ffprobe -v error -select_streams v:0 -show_entries stream=width,height -of csv=p=0 "$vf" 2>/dev/null | grep -qx "${W:-960},${H:-540}"; }

T0=$(date +%s); DONE0=0; n=$FIRST
while [ $n -le $LAST ]; do valid $n && DONE0=$((DONE0+1)); n=$((n+1)); done
TOTAL=$((LAST-FIRST+1))
log "INICIO rango $FIRST-$LAST ya validos $DONE0/$TOTAL chunk=$CHUNK"

# poller: escribe una línea en progreso.txt por cada cuadro nuevo (revisa cada 2 s) y una de SETUP cada 60 s hasta el primero; no depende de stdout de ba
poll() { # $1=f $2=e $3=start epoch
  last=$DONE0; ticks=0; while :; do sleep 2; ticks=$((ticks+1)); now=$(date +%s)
    have=0; k=$FIRST; while [ $k -le $LAST ]; do [ -s "$(printf '%s/frame-%04d.png' "$PNG" $k)" ] && have=$((have+1)); k=$((k+1)); done
    new=$((have-DONE0)); el=$((now-T0))
    if [ $have -gt $last ]; then last=$have; spf=$((el/new)); eta=$(( (TOTAL-have)*spf/60 )); log "RENDER hechos $have/$TOTAL | tramo $1-$2 | $((now-$3))s en tramo | ~${spf}s/cuadro (incluye setup) | ETA ~${eta}min"
    elif [ $new -le 0 ] && [ $((ticks % 30)) -eq 0 ]; then log "SETUP tramo $1-$2: preparando escena (keyeo de 360 cuadros), $((now-$3))s transcurridos, sin cuadros aun"; fi
  done; }

f=$FIRST
while [ $f -le $LAST ]; do
  if valid $f; then f=$((f+1)); continue; fi
  e=$f
  while [ $((e+1)) -le $LAST ] && [ $((e-f+1)) -lt $CHUNK ] && ! valid $((e+1)); do e=$((e+1)); done
  log "TRAMO $f-$e: arrancando (setup de escena + render)"
  S=$(date +%s); LOGF="$LOGS/tramo-$f-$e.log"
  poll $f $e $S & PP=$!
  "$ROOT/bin/ba" run $SCENE --root . \
    --arg mode=render --arg dry=false --arg skip_verify=true \
    --arg body="$FAMILY_DIR/body.obj" --arg parts="$FAMILY_DIR/emberclaw.obj" \
    --arg channels_dir="$CHANNELS_DIR" --arg blink_half="$FAMILY_DIR/emberclaw-half.obj" \
    --arg blink_target="$FAMILY_DIR/emberclaw-close.obj" \
    --arg frames=360 --arg fps=30 --arg start_frame=$f --arg end_frame=$e \
    --arg width=${W:-960} --arg height=${H:-540} --arg spp=${SPP:-16} --arg device=CPU ${LIGHTS:+--arg lights=$LIGHTS} ${STUDIO_K:+--arg studio_k=$STUDIO_K} --arg out="$PNG" >"$LOGF" 2>&1
  rc=$?; kill $PP 2>/dev/null; wait $PP 2>/dev/null
  bad=0; k=$f; while [ $k -le $e ]; do valid $k || bad=1; k=$((k+1)); done
  if [ $bad = 1 ]; then log "ERROR tramo $f-$e incompleto (rc=$rc); ver $LOGF. Relanzar render.sh reanuda."; exit 1; fi
  log "TRAMO $f-$e OK en $(( $(date +%s)-S ))s"
  f=$((e+1))
done
log "RENDER COMPLETO $(( $(date +%s)-T0 ))s"
[ "$FIRST" = 1 ] && [ "$LAST" = 360 ] || { log "rango parcial: sin ensamblado"; exit 0; }

# ensamblado
log "ENSAMBLE: ffmpeg"
ffmpeg -hide_banner -loglevel error -y -framerate 30 -i "$PNG/frame-%04d.png" -map 0:v:0 -an \
  -c:v libx264 -preset slow -crf 17 -pix_fmt yuv420p -r 30 -frames:v 360 -movflags +faststart "$OUT/$VIDEO" || { log "ERROR ffmpeg"; exit 1; }
cp "$PNG/frame-0145.png" "$OUT/poster.png"
im=""; for fr in 1 19 22 49 145 180 289 360; do p=$(printf '%s/frame-%04d.png' "$PNG" $fr); im="$im\"$p\","; done; im=${im%,}
log "ENSAMBLE: lámina"
"$ROOT/bin/ba" render.contact_sheet --json \
  "{\"images\":[$im],\"path\":\"$OUT/lamina.png\",\"cols\":4,\"tile_width\":480,\"tile_height\":270,\"labels\":[\"Inicio f1\",\"Parpadeo f19\",\"Cerrado f22\",\"Giro f49\",\"Carga f145\",\"Medio f180\",\"Retorno f289\",\"Final f360\"],\"label_position\":\"above\",\"title\":\"Guard V5 pro2 · 360 / 30 fps\"}" >>"$LOGS/lamina.log" 2>&1 || { log "ERROR lámina"; exit 1; }
( cd "$OUT" && sha256sum "$VIDEO" poster.png lamina.png > SHA256SUMS )
for pr in "360 1" "359 360" "1 2"; do set -- $pr; s=$(ffmpeg -hide_banner -i "$(printf '%s/frame-%04d.png' "$PNG" $1)" -i "$(printf '%s/frame-%04d.png' "$PNG" $2)" -lavfi ssim -f null - 2>&1 | grep -o 'All:[0-9.]*' | tail -n 1); log "SSIM cuadros $1 vs $2: ${s:-n/d}"; done
if [ "${CLEAN:-0}" = 1 ]; then k=1; while [ $k -le 360 ]; do case $k in 1|19|22|49|145|180|289|360) ;; *) rm -f "$(printf '%s/frame-%04d.png' "$PNG" $k)";; esac; k=$((k+1)); done; log "CLEAN: PNG borrados salvo los del póster y la lámina"; fi
log "FIN: $OUT/$VIDEO"
