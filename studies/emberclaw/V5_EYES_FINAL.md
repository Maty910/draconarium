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

