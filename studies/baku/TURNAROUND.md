# Emberclaw turnaround v5 control

`turnaround.blood` is a standalone Blood-authored Baku scene. It imports the
fixed family mesh from an arbitrary directory (`family=<dir>`, expected
`emberclaw.obj` and `body.obj`) and renders the same unchanged geometry from
eight equal-distance horizontal angles plus an overhead check. Default family
is `/tmp/opencode/draco-v4-final`; use `clay=true` for neutral clay/jade eyes
or the default copper palette via `studies/baku/copper.blood`.

The camera uses one 45 mm lens, a 24 mm vertical sensor and an equal 5.5 m radius
for every angle. The floor is a single oversized continuous mesh; studio lamps
are hidden from camera rays and distributed around the subject. No per-view
mesh transform or camera-dependent fit is intended. `fit=true` is only for an
arbitrary family whose authored scale/origin is unsuitable; leave it false for
the v4 family.

Angles: `front`, `front_left`, `front_right`, `left`, `right`, `back`,
`back_left`, `back_right`, `overhead`, and `hero` (the v4 hero camera
coordinates). Example:

```sh
ba run studies/baku/turnaround.blood --root . \
  --arg family=/tmp/opencode/draco-v4-final --arg angle=front \
  --arg out=renders/hito-3/baku/v5/baseline.png
```

The baseline is a control render, not an applied v5 deliverable. Review the
individual angle images before producing a contact sheet; all tiles must keep
their native dimensions to avoid concealing crop or scale differences.

## Integrated-family eight-view diagnosis

`turnaround.blood` renders one angle per process. A file named `turnaround.png`
from one invocation is therefore a single view, not a sheet. To generate a true
eight-view sheet from an already-built family, render all eight angles from the
same `emberclaw.obj` and `body.obj`, then paste the native-size tiles into a 4×2
sheet. This is a render-only workflow: it does not run `v5_compose` or rewrite
either OBJ.

Example for the integrated family:

```sh
ROOT="$HOME/.local/share/draconarium/baku-dev-145"
export HOME="$ROOT/home"
export BAKU_PREFIX="$ROOT/baku-dev"
export BAKU_RUNTIME_DIR="$ROOT/runtime-dev"
export BAKU_CACHE_DIR="$ROOT/cache"
export BLOOD="$ROOT/blood/bin/blood"
export PATH="$ROOT/bin-dev:$ROOT/blood/bin:$PATH"

OUT=renders/hito-3/baku/v5/integrado
mkdir -p "$OUT"
for angle in front front_left front_right left right back back_left back_right; do
  ba run studies/baku/turnaround.blood --root . \
    --arg family=/tmp/opencode/draco-v5-integrado \
    --arg angle="$angle" \
    --arg out="$OUT/$angle.png" \
    --arg width=960 --arg height=540 --arg spp=16 --arg device=CPU
done
```

Each invocation uses `fit=false` and the same authored family scale. Compose
the eight 960×540 PNGs without resizing (Pillow must be installed):

```sh
python3 - <<'PY'
from pathlib import Path
from PIL import Image

out = Path("renders/hito-3/baku/v5/integrado")
angles = ("front", "front_left", "front_right", "left",
          "right", "back", "back_left", "back_right")
tiles = [Image.open(out / f"{angle}.png").convert("RGB") for angle in angles]
assert all(tile.size == (960, 540) for tile in tiles)
sheet = Image.new("RGB", (3840, 1080), (12, 14, 18))
for i, tile in enumerate(tiles):
    sheet.paste(tile, ((i % 4) * 960, (i // 4) * 540))
sheet.save(out / "diagnostico.png", format="PNG")
PY
```

The sheet tile order is left-to-right, top-to-bottom:
`front`, `front_left`, `front_right`, `left`, `right`, `back`, `back_left`,
`back_right`. Keep `hero.png` as the separate Copper hero render; do not call a
single frontal image a turnaround sheet.

## V5 render review

Rendered `/tmp/opencode/draco-v5/{emberclaw,body}.obj` using the isolated
Baku dev-145 runtime. Eight 960×540 CPU/Cycles views at 16 spp are in
`renders/hito-3/baku/v5/{front,front_left,front_right,left,right,back,back_left,back_right}.png`;
`turnaround.png` is their native-size 4×2 contact sheet. All views use the same
unscaled imported family and 45 mm / 24 mm camera setup. The set uses a
continuous 360-degree cove sweep (not flat floor against a visible horizon).

Visual read: the jaw-to-neck join has a narrow dark crescent/seam visible from
the front and front 3/4; this should be checked at mesh scale before calling
that join fully clean. Axilla/arm roots read continuous with no obvious hole.
Front and hind feet appear grounded; no obvious floating supports. Wing
membranes and their leading ribs appear intact in side and rear 3/4 views, with
no crop or visible tear. Ventral plates read joined and continuous at this
render scale; no obvious detached plate or open gap.
