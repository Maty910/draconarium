# V5 Eyes Final — variant I

This is an independent production stage. It does not modify `v5_head`,
`guard`, `compose`, or the body OBJ.

## Exact CLI contract

From `studies/emberclaw/`, with Blood 0.0.28:

```sh
blood run emberclaw.v5_eyes_final_entry.main -- \
  ../../renders/hito-3/baku/v5/variante-i/I/emberclaw.obj \
  /path/to/output
```

For the current I/J span family, the generated pair is here:

```text
/home/ma7ito/.local/share/draconarium/v5-j-production-20261230/v5-i-j-span-20261230/family/eyes-final/emberclaw.obj
/home/ma7ito/.local/share/draconarium/v5-j-production-20261230/v5-i-j-span-20261230/family/eyes-final/emberclaw-close.obj
```

The same output directory also contains `emberclaw-half.obj` for the static
50% check. Invocation used:

```sh
blood run emberclaw.v5_eyes_final_entry.main -- \
  /home/ma7ito/.local/share/draconarium/v5-j-production-20261230/v5-i-j-span-20261230/family/emberclaw.obj \
  /home/ma7ito/.local/share/draconarium/v5-j-production-20261230/v5-i-j-span-20261230/family/eyes-final
```

The input must be the **post-triceps variant-I fixed-parts OBJ**. The body is
not an input and remains unchanged. Output directory receives:

- `emberclaw.obj` — open rest gaze; both jade irises and pupils aim at the same
  distant curious focus.
- `emberclaw-half.obj` — 50% blink, made in Blood by interpolating only the
  eyelid positions and normalized normals between the open and closed caps.
- `emberclaw-close.obj` — full-blink target. It has exactly the same groups,
  vertex/normal records, face order and face indices as `emberclaw.obj`;
  only eyelid vertex/normal positions differ. Pass this complete OBJ as
  `blink_target` to the integrating render stage; do not pass a lid-only
  fragment. This pass does not run or modify `guard_v5`.

Use `emberclaw.obj` as the fixed-parts input to the existing Baku scene and
retain `I/body.obj` separately. Import `emberclaw-close.obj` as a temporary
target, pair its `eyelids` mesh with the open `eyelids` mesh by group name,
verify equal evaluated topology, create one shape key from target positions,
then remove the temporary imported objects. Shape-key weight 0 is open, 0.5 is
half blink, and 1 is closed. Eye centers and pupil dimensions are unchanged;
the iris/pupil pairs are rigidly aimed together.

The bilateral eyelid cap is regenerated in-place in the existing eyelid vertex
slots (1,058 vertices and 1,936 triangles), so no downstream OBJ vertex indices
shift when the unchanged 32 fixed-part groups are imported. The source carries
a face-less `v5_replaced_head_index_reserve` block (157,168 index-anchor
vertices) between groups; the stage folds that block into the preceding OBJ
object instead of emitting a separate Baku object. Its vertex records remain
in place, so global face indices stay valid while `guard_v5` receives exactly
32 fixed-part objects.
Its frame comes from the skull forward axis, the eye-center baseline and their
orthogonal up vector—not either eye's gaze. The closed cap uses a curved
front shell outside the measured cornea envelope (3 mm authored surface
clearance).

## Validation

```sh
blood check v5_eyes_final.blood v5_eyes_final_entry.blood v5_eyes_final_tests.blood
blood test v5_eyes_final_tests.blood
```


## Sunk eyes (2026-12-31 "ojos hundidos")

User feedback: eyes looked bulging ("saltones"), and the jade iris was a thin ring
around a huge black pupil that ended before the aperture edge (black globe showed
outside the green).

- **Seat**: eye/lid center is `EYE_DEPTH = -0.015` m along the common forward axis
  from the fitted source center (was +0.065 m). `v5_head.SEAT_DEPTH` and
  `SEAT_RADIUS = 0.1335` (iris sphere 0.132 + 1.5 mm) carve the orbital seat and the
  lid-roll arcs around the same center, so skin hugs the globe all around.
  Apex over the front orbital rim dropped from ~65 mm to ~8 mm.
- **Iris**: sphere `IRIS_RADIUS = 0.132`; the source cap (~80 deg) is stretched to
  160 deg, so every angle visible through the aperture is iris. Retains the 32 groups,
  vertex slots and UVs (UV disc: radius 0 = pupil pole .. 0.5 = 160 deg).
- **Pupil**: the `pupil_*` group is the old dark globe. Its front cap becomes a vertical
  oval dome (half-angles 0.20 x 0.28 rad, edge vertices snapped exactly onto the oval)
  lifted 0.7 mm over the iris; the rest of the globe is tucked 9 mm under the iris, so
  there is no black globe outside the iris at any angle.
- Lids: unchanged spherical cap r 0.135 (same lower/top edges), now concentric with the
  sunk globe; only eyelid vertices differ between open/half/close.
- Shader (optional, `studies/baku/pro.blood` `make_iris`): radial UV gradient
  (pale lime near pupil -> jade -> deep teal), coat 0.55. The geometry works with the
  old shader too.

## 7-key eyelid set (`v5_eyes_final_entry` + `v5_eyes_lid_entry`)
`v5_eyes_lid_entry.main -- FAMILY/emberclaw.obj OUTPUT_DIR` (build stage `lids`) writes the six lids-only keys
`emberclaw-blink1of6`, `-blink2of6`, `-half`, `-blink4of6`, `-blink5of6`, `-close` next to the open
`emberclaw.obj`. Key k has b = k/6; the weight of key k for a blink `b` in [0,1] is
`w_k = max(0, 1 - 6 |b - k/6|)` (at most two keys non-zero, summing to 1), so the lid sweeps down like a
curtain at every `b`. Intermediate keys sit 8.5 mm outside the lid sphere so the linear chord never dips under the
iris sphere (r 0.132 m). `v5_eyes_mix_entry` emulates additive keys for review.
The Baku scene (`guard_v5{,_render}.blood`) takes `blink_half` (directory of the keys) and `blink_target` (close).
Gaze keys are rigid rotations about the iris-sphere center (`gaze_extra`) and `verify_blink_iris` fails if any
iris/pupil vertex leaves the closed lid sphere for `b >= 0.5`.
