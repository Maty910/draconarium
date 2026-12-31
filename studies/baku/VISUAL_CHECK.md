# Baku visual render comparison

`visual_check.blood` compares two **existing** image files through the installed
Baku Blood SDK. It does not open or render a scene. The reference and candidate
are explicit inputs; the checker never updates or approves a reference.

The program writes a Baku `visual_diff` comparison sheet to `diff` and a
plain-text metric report to `metrics`. It fails with a nonzero `ba run` status
when `mse > max_mse`. `max_mse` defaults to `0`, so the default gate requires an
exact pixel match. Both output paths must be fresh (not already present), which
also prevents following an output symlink onto an input. All four paths must be
absolute. Inputs must exist and have identical dimensions.

## Reproducible Linux commands

Run from the Draconarium repository root. Keep Baku's runtime/cache outside the
source tree so `ba run` does not discover its generated Blood cache as source.
These paths are an isolated example; replace them with the installed locations
on another machine.

```sh
export HOME=/tmp/opencode/draco-vision-test/home
export BAKU_RUNTIME_DIR=/tmp/opencode/draco-vision-test/runtime
export BAKU_CACHE_DIR=/tmp/opencode/draco-vision-test/cache
export BLOOD=/tmp/opencode/draco-baku/blood/bin/blood
export PATH=/tmp/opencode/draco-baku/bin-dev:/tmp/opencode/draco-baku/blood/bin:$PATH
export LD_LIBRARY_PATH=/tmp/opencode/draco-baku/baku-dev/current/lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}

mkdir -p "$HOME" "$BAKU_RUNTIME_DIR" "$BAKU_CACHE_DIR"
```

Exact self-comparison (pass; MSE should be zero):

```sh
ba run studies/baku/visual_check.blood --root . \
  --arg reference=/home/ma7ito/dev/blood-projects/draconarium/renders/hito-3/baku/copper-v4.png \
  --arg candidate=/home/ma7ito/dev/blood-projects/draconarium/renders/hito-3/baku/copper-v4.png \
  --arg diff=/tmp/opencode/draco-vision-test/self-sheet.png \
  --arg metrics=/tmp/opencode/draco-vision-test/self-metrics.txt \
  --arg max_mse=0
```

Compare the fine variant, allowing the observed small pixel delta:

```sh
ba run studies/baku/visual_check.blood --root . \
  --arg reference=/home/ma7ito/dev/blood-projects/draconarium/renders/hito-3/baku/copper-v4.png \
  --arg candidate=/home/ma7ito/dev/blood-projects/draconarium/renders/hito-3/baku/copper-v4-fine.png \
  --arg diff=/tmp/opencode/draco-vision-test/fine-sheet-check.png \
  --arg metrics=/tmp/opencode/draco-vision-test/fine-metrics.txt \
  --arg max_mse=0.00002
```

Strict gate against the visibly different fine variant (expected nonzero status;
the metrics file is still written before the gate fails):

```sh
if ba run studies/baku/visual_check.blood --root . \
  --arg reference=/home/ma7ito/dev/blood-projects/draconarium/renders/hito-3/baku/copper-v4.png \
  --arg candidate=/home/ma7ito/dev/blood-projects/draconarium/renders/hito-3/baku/copper-v4-fine.png \
  --arg diff=/tmp/opencode/draco-vision-test/fine-strict-sheet.png \
  --arg metrics=/tmp/opencode/draco-vision-test/fine-strict-metrics.txt \
  --arg max_mse=0
then
  echo "ERROR: expected the strict visual gate to fail" >&2
  exit 1
else
  echo "Expected failure: strict visual gate rejected the changed candidate"
fi
```

Choose unused output names for each run; the program refuses to overwrite
existing diff/report files. Inspect the emitted report and sheet before changing
the threshold. A permissive threshold is not a reference approval.

## Metrics and limitations

The report includes MSE, SSIM, PSNR, mean/max absolute difference, changed
pixel percentage, and the 2D changed-pixel bounding box. The failure decision
currently uses MSE only; the other metrics are diagnostic. MSE/SSIM and
`changed_pct` are image-level comparisons, not geometry/topology checks or
semantic judgements. Color-management, denoising, or encode differences can
move pixel metrics even when geometry is unchanged.

Input-output collision checks require absolute normalized paths and fresh
outputs. They prevent ordinary path collisions and existing output symlinks;
they do not resolve hard links or filesystem races. The SDK's image reader
reports missing/unreadable inputs as errors. Dimension mismatches are rejected
before comparison.

## Verified on the installed Linux SDK

The isolated `ba run` check used Baku `dev-145`, the installed Blood 0.0.26 SDK,
and the two existing 960×540 renders; it did not open a scene or render frames.
Both `baku.image_diff` (heatmap) and `baku.visual_diff` (comparison sheet)
executed successfully on Linux. Observed `visual_diff` metrics:

| Inputs | MSE | SSIM | PSNR (dB) | Changed pixels |
|---|---:|---:|---:|---:|
| `copper-v4.png` vs itself | 0 | 1 | ∞ | 0% |
| `copper-v4.png` vs `copper-v4-fine.png` | 0.0000175574783 | 0.9985879835 | 47.55538 | 10.33044% |

The fine comparison passed at `max_mse=0.00002`; at `max_mse=0` it failed as
expected with `BA_ENGINE` (status 5), after writing the report. Missing input
and 960×540 vs 480×270 inputs were also rejected with `BA_INVALID_ARGUMENT`
(status 1), before comparison.

Saved evidence for the verified v4/fine pair:

- [Visual comparison sheet](../../renders/hito-3/baku/comparison/fine-sheet-check.png)
- [Pixel heatmap](../../renders/hito-3/baku/comparison/fine-heatmap.png)
- [Metrics report](../../renders/hito-3/baku/comparison/fine-metrics.txt)

These are byte-identical copies of the isolated test outputs; the original
`copper-v4.png` and `copper-v4-fine.png` renders were not changed.
