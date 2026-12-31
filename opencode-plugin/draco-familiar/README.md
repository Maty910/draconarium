# draco-familiar — OpenCode TUI plugin

A small OpenCode 2 (v2.7) TUI-only plugin for Draconarium: a **wyvern in the sidebar**
whose pose/caption react to the real OpenCode session activity, plus an optional
**session panel** with the big sprite, its state and the 8 traits of `emberclaw`.

- Plugin id / panel name: `draco.familiar`
- Command: palette **Dragón: abrir panel**, slash **`/draco`** (toggles the panel)
- Sidebar slot: `sidebar.content` (one dragon per session view)
- Panel slot: `session.panel` (mounted only while `draco.familiar` is open)
- No network calls. No dependencies of its own: `@opencode/plugin/tui`, `solid-js`,
  `@opentui/solid` and `@opentui/core` are provided by OpenCode at runtime.

## Files

| File | Purpose |
| --- | --- |
| `tui.tsx` | Plugin entrypoint (`Plugin.define`), Solid components, slots, command, event ingestion, debug logging |
| `state.ts` | Pure state machine + emberclaw trait table + trait wrapping (no OpenCode imports) |
| `atlas.ts` | Sprite atlas loader, truecolor ANSI half-block parser, run cropping, inline fallback sprite |
| `state.test.ts`, `atlas.test.ts` | `bun test` unit tests (state transitions, ANSI parsing, atlas validation, real atlas when present) |

## State machine

`deriveFamiliarState(signals, options)` in `state.ts` is pure and unit-tested.
Signals are collected per session from `context.data.session.*` and from events
seen by `context.data.listen`; a 1 s timer re-evaluates so flashes and dormancy
expire without new events.

| State | Caption | Sprite (pose) | Accent token | When (first match wins) |
| --- | --- | --- | --- | --- |
| `alerta` | ¡Alerta! | `rampant` | `error` | Permission request or question/form pending for the session; or a `failed` execution less than 30 s ago |
| `volant` | En vuelo | `volant` | `info` | A direct child session (subagent) is running; or the session itself has been running ≥ 45 s |
| `rampant` | Cazando | `rampant` | `warning` | The session is running |
| `logro` | ¡Logro! | `passant` | `primary` | `succeeded` less than 8 s ago |
| `pausa` | Pausa | `sejant` | `info` | `interrupted` less than 10 s ago |
| `dormant` | Dormido | `dormant` | `muted` | No activity (session `time.updated`/`idle`/`created` or last seen event) for ≥ 10 min |
| `passant` | De guardia | `passant` | `success` | Idle and recently active (default) |
| `sejant` | Alerta | `sejant` | `info` | Optional idle state via `options.idleState: "sejant"` (same dormant rule applies) |

Notes:

- `alerta` reuses the rampant sprite and `logro` the passant sprite; their accent
  colours differ (`error`/`primary`). `pausa` reuses the sejant sprite
  (`interrupted → Sejant` at sprite level).
- Signals read: `session.status(id)` (`"running"`/`"idle"`), `session.get(id)`
  (`outcome`, `parentID`, `time.*`), `session.family(id)` + child `status`,
  `session.permission.list(id)`, `session.form.list(id, location)`.
- Events: `session.execution.started/succeeded/failed/interrupted`,
  `permission.asked/replied`, `form.created/replied/cancelled`, `session.deleted`.
  Payloads are read as `event.data.sessionID` (and `event.data.form.sessionID` for
  `form.created`), matching the v2.7 schemas embedded in the OpenCode binary.
- Thresholds live in `THRESHOLDS` (`state.ts`): 45 s flight, 8 s logro, 30 s alerta,
  10 s pausa, 10 min dormancy.
- State is per plugin instance and per session (`Map<sessionID, runtime>` inside
  `setup`); nothing is kept in module-level mutable state.

## Sprite atlas

The sibling generator writes `../familiar/sprites.json` (schema version 1,
`cols: 36`, `rows: 11`, `states: [{ key, label, pose, lines[] }]` with truecolor
half-block ANSI strings). OpenTUI does not interpret raw ANSI, so `atlas.ts`:

1. parses each line's SGR sequences (`38;2;r;g;b`, `48;2;r;g;b`, `0`, `39`, `49`)
   into styled runs `{ fg?, bg?, text }` with adjacent identical styles coalesced;
2. renders each run as `<span style={{ fg, bg }}>` inside `<text>`;
3. crops symmetrically to the available width (`36` cols in the sidebar — the
   sidebar is 42 cols wide with 5 cols of padding; `panel.width - 4` in the panel);
4. pads missing rows with blank lines so every state has the same height.

Path resolution order (first existing + valid JSON wins):

1. `$DRACO_FAMILIAR_SPRITES`
2. `<plugin dir>/sprites.json`
3. `<plugin dir>/../../familiar/sprites.json` (source checkout layout)
4. the same two paths resolved through `realpath(<plugin dir>)` (symlink install)
5. `/home/ma7ito/dev/blood-projects/draconarium/familiar/sprites.json`

If the file is missing or malformed, a tiny inline fallback sprite (12×6, copper +
ember pixels, reused for all five sprite keys) is used so the plugin still loads.
The atlas is read once during `setup`; regenerate/restart OpenCode (or reload
plugins) to pick up a newer atlas.

## emberclaw traits

Provisional hero look (per-project dragons come later): `emberclaw` —
Passant, Horned, Bat, Spade, Smooth, Pebbled, Scaled, Copper.
Sidebar shows the state sprite, `Caption · emberclaw`, and the 8 traits wrapped
into ≤ 36-column lines. The panel shows the larger sprite, `Caption · emberclaw`,
the reason for the state and a 2-column grid of all 8 traits with Spanish labels.

## Install

### Option A — auto-discovery (used on this machine)

```sh
ln -s /home/ma7ito/dev/blood-projects/draconarium/opencode-plugin/draco-familiar \
      ~/.config/opencode/plugins/draco-familiar
```

OpenCode resolves `<config>/plugins/draco-familiar/tui.(tsx|ts)` automatically;
`opencode plugin list` should then show a row with source `local` and that path.
No `cli.json` or `tui.json` change is needed (and `tui.json` is the V1 config).

To copy instead of symlink (the absolute workspace atlas path in step 5 of the
atlas resolution still works on this machine):

```sh
cp -R /home/ma7ito/dev/blood-projects/draconarium/opencode-plugin/draco-familiar \
      ~/.config/opencode/plugins/draco-familiar
```

### Option B — explicit entry in `cli.json`

If you prefer not to use the plugins directory, add the absolute path to the
`plugins` array in `~/.config/opencode/cli.json` (keep existing entries; do not
duplicate if symlinked):

```json
{
  "plugins": [
    "opencode-subagent-statusline",
    "/home/ma7ito/dev/blood-projects/draconarium/opencode-plugin/draco-familiar"
  ]
}
```

Options can be passed with the object form:

```json
{ "package": "/home/ma7ito/dev/blood-projects/draconarium/opencode-plugin/draco-familiar",
  "options": { "debug": true, "idleState": "sejant" } }
```

### Reload / restart

OpenCode watches plugin config and sources, but the TUI process should be
**restarted** after installing or after `sprites.json` changes. On the next
start you should see the sidebar block in a session view and `/draco` should open
the panel.

### Uninstall

```sh
rm ~/.config/opencode/plugins/draco-familiar   # removes the symlink only
```

(and remove any `cli.json` entry you added). Restart OpenCode.

## Options

| Option | Default | Effect |
| --- | --- | --- |
| `debug` (boolean) | `false` | Append seen event types (throttled to one line per type per second) and setup/atlas info to `~/.local/share/opencode/log/draco-familiar-events.log`. Also enabled by `DRACO_FAMILIAR_DEBUG=1`. Silent by default. |
| `idleState` (`"passant"` \| `"sejant"`) | `"passant"` | Which state to show while idle but recently active. |

## Debug: verifying event names/payloads

Run OpenCode once with the flag and do one real turn:

```sh
DRACO_FAMILIAR_DEBUG=1 opencode
tail -n 40 ~/.local/share/opencode/log/draco-familiar-events.log
```

Each line has the shape
`<iso-time> event <type> sessionID=<id> data={<top-level keys>}` (plus
`form.sessionID=` for `form.created`), so the next real turn confirms the exact
v2.7 event names and payload keys. The setup line records which atlas path was
loaded (`atlas=file … cols=36 rows=11` or `atlas=fallback`).

## Known limits / things to confirm at runtime

- **emberclaw only**: all sessions show the emberclaw atlas; per-project dragons
  and the trait CLI integration are out of scope for this MVP.
- The sidebar and panel are verified to mount and parse the real atlas in an
  isolated OpenCode v2.7 run (setup log line present, no plugin errors); the
  visual result in a live session with real permissions/questions/subagents still
  needs one real interactive turn to confirm.
- Child detection depends on the session family cache (`session.sync(id, { children: true })`);
  a child started in another process that is not in the family list is not seen.
- The `session.outcome` durable field is used as a fallback flash source when the
  plugin loads just after an execution ended; if its timestamp semantics differ,
  the worst case is a one-off flash at startup.
- The panel binds `escape` (close) and `f` (fullscreen) in a component-scoped
  keymap layer; if a future OpenCode release reserves those keys in panels, the
  host close still works.
- Atlas is loaded once at setup (no hot reload).
- Spanish captions are hard-coded in `state.ts`.

## Validation

```sh
cd opencode-plugin/draco-familiar
bun test
bun build tui.tsx --target bun --external @opencode/plugin/tui --external @opentui/solid \
  --external @opentui/core --external solid-js --external react --external react/jsx-runtime \
  --outdir /tmp/opencode/draco-plugin-check
```

(`bun build` here only proves TSX/TS transpilation and relative module resolution;
OpenCode itself applies the Solid JSX transform and provides `@opencode/plugin/tui`.)
