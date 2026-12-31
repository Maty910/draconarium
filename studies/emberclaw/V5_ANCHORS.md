# Emberclaw anatomy v5 anchors

Variant v5 is additive: `emberclaw_field()`, `wing_pts()` and all v4 outputs remain
unchanged. Use `v5_wing_pts(side)` for every v5 wing/plate integration and
`v5_body(cfg)` for the corresponding continuous body shell. Coordinates remain
metres, +Y up and +Z toward the head.

| Landmark | v4 right | v5 right | v4 left | v5 left |
|---|---:|---:|---:|---:|
| shoulder | (0.180, 0.756, 0.265) | (0.205, 0.748, 0.315) | (-0.186, 0.760, 0.330) | (-0.205, 0.748, 0.345) |
| elbow | (0.615, 0.790, -0.250) | (0.521, 0.704, -0.005) | (-0.610, 0.790, -0.190) | (-0.510, 0.704, 0.045) |
| carpus/wrist | (0.526, 0.066, 0.512) | (0.472, 0.066, 0.478) | (-0.454, 0.066, 0.584) | (-0.430, 0.066, 0.550) |
| head pivot | (0, 1.091, 0.863) | unchanged | (0, 1.091, 0.863) | unchanged |

The V5 elbow is opened about 12% laterally and swept 30–40 mm back from the
chest. From the elbow the forearm returns slightly inward to the unchanged,
planted carpus. Shoulder, wrist, and head anchors are unchanged by this opening.
Build the forelimb and alar attachment from these shared V5 shoulder/elbow/wrist
points, not the inherited v4 finger guides. The existing finger/bow guides are
retained in `WingPts` only as reference data; they are not moved by this edit.

`v5_parts.default_anchors()` reads these values through `v5_wing_pts(side)`;
its existing affine frame map therefore follows the opened elbow without a
separate `v5_parts` edit. `v5_motion` also reads the same shared anchors.

Neck radius controls are 22–30% smaller through the mid-neck than v4, with
`HEAD_PIVOT` unchanged. The chest is less vertically inflated at its high
front, while preserving a rounded juvenile ribcage. Arm sections use a broad
proximal root and a stronger, curved humerus/forearm sweep tapering into a
wide carpus.
