# V5 motion target contract for Baku

## Inputs and command

Inputs are the latest compact V5 pair produced by `v5_compose` followed by
`v5_compact`: `body.obj` (continuous torso/neck/arms) and `emberclaw.obj`
(32 fixed-piece groups). Both are read-only.

```sh
cd studies/emberclaw
~/.blood/bin/blood run emberclaw.v5_motion_entry.main -- --channels \
  /tmp/opencode/draco-v5-compact/body.obj \
  /tmp/opencode/draco-v5-compact/emberclaw.obj \
  /tmp/opencode/draco-v5-channels
```

With `--channels`, the entry writes five independently validated pairs:
`breath-body.obj`/`breath-parts.obj`, `neck-body.obj`/`neck-parts.obj`,
`load-body.obj`/`load-parts.obj`, `settle-body.obj`/`settle-parts.obj`, and
`tail-body.obj`/`tail-parts.obj`. Each pair has only its named channel set to
`1`; all other channel values are `0`. Without the flag, the legacy combined
sample pair is written. Every target retains source line order, group records,
faces, UVs, normal records, and all OBJ indices. Recompute shading normals in
Baku after applying position targets; source `vn` records are preserved for
index compatibility, not claimed to be deformed normals.

## Channel names and ownership

`Controls { breath, neck, load, settle, tail }` values are dimensionless,
clamped to `[-1, 1]`. The sample CLI currently emits one combined target at
`{1.0, 0.35, 0.4, 0.25, 0.0}`. The library API can generate targets for any
control vector.

| Channel | Maximum nominal delta | Components |
|---|---:|---|
| `breath` | ribs ±12 mm; shoulder roll 6 mm; alar fold 6 mm | body and paired wing/membrane groups |
| `neck` | head-follow +22 mm X/+4 mm Y | body neck arc plus one rigid head-family delta |
| `load` | shoulder 5 mm; elbow 9 mm | wing bones, membranes, leading web; local shoulder/arm body |
| `settle` | pelvis/upper legs 10 mm | body, pelvis-attached plates, upper leg groups; floor-contact vertices masked |
| `tail` | up to 120 mm lateral | `tail_*`, root fades to zero |

Head-family groups (`head`, `jaw`, `teeth_head`, `teeth_jaw`, `horns`, `eyelids`,
`eye_*`, `pupil_*`, `face*`) receive the same **single rigid translation**
`head_delta(neck)`. Do not add the head delta a second time in the Baku rig.
Breathing and settling are additive across channels. For safe layering, add
`breath`, `neck`, and `load` deltas to the rest positions; `settle` and `tail`
are also additive, with the planted-floor mask applied to settle. Do not
interpolate a generated combined target and independently add the same channel
again. The generator is deliberately a static target generator, not a clock or
timing model; the Irval photo informs the calm posture only.

`v5_wing_pts(+1/-1).shoulder`, `.elbow`, and `.wrist` are the load anchors.
Load transfers asymmetrically through the shoulder and elbow envelopes toward
the planted carpus; displacement fades to exactly zero at both carpi, all
vertices in `wing_l_claws`/`wing_r_claws`, and the distal digit region. Thus
the paired hand/finger/claw assembly remains planted and aligned while the
elbow and attached membrane absorb the load. The head is excluded
from `body_delta`; only `head_delta` drives the head family. Coordinates are
metres, +Y up, +Z toward the head.

`body_delta` and `wing_delta` share the same `breath_delta` and
`arm_load_delta` evaluations at each shoulder/elbow anchor. The continuous
body sums both side-local load fields (without a centerline side switch); each
wing evaluates only its own side field. At the exact V5 shoulder and elbow
anchors the two results match for breath and load. The load lever amplitudes
are deliberately asymmetric: right factor `1.0`, left factor `0.78`.
All five controls clamp to `[-1, 1]`; deltas are linear in the signed channel
inside that interval, so Baku may apply positive or negative weights there.

## Validation and integration limits

The actual compact V5 OBJ uses `head`, `jaw`, `teeth_head`, `teeth_jaw`,
`horns`, `eyelids`, `eye_iris_r/l`, `pupil_r/l`, `wing_r/l_bones`,
`wing_r/l_membrane`, `wing_leading_web_r/l`, `wing_r/l_claws`, and
`tail_0` through `tail_6` (among its 32 groups). The face policy covers the
head/jaw/teeth/horns/eyelids and `eye_*`/`pupil_*` groups; each tail segment
uses the tail channel. The reserve object `v5_replaced_head_index_reserve`
has no visible faces and is left fixed.

The entry rejects invalid OBJ face indices and a parts input without exactly
one visible head and 32 visible groups. Both generated targets are checked
against the existing topology-preservation and index validators before writing.
Tests cover rest identity/topology, shared head-follow, exact relative body/wing
displacement at both shoulder/elbow anchors on both sides for breath and load,
floor-plant masking, both V5 carpus anchors, per-channel clamps and signed
linearity around rest. The generated channel
files were checked against the actual compact pair: all five pairs have
identical vertex/group/face ordering to their respective inputs; both `load`
claw groups and nearest carpus vertices have exactly zero delta. `breath`
moves ventral and neck plates plus both wing membranes; `neck` moves neck
plates and the rigid head family while leaving the wings fixed. Contact checks
are vertex-envelope checks, not triangle/continuous collision detection. Baku
should run its existing body, wing-membrane, claw/floor and head/neck seam
checks on final weighted blends.

`v5_motion.target(source, controls)` is the target-generation API;
`body_delta`, `wing_delta`, `head_delta`, and `group_delta` expose the
deformation contract for integration probes.
