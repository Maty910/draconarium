# V5 tail-root seam (tail_0 ↔ back, tail_0 ↔ tail_1)

User report: "se nota la línea de unión" between tail and back (overhead / back / back_left in the pro look).

## Diagnosis (geometry, not shader)
Copper-plain renders show the same lines, so it is geometry:

1. **Front line (tail ↔ back)**: `tail_0` is a separate closed tube (21 rings × 16 vertices + 2 cap poles,
   ring spacing ≈ 0.02 m). Its first ring is a hard rim standing OUTSIDE the torso/thigh surface:
   +0.03 m at the dorsal crest, ≈ +0.04/0.07 m lateral (the `v5_pelvis` pass widens only the tail,
   ×1.3 on x, while the body and thighs are not widened). The rim is therefore a step across the rump.
2. **Rear line (tail_0 ↔ tail_1)**: the ring planes of `tail_0` (last ring) and `tail_1` (first ring) tilt
   differently, opening a dorsal wedge: rim-to-rim distance 23–29 mm at the crest, 3–8 mm at the flanks
   (overlap at the belly). The two caps leave a dark slot (AO groove).
3. Shader (`pro.blood`): body = Pebbled + dorsal Scaled, tail = "limb" Scaled-everywhere with a different tonal
   `bias` (0.15 vs 0.25) → only a faint tonal patch after the geometry is fixed (optional change below).

## Fix (origin): `v5_tailseam.blood`, stage `seam` between `pelvis` and `eyes`
Position-only on `tail_0` (+ its normals). Faces, UVs, group order, other groups: byte-identical.
* Front: rings 0..8 are pulled radially toward the OUTER surface of body + thighs (exact z-slab ray casts
  against `body.obj` body shell + `leg_r/leg_l/thigh_scutes`): ring 0 sits 6 mm inside it, smoothstep to the
  untouched shape at ring 9 (z of every vertex unchanged). The tail leaves the back tangentially; nothing
  is touched where the tail is already inside the surface.
* Rear: the last 6 rings slide with a smooth (IDW, exact on samples) field so ring 20 coincides with
  `tail_1` ring 0 (nearest vertex): wedge closed, same positions → same motion (the tail channel is a function
  of z only, so the weld stays closed at tail = ±1). The rear cap pole follows the rim centroid.
* Normals of the touched rings: area-weighted faces of the new mesh eased to the old normal with the ring
  weight; the welded rim takes tail_1's own ring-0 normals (continuous shading across the joint).
* Fail-safe: any tail_0 that is not 21×16+2 is returned unchanged.

`v5_tailseam_check` prints the measured lips (mm) per ring and the rim↔ring-0 distance.
