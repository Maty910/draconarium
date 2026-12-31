# Draconarium

Draconarium is a Blood package hosting:

- `draco.blood` — the deterministic dragon trait core: SHA-256 of a name mapped onto 8 axes
  (lineage 1, 307,200 combinations), with `traits(name) -> Traits`.
- `cli.blood` — the `draconarium` generator CLI (traits summary, Bloodshot film flags, bestiary,
  familiar sprite atlas, single-image sprite preview).
- `sprite.blood` — pure Blood PNG decoder (8-bit RGB/RGBA, filters 0-4, zlib via std.compress) and
  subject trim/resample/truecolor half-block encoder.
- `familiar.blood` — five-state atlas metadata, render lookup (with Dormant override) and JSON I/O.
- `cli_tests.blood` / `draco_tests.blood` / `sprite_tests.blood` — unit tests for all layers.

## Build and run

Blood 0.0.28 is pinned in `package.blood` and expected from `~/.blood/toolchains/v0.0.28/blood` (adjust if yours is on `PATH`; `blood toolchain install 0.0.28` fetches it). The Baku scene packages under `studies/baku` and `renders/` also pin 0.0.28 and need Baku dev-151 or newer; see `studies/baku/RESTORE.md`:

```sh
cd /home/ma7ito/dev/blood-projects/draconarium
blood build -o target/draconarium
./target/draconarium traits emberclaw
```

Other workflows:

```sh
blood test
blood check
blood lint
blood run -- traits emberclaw
```

## CLI usage

```text
draconarium <command> [options]

commands:
  traits <name> [--json]     single-line summary: name, lineage, 8 axes as Name(index)
  film-args <name>           Bloodshot --set flags in axis order
  bestiary [--json]          curated showcase table grouped by pose
  familiar-atlas [options]   build the 5-state ANSI sprite atlas (JSON)
  sprite --in FILE.png       preview one PNG as truecolor half-block lines
  --help | -h                full usage, exit 0
```

Flags may appear before, between or after arguments (`traits --json abc`,
`--json traits abc`, `traits abc --json`). `--json` is global to the command that uses it.
`--` ends flag parsing so a name may start with `-` (e.g. `draconarium traits -- --json`).
A lone `-` is treated as a positional name.

Exit codes: `0` success (including `--help`), `1` runtime failure (I/O, PNG decode, atlas
write), `2` missing command, unknown command, unknown option, wrong argument count. No args prints the short usage to stderr and exits 2; an unknown
command prints the error plus short usage to stderr and exits 2.

### `traits <name>`

```console
$ draconarium traits emberclaw
emberclaw  lineage 1  pose Passant(4)  head Horned(0)  wings Bat(0)  tail Spade(0)  dorsum Smooth(0)  integument Pebbled(1)  skin Scaled(0)  tincture Copper(7)
```

`--json` prints one JSON object (compact, field order fixed):

```json
{"name":"abc","lineage":1,"pose":{"name":"Dormant","index":3},"head":{"name":"Crested","index":2},"wings":{"name":"Feathered","index":1},"tail":{"name":"Club","index":1},"dorsum":{"name":"Sail","index":2},"integument":{"name":"Serpentine","index":2},"skin":{"name":"Frost","index":4},"tincture":{"name":"Copper","index":7}}
```

Schema: `name` (string), `lineage` (number), and the eight axes `pose`, `head`, `wings`,
`tail`, `dorsum`, `integument`, `skin`, `tincture`, each `{ "name": string, "index": number }`.
Encoding uses `std.json`, so quotes, backslashes, control characters and Unicode names stay
valid JSON.

### `film-args <name>`

Prints the Bloodshot film `--set` flags on one line, in normative axis order
`pose head wings tail dorsum integument skin tincture`:

```console
$ draconarium film-args emberclaw
--set pose=4 --set head=0 --set wings=0 --set tail=0 --set dorsum=0 --set integument=1 --set skin=0 --set tincture=7
```

### `bestiary [--json]`

A deterministic table of 16 curated seed names, grouped by pose in enum order
(Rampant, Volant, Sejant, Dormant, Passant): the required showcase names
`draconarium`, `emberclaw`, `firewyrm`, `hemogram`, `bloodshot`, `blood`, `opencode`,
plus `gale`, `nebula`, `obsidian`, `oracle`, `seed-1776`, `dragon`, `scute`, `stone`,
`photon`. The picks came from a dev-time greedy set-cover search over a wordlist and
`seed-0…seed-9999`; the hard-coded list covers all five poses and all 40 axis values.

```console
$ draconarium bestiary
name          pose         head          wings          tail       dorsum      integument       skin        tincture
firewyrm      Rampant(0)   Horned(0)     Bat(0)         Spade(0)   Ridge(1)    Tessellated(3)   Scaled(0)   Copper(7)
...
```

`--json` prints an array of the same trait objects as `traits --json`, in table order.

### `familiar-atlas [--out PATH] [--renders DIR] [--cols N] [--rows N] [--json]`

Builds the OpenCode "familiar" sprite atlas in `familiar/sprites.json` (override with
`--out`). Sources default to `renders/hito-2b/pose-{passant,rampant,volant,sejant,dormant}.png`
(`--renders DIR` overrides the directory). If
`renders/hito-2d/landing/pose-dormant.png` or `renders/hito-2d/dormant-hero.png` exists, it is
used for `dormant` instead of the `hito-2b` still.

Each PNG is decoded in pure Blood (8-bit RGB/RGBA, non-interlaced, filters 0-4, zlib/DEFLATE),
trimmed to its warm subject bounding box with a 2% margin, fitted (aspect preserved, centered)
into a `cols` × `rows` text grid (default `36 × 11` = 36 × 22 pixel cells, 15% coverage
threshold), and encoded as truecolor ANSI half blocks (`▀`, `▄`, space for transparent cells,
SGR reset at each line end, trailing transparent cells stripped).

JSON schema (states in stable order `passant, rampant, volant, sejant, dormant`):

```json
{"version":1,"cols":36,"rows":11,
 "source":{"dir":"renders/hito-2b","files":["renders/hito-2b/pose-passant.png", "..."]},
 "states":[{"key":"passant","label":"De guardia","pose":"Passant",
            "lines":["\u001b[38;2;...m▄...\u001b[0m", "..."]}, "..."]}
```

`lines` holds `rows` entries of raw ANSI text (JSON-escaped). `--json` prints a summary object
(`path`, `cols`, `rows`, `states`, `bytes`) instead of the human line. Exit code `1` reports an
I/O, decode or write failure.

### `sprite --in FILE.png [--cols N] [--rows N] [--raw]`

Converts one PNG to truecolor ANSI half-block lines. Default prints a JSON document
`{"cols":36,"rows":11,"lines":[...]}`; `--raw` prints only the ANSI lines for terminal preview.

## Trait axes (normative indexes)

- `pose` 0..4: Rampant, Volant, Sejant, Dormant, Passant
- `head` 0..3: Horned, Antlered, Crested, Frilled
- `wings` 0..3: Bat, Feathered, Fin, Ribbon
- `tail` 0..4: Spade, Club, Coil, Fan, Whip
- `dorsum` 0..3: Smooth, Ridge, Sail, Quills
- `integument` 0..3: Scutes, Pebbled, Serpentine, Tessellated
- `skin` 0..5: Scaled, Metal, Enamel, Ember, Frost, Storm
- `tincture` 0..7: Gold, Silver, Crimson, Cobalt, Viridian, Obsidian, Amethyst, Copper

Enum declaration order in `draco.blood` is the single source of truth.
