#!/bin/sh
# build-family.sh — familia Emberclaw V5 completa desde la V4 fine auténtica.
# Pipeline: compose -> compact -> triceps -> arm_claws -> pelvis -> tailseam -> eyes_final (open/half/close) -> motion channels
# + verificaciones (32 grupos, soldadura tríceps v5_pro_check, cruces cola-ala con audit).
#
# Uso:  build-family.sh [OUT]            (OUT por defecto: $WORK/out/family-<fecha>)
# Variables (todas opcionales):
#   SRC=...      directorio con los .blood de emberclaw (def. el directorio de este script)
#   V4=...       OBJ V4 fine (def. sources/v4-fine/emberclaw.obj)
#   HEAD_VARIANT=i-head   variante de cabeza para v5_compose (la cabeza actual)
#   HEAD_SRC=dir  CABEZA NUEVA: directorio con v5_head.blood, v5_head_tests.blood, v5_eyes_final.blood
#                 (opcional v5_eyes_final_tests.blood, v5_head_entry.blood). Se copian sobre una copia
#                 de SRC ($OUT/src) antes de construir; SRC original no se toca.
#   RUN_TESTS=1   corre check/test --timeout 240/lint sobre el SRC efectivo antes de construir
#   CHECKS=0      saltar verificaciones finales
#   FROM=compose|compact|tri|claws|pelvis|seam|eyes|lids|channels   reanudar desde una etapa (reusa $OUT)
set -eu
WORK=${WORK:-$HOME/.local/share/draconarium/emberclaw-v5-pro-build}
SRC=${SRC:-$(cd "$(dirname "$0")" && pwd)}
V4=${V4:-$HOME/.local/share/draconarium/sources/v4-fine/emberclaw.obj}
HEAD_VARIANT=${HEAD_VARIANT:-i-head}
OUT=${1:-$WORK/out/family-$(date +%Y%m%d-%H%M%S)}
FROM=${FROM:-compose}
B=${B:-$HOME/.blood/toolchains/v0.0.28/blood}
# Entorno privado, fuera de la raíz de cualquier paquete Blood
PRIV=${PRIV:-$WORK/priv}
mkdir -p "$PRIV/blood-tmp" "$PRIV/blood-db"; chmod 700 "$PRIV" "$PRIV/blood-tmp" "$PRIV/blood-db"
export TMPDIR="$PRIV/blood-tmp" BLOOD_DB="$PRIV/blood-db"
[ -s "$V4" ] || { echo "falta V4: $V4" >&2; exit 2; }
mkdir -p "$OUT"; OUT=$(cd "$OUT" && pwd)
LOG="$OUT/build.log"; : >> "$LOG"
say() { printf '%s | %s\n' "$(date +%H:%M:%S)" "$*" | tee -a "$LOG"; }

if [ -n "${HEAD_SRC:-}" ]; then
  [ "$FROM" = compose ] && rm -rf "$OUT/src"
  if [ ! -d "$OUT/src" ]; then
    mkdir -p "$OUT/src"; cp -r "$SRC"/. "$OUT/src/"
    for f in v5_head.blood v5_head_tests.blood v5_eyes_final.blood v5_eyes_final_tests.blood v5_head_entry.blood; do
      [ -f "$HEAD_SRC/$f" ] && { cp "$HEAD_SRC/$f" "$OUT/src/$f"; say "cabeza nueva: $f"; }
    done
  fi
  SRC="$OUT/src"
fi
# El SRC efectivo es paquete Blood: OUT/src queda dentro de OUT, que NO debe contener caché de Baku.
cd "$SRC"
say "SRC=$SRC V4=$V4 head=$HEAD_VARIANT OUT=$OUT desde=$FROM"

if [ "${RUN_TESTS:-0}" = 1 ]; then
  "$B" check && "$B" lint && "$B" test --timeout 240 || { say "ERROR check/lint/test"; exit 1; }
fi

idx() { case $1 in compose) echo 1;; compact) echo 2;; tri) echo 3;; claws) echo 4;; pelvis) echo 5;; seam) echo 6;; eyes) echo 7;; lids) echo 8;; channels) echo 9;; *) echo 0;; esac; }
stage_ge() { [ "$(idx "$1")" -ge "$(idx "$FROM")" ]; }
run_stage() { # nombre dir_salida cmd...
  n=$1; d=$2; shift 2
  if stage_ge "$n"; then rm -rf "$d"; say "ETAPA $n"; "$B" run "$@" >>"$LOG" 2>&1 || { say "ERROR etapa $n (ver $LOG)"; exit 1; }
  else say "ETAPA $n: reusada"; fi; }

run_stage compose  "$OUT/compose" emberclaw.v5_compose.main -- "$V4" "$OUT/compose" "$HEAD_VARIANT"
run_stage compact  "$OUT/compact" emberclaw.v5_compact_entry.main -- "$OUT/compose/body.obj" "$OUT/compose/emberclaw.obj" "$OUT/compact"
run_stage tri      "$OUT/tri"     emberclaw.v5_triceps_entry.main -- "$OUT/compact/body.obj" "$OUT/compact/emberclaw.obj" "$OUT/tri"
run_stage claws    "$OUT/claws"   emberclaw.v5_arm_claws_entry.main -- "$OUT/tri/body.obj" "$OUT/tri/emberclaw.obj" "$OUT/claws"
run_stage pelvis   "$OUT/pelvis"  emberclaw.v5_pelvis_entry.main -- "$OUT/claws/body.obj" "$OUT/claws/emberclaw.obj" "$OUT/pelvis"
run_stage seam     "$OUT/seam"     emberclaw.v5_tailseam_entry.main -- "$OUT/pelvis/body.obj" "$OUT/pelvis/emberclaw.obj" "$OUT/seam"
run_stage eyes     "$OUT/family"  emberclaw.v5_eyes_final_entry.main -- "$OUT/seam/emberclaw.obj" "$OUT/family"
if stage_ge eyes; then cp "$OUT/seam/body.obj" "$OUT/family/body.obj"; fi   # el cuerpo no cambia en la etapa de ojos
run_stage lids     "$OUT/family-lids" emberclaw.v5_eyes_lid_entry.main -- "$OUT/family/emberclaw.obj" "$OUT/family"
run_stage channels "$OUT/channels" emberclaw.v5_motion_entry.main -- --channels "$OUT/family/body.obj" "$OUT/family/emberclaw.obj" "$OUT/channels"

[ "${CHECKS:-1}" = 1 ] || { say "FIN (sin verificaciones): $OUT/family $OUT/channels"; exit 0; }

# --- verificaciones ---
groups() { awk '/^o /{g=$2} /^f /{seen[g]=1} END{n=0; for(k in seen)n++; print n}' "$1"; }
for f in "$OUT"/family/emberclaw*.obj; do
  n=$(groups "$f"); say "grupos con caras en $(basename "$f"): $n"; [ "$n" = 32 ] || { say "ERROR: se esperaban 32"; exit 1; }
done
say "soldadura tríceps (v5_pro_check)"
"$B" run emberclaw.v5_pro_check.main -- "$OUT/pelvis/body.obj" "$OUT/compact/emberclaw.obj" "$OUT/pelvis/emberclaw.obj" > "$OUT/weld-check.txt" 2>&1 || say "ERROR v5_pro_check"
cat "$OUT/weld-check.txt" | tee -a "$LOG"
say "costura cola-espalda (v5_tailseam_check)"
"$B" run emberclaw.v5_tailseam_check.main -- "$OUT/family/body.obj" "$OUT/family/emberclaw.obj" > "$OUT/tailseam-check.txt" 2>&1 || say "ERROR v5_tailseam_check"
tail -n 25 "$OUT/tailseam-check.txt" | tee -a "$LOG"
say "auditoría de cruces ala/cola/cuerpo (audit)"
AUD=${AUD:-$HOME/.local/share/draconarium/emberclaw-v5-pro2/tools/audit}
( cd "$AUD" && BLOOD_DB="$PRIV/audit-db" "$B" run src/main.blood -- "$OUT/family" > "$OUT/audit-global.txt" 2>>"$LOG" ) || say "ERROR audit"
grep -E 'x tail_[0-9]' "$OUT/audit-global.txt" | awk '{split($4,a,"="); c+=a[2]} END{print "cruces ala-cola (suma crossings, bones/membrane/web/claws x tail_0..6): " c+0}' | tee -a "$LOG"
say "FIN: $OUT/family  $OUT/channels"
