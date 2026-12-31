# V5 pro family, round 2 (current production, 2026-12-31)

Released at `~/.local/share/draconarium/emberclaw-v5-pro2/{family,channels}` (`SHA256SUMS` inside;
`emberclaw-v5-pro` and `emberclaw-v5-release` are kept untouched). Integrates: pro-arms/pelvis, wings v4.2 (long folded
fan, fan flex with load), head v9 with sunk eyes (`EYE_DEPTH = -0.015`, see `V5_EYES_FINAL.md`), tail-root seam
(`V5_TAILSEAM.md`) and the 7-key eyelid set.

Pipeline (all scripted by `build-family.sh`, Blood 0.0.28, from the authentic V4-fine OBJ):

```
v5_compose (i-head, v9 head) -> v5_compact_entry -> v5_triceps_entry
  -> v5_arm_claws_entry -> v5_pelvis_entry -> v5_tailseam_entry (stage `seam`)
  -> v5_eyes_final_entry (open/half/close) -> v5_eyes_lid_entry (stage `lids`: blink1of6, 2of6, 4of6, 5of6)
  -> v5_motion_entry --channels (10 body/parts targets of that exact pair)
```

```sh
./build-family.sh [OUT]   # defaults: WORK=~/.local/share/draconarium/emberclaw-v5-pro-build
# HEAD_SRC=dir (v5_head.blood v5_head_tests.blood v5_eyes_final.blood) overrides the head on a copy of the sources
# HEAD_VARIANT=i-head  V4=...  RUN_TESTS=1  FROM=compose|compact|tri|claws|pelvis|seam|eyes|lids|channels  CHECKS=0
```

Checks run by the script: 32 groups with faces in every `emberclaw*.obj`, `v5_pro_check` (triceps weld and wing-membrane parity,
`weld-check.txt`), `v5_tailseam_check` (`tailseam-check.txt`: tail_0 lip over body/thigh and tail_0 to tail_1 joint), wing/tail/body crossing audit (`tools/audit`, `audit-global.txt`: 0 wing-tail crossings).
`family/` = `body.obj`, `emberclaw.obj` and the 6 lids-only blink keys `emberclaw-blink1of6.obj`, `-blink2of6`, `-half` (b=3/6), `-blink4of6`, `-blink5of6`, `-close` (b=1): same topology, 32 groups. Key k has b=k/6 and weight `w_k = max(0, 1 - 6|b - k/6|)`.
Validation: `blood check`, `blood test --timeout 240` (124 tests), `blood lint`.

Animation scene: `renders/hito-3/baku/v5/entrega/guardia/render.sh` (pro material, preview lamps, planned keyframes
via `scene/keyplan.blood`; setup ~1.3 min instead of ~11 min). Defaults point at this release.

---

# V5 copper / turnaround family build

`v5_compose.blood` is an independent one-pass entry. Its production default is
the broad four-lane J fan (`j`; `fan` and `high` are aliases). It reads the v4-fine
pieces OBJ, generates the V5 body at `cell=0.016`, projects the source pieces
onto that body's surface, applies the haunch pass to body and pieces, then
replaces the source `o head` faces with a source-derived V5c deformation. The
original head topology and facial coordinates are retained; only the posterior
vault behind the local temple plane (forward projection < -0.16 m) expands
gently in the evaluated head-local frame, leaving eyes and horn-root band fixed.

The full restart-safe invocation from the persistent source backup through
`guard_v5` dry validation is consolidated at the end of this document.

The destination contains exactly the two delivery files:

- `body.obj` — the continuous V5 body at `cell=0.016`, with haunch deformation.
- `emberclaw.obj` — all source piece objects, with V5 adaptation and haunch
  deformation, plus exactly one source-derived `o head`. The original `o head`
  is renamed `o v5_replaced_head_index_reserve` and its faces are omitted before
  appending the deformed head faces, preventing a visible duplicate skull. Original head
  vertex/normal records remain unreferenced so global indices for every other
  source piece stay unchanged.

The standalone `head.obj` intermediate is now derived from the original head
surface. Its eye-orbit, nostril, mouth and horn-base coordinates are retained;
only the posterior cranium is expanded. It is appended to `emberclaw.obj`, not
emitted as a third delivery file.

The input OBJ is read-only and output paths are built under the supplied
destination. Use a fresh destination directory: writes are staged, not
transactional, so a later-stage failure can leave earlier outputs behind.
The composer reuses the public body, projection, haunch, and V5c mesh APIs;
it does not duplicate their geometry formulas.

Validation commands:

```sh
blood check
blood test
blood lint
```

## Compact torso pass

`v5_compact.blood` is an independent post-compose pass. It consumes the two
assembled OBJ files and writes a new family directory; neither the composer nor
its inputs are modified. Its invocation is included in the restart-safe
pipeline below so every stage shares one fresh work root.

The monotone C1 longitudinal warp keeps the neck base and anterior chest fixed,
compresses the posterior torso toward the hip by 25% locally, translates the
hind legs and claws forward without changing their ground height, and translates
the tail as a rigid group so its authored length is retained. The hind legs move
40 mm inward to retain clearance from the stationary wing-bone groups. Head,
eyes, forelimbs, wrists, and all wing objects remain unchanged. OBJ topology,
UVs, normals, group order, visible group count, head count, and face indices are
validated before writing.

The current warp control anchors, in metres (+Y up, +Z toward the head), are:

| Checkpoint | Current value | Role |
|---|---:|---|
| neck base | `(0, 0.725, 0.220)` | Fixed start of torso compression |
| head pivot | `(0, 1.091, 0.863)` | Existing head/neck endpoint; not transformed |
| torso pivot | `(0, 0.720, -0.100)` | Chest-to-lumbar transition reference |
| hip center | `(0, 0.665, -0.360)` | Center used to measure neck–hip shortening |
| tail root | `(0, 0.730, -0.580)` | Rigid tail translation reference |
| wing shoulder R/L | `(0.205, 0.748, 0.315)` / `(-0.205, 0.748, 0.345)` | Preserve anterior wing roots |
| wing elbow R/L | `(0.521, 0.704, -0.005)` / `(-0.510, 0.704, 0.045)` | 12% lateral opening; humerus swept back |
| carpus R/L | `(0.472, 0.066, 0.478)` / `(-0.430, 0.066, 0.550)` | Fixed wrist/ground checkpoints |
| fold R/L | `(0.400, 0.540, -0.420)` / `(-0.400, 0.540, -0.420)` | Existing folded-wing reference |

These are code-level deformation anchors, not newly inferred mesh landmarks.
For a future neck/chest sculpt guided by the Irval the Wyvern reference, keep
the chest checkpoint forward and round, retain a visible gap between the nape
and chest, and reserve the folded-wing envelope around the shoulder/fold points.
Any wing-envelope or membrane changes belong to the wing pass; this compact
pass intentionally does not edit those parts.

## J proximal membrane pass

`v5_triceps_entry` is a required production stage after compaction, not an
optional presentation variant. It adds a paired web from
the posterior upper-arm surface to sampled vertices on the existing
`wing_r_membrane` / `wing_l_membrane` fan. Root positions are projected onto the
supplied compact body; the centerline follows the current shoulder/elbow anchors.
The distal seam walks actual one-face boundary edges from the adapted first digit
toward the carpus, then shares those exact contour vertices with the bridge.
The first claw's free tip is eased toward the membrane surface while its attached
root stays fixed. Since the bridge remains inside the existing membrane object,
the object names, 32-group contract and motion routing remain unchanged.
Run it into a fresh family directory:

```sh
blood run emberclaw.v5_triceps_entry.main -- \
  COMPACT/body.obj COMPACT/emberclaw.obj J_FAMILY
```

Re-run this pass and its lateral/three-quarter render checks after changing V5
wing anchors or the compact body. It does not alter `anatomy.blood` or
`v5_motion.blood`.

## Restored J fan span with a smooth root

The current I-head/J-wing production family is
`~/.local/share/draconarium/v5-j-production-20261230/v5-i-j-span-20261230/`.
This supersedes the too-small `v5-i-j-smooth-20261230` for production, while
both that family and the preceding `v5-j-contact-20261230` remain on disk for
comparison. `v5_parts.blood` keeps the radial lane assignment and continuous
carpal transition, then grows the fan by separate vertical and rearward factors
(`FAN_RADIAL_GROW_Y=0.16`, `FAN_RADIAL_GROW_Z=0.36`) and lowers the distal
membrane edge (`FAN_FOLD_DOWN=-0.30`). The transform still leaves X spacing and
the wrist fixed; the triceps insertion pass and open-elbow anchors are unchanged.

Rebuild from the persistent V4 source into a fresh output path:

```bash
B="$HOME/.blood/toolchains/v0.0.28/blood"
ROOT="$HOME/.local/share/draconarium/v5-j-production-20261230"
OUT="$ROOT/v5-i-j-span-20261230"
cd "$HOME/dev/blood-projects/draconarium/studies/emberclaw"
"$B" run emberclaw.v5_compose.main -- "$HOME/.local/share/draconarium/sources/v4-fine/emberclaw.obj" "$OUT/compose" i-head
"$B" run emberclaw.v5_compact_entry.main -- "$OUT/compose/body.obj" "$OUT/compose/emberclaw.obj" "$OUT/compact"
"$B" run emberclaw.v5_triceps_entry.main -- "$OUT/compact/body.obj" "$OUT/compact/emberclaw.obj" "$OUT/family"
"$B" run emberclaw.v5_motion_entry.main -- --channels "$OUT/family/body.obj" "$OUT/family/emberclaw.obj" "$OUT/channels"
```

Render from the repository root with the persistent Baku environment described
in `../baku/RESTORE.md`, using the same turnaround cameras for both views:

```bash
ROOT="$HOME/.local/share/draconarium/v5-j-production-20261230"
OUT="$ROOT/v5-i-j-span-20261230"
cd "$HOME/dev/blood-projects/draconarium"
ba run studies/baku/turnaround.blood --root . \
  --arg hero="$OUT/family/emberclaw.obj" --arg body="$OUT/family/body.obj" \
  --arg angle=right --arg out=renders/hito-3/baku/v5/brazos-abiertos-j/v5-i-j-span-20261230/perfil.png \
  --arg width=960 --arg height=540 --arg spp=8
ba run studies/baku/turnaround.blood --root . \
  --arg hero="$OUT/family/emberclaw.obj" --arg body="$OUT/family/body.obj" \
  --arg angle=front_right --arg out=renders/hito-3/baku/v5/brazos-abiertos-j/v5-i-j-span-20261230/tres-cuartos.png \
  --arg width=960 --arg height=540 --arg spp=8
```

The three-way copper comparisons use identical 960×540 source renders:
`comparativa-perfil.png` and `comparativa-tres-cuartos.png` in the same render
directory, ordered contact → smooth → span.

## Rebuild after a `/tmp` reset through signed-channel dry validation

The immutable source OBJ is backed up outside `/tmp` at
`~/.local/share/draconarium/objects/emberclaw.obj.gz`. Its decompressed SHA-256
is `710731cbb0474e5e61eaad75b127ca8f44a9af4d15e8f000885366264c3e920f`.
The commands below restore a source copy into a fresh work directory, verify
the hash, build the fine V4 family, compose V5, compact it, generate the five
signed V5 motion-channel pairs, then run `guard_v5` in **dry scene mode**. The
last step validates inputs and evaluated morphs but does not render.

This uses the persistent Blood/Baku dev install and environment layout from
[`studies/baku/RESTORE.md`](../baku/RESTORE.md), without relying on the
`/tmp/opencode/draco-baku` symlink. Run from Bash at the repository root:

```bash
set -euo pipefail

REPO="$HOME/dev/blood-projects/draconarium"
ROOT="$HOME/.local/share/draconarium/baku-dev-145"
BACKUP="$HOME/.local/share/draconarium/objects/emberclaw.obj.gz"

# Keep each run isolated; choose a new WORK path if this one already exists.
WORK=/tmp/opencode/draco-v5-rebuild
test ! -e "$WORK" && test ! -L "$WORK"
test -s "$BACKUP"
test -x "$ROOT/blood/bin/blood"
test -x "$ROOT/bin-dev/ba"
test -d "$ROOT/baku-dev/current/bindings/blood"

export HOME="$ROOT/home"
export BAKU_PREFIX="$ROOT/baku-dev"
export BAKU_RUNTIME_DIR="$ROOT/runtime-dev"
export BAKU_CACHE_DIR="$ROOT/cache"
export BLOOD="$ROOT/blood/bin/blood"
export PATH="$ROOT/bin-dev:$ROOT/blood/bin:$PATH"
mkdir -p "$HOME" "$BAKU_RUNTIME_DIR" "$BAKU_CACHE_DIR"

SOURCE="$WORK/source/emberclaw.obj"
V4="$WORK/draco-v4-fine"
COMPOSE="$WORK/draco-v5-compose"
COMPACT="$WORK/draco-v5-compact"
J_FAMILY="$WORK/draco-v5-j"
CHANNELS="$WORK/draco-v5-channels"
mkdir -p "$WORK/source"
gzip -dc "$BACKUP" > "$SOURCE"
printf '%s  %s\n' \
  710731cbb0474e5e61eaad75b127ca8f44a9af4d15e8f000885366264c3e920f \
  "$SOURCE" | sha256sum -c -

cd "$REPO/studies/emberclaw"
"$ROOT/blood/bin/blood" run emberclaw.cli.main -- \
  --cell 0.016 --family-dir "$V4" --source "$SOURCE"

"$ROOT/blood/bin/blood" run emberclaw.v5_compose.main -- \
  "$V4/emberclaw.obj" "$COMPOSE" j

"$ROOT/blood/bin/blood" run emberclaw.v5_compact_entry.main -- \
  "$COMPOSE/body.obj" "$COMPOSE/emberclaw.obj" "$COMPACT"

"$ROOT/blood/bin/blood" run emberclaw.v5_triceps_entry.main -- \
  "$COMPACT/body.obj" "$COMPACT/emberclaw.obj" "$J_FAMILY"

"$ROOT/blood/bin/blood" run emberclaw.v5_motion_entry.main -- --channels \
  "$J_FAMILY/body.obj" "$J_FAMILY/emberclaw.obj" "$CHANNELS"

cd "$REPO"
ba run studies/baku/guard_v5.blood --root . \
  --arg mode=scene --arg dry=true \
  --arg body="$J_FAMILY/body.obj" \
  --arg parts="$J_FAMILY/emberclaw.obj" \
  --arg channels_dir="$CHANNELS" \
  --arg frames=360 --arg fps=30
```

The Baku installer recorded in `RESTORE.md` verifies the signed release
manifest; this recipe uses that installed dev channel (`dev-145`) and the
isolated `HOME`, `BAKU_*`, `BLOOD`, and `PATH` locations documented there.
`v5_motion_entry` emits five one-hot `+1` channel targets (`breath`, `neck`,
`load`, `settle`, `tail`), each with other controls at zero. `guard_v5` checks
signed weights including its in-memory inverse target during the dry scene
validation; no negative OBJ target is required. Its `scene` mode rejects
`dry=false`, and with `dry=true` it imports the compact pair and all ten
channel files, validates the evaluated face/contact/carpal/cycle behavior, and
returns without rendering.

The checked-in entry signatures and CLI forms used above are
`emberclaw.cli.main` (`--cell`, `--family-dir`, `--source`),
`emberclaw.v5_compose.main` (source OBJ, output directory),
`emberclaw.v5_compact_entry.main` (body, parts, output directory),
`emberclaw.v5_triceps_entry.main` (compact body, compact parts, J output directory),
`emberclaw.v5_motion_entry.main` (`--channels`, body, parts, output directory),
and `studies/baku/guard_v5.blood` (`mode=scene`, `dry=true`, body, parts,
`channels_dir`, frames, fps). No build, render, or asset write is part of this
document update.
