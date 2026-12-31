// tui.tsx — draco-familiar: OpenCode TUI plugin (sidebar dragon + session panel)
//
// Local TUI-only plugin. OpenCode resolves "@opencode/plugin/tui" (and the
// Solid/OpenTUI peers) at runtime, so this folder has no package.json deps and
// can be symlinked/copied to ~/.config/opencode/plugins/draco-familiar/.
//
// Everything is defensive: a broken atlas, missing data API or unexpected
// event payload must never throw into the TUI.

import { Plugin, usePlugin } from "@opencode/plugin/tui";
import { For, Show, createEffect, createMemo, createSignal, onCleanup } from "solid-js";
import { appendFileSync, mkdirSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";

import {
  EMBERCLAW,
  type AccentKey,
  type FamiliarSignals,
  type IdleStateKey,
  type OutcomeKind,
  type Trait,
  deriveFamiliarState,
  normalizeOutcome,
  wrapTraitNames,
} from "./state";
import {
  SIDEBAR_SPRITE_MAX_COLS,
  type SpriteAtlas,
  type SpriteRun,
  fitRuns,
  loadAtlas,
  spriteFor,
} from "./atlas";

const PLUGIN_ID = "draco.familiar";
const PANEL_NAME = "draco.familiar";
const EMBERCLAW_DEBUG_ENV = "DRACO_FAMILIAR_DEBUG";
const SPRITES_ENV = "DRACO_FAMILIAR_SPRITES";
// Source checkout location of the sibling-generated atlas. Used only as a last
// candidate when the plugin was copied away from the workspace.
const WORKSPACE_ATLAS = "/home/ma7ito/dev/blood-projects/draconarium/familiar/sprites.json";

// ---------------------------------------------------------------------------
// Minimal structural types for the runtime-provided plugin context
// ---------------------------------------------------------------------------

interface SessionTimeLike {
  created?: number;
  updated?: number;
  idle?: number;
  viewed?: number;
}

interface SessionLike {
  id?: string;
  live?: string;
  outcome?: string;
  parentID?: string;
  title?: string;
  time?: SessionTimeLike;
}

interface PermissionLike {
  id?: string;
}

interface FormLike {
  id?: string;
  sessionID?: string;
}

interface ServerEventLike {
  type?: string;
  data?: Record<string, unknown>;
}

interface ListenPayload {
  name?: string;
  details?: ServerEventLike;
}

interface DataApi {
  listen(callback: (payload: ListenPayload) => void): (() => void) | void;
  session: {
    get(id: string): SessionLike | undefined;
    status(id: string): string | undefined;
    family(id: string): string[] | undefined;
    sync?(id: string, options?: { children?: boolean }): unknown;
    permission?: {
      list(id: string): PermissionLike[] | undefined;
      sync?(id: string): unknown;
    };
    form?: {
      list(id: string, location?: unknown): FormLike[] | undefined;
      sync?(id: string, location?: unknown): unknown;
    };
  };
  location?: { default(): unknown };
}

interface SlotOptions<TInput> {
  append?: string;
  prepend?: string;
  before?: string;
  after?: string;
  replace?: string;
  render: (input: TInput) => unknown;
}

interface PanelHandle {
  name: string;
  sessionID?: string;
  width?: number;
  presentation?: string;
  focused?: boolean;
  focus?: () => void;
  close: () => void;
  toggleFullscreen?: () => void;
}

interface UiApi {
  slot<TInput = unknown>(options: SlotOptions<TInput>): (() => void) | void;
  panel: {
    open(name: string, options?: { presentation?: string }): boolean;
    close(): void;
    current(): { name?: string; sessionID?: string } | undefined;
  };
  toast?: {
    show(toast: {
      title?: string;
      message: string;
      variant?: "info" | "success" | "warning" | "error";
      duration?: number;
    }): void;
  };
}

interface KeymapLayerCommand {
  id: string;
  title?: string;
  group?: string;
  bind?: string | false;
  palette?: boolean;
  slash?: { name: string; aliases?: string[]; arguments?: boolean };
  run: () => unknown;
}

interface KeymapApi {
  layer(factory: () => unknown): (() => void) | void;
  shortcuts?(commandID: string): string[];
}

interface RuntimeContext {
  options?: Record<string, unknown>;
  location?: unknown;
  theme?: unknown;
  data: DataApi;
  ui: UiApi;
  keymap: KeymapApi;
}

interface SidebarInput {
  sessionID?: string;
}

// ---------------------------------------------------------------------------
// Per-plugin-instance state (never module-global: two instances must not mix)
// ---------------------------------------------------------------------------

interface OutcomeRecord {
  kind: OutcomeKind;
  at: number;
}

interface SessionRuntime {
  runStartedAt?: number;
  outcome?: OutcomeRecord;
  lastEventAt?: number;
}

interface Tracker {
  version: () => number;
  runtime(id: string): SessionRuntime | undefined;
  runtimeFor(id: string): SessionRuntime;
  forget(id: string): void;
  bump(): void;
  dispose(): void;
}

function createTracker(): Tracker {
  const [version, setVersion] = createSignal(0);
  const runtimes = new Map<string, SessionRuntime>();
  let trailing: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;

  const notify = () => {
    if (disposed) return;
    try {
      setVersion((value) => value + 1);
    } catch {
      /* signal disposed with the TUI */
    }
  };

  return {
    version,
    runtime(id) {
      return runtimes.get(id);
    },
    runtimeFor(id) {
      let entry = runtimes.get(id);
      if (!entry) {
        entry = {};
        runtimes.set(id, entry);
      }
      return entry;
    },
    forget(id) {
      runtimes.delete(id);
    },
    bump() {
      if (disposed) return;
      notify();
      // Coalesce bursts of streaming events into a single trailing refresh.
      if (trailing === undefined) {
        trailing = setTimeout(() => {
          trailing = undefined;
          notify();
        }, 120);
        try {
          (trailing as { unref?: () => void }).unref?.();
        } catch {
          /* ignore */
        }
      }
    },
    dispose() {
      disposed = true;
      if (trailing !== undefined) {
        clearTimeout(trailing);
        trailing = undefined;
      }
      runtimes.clear();
    },
  };
}

interface FamiliarOptions {
  idleState: IdleStateKey;
}

interface FamiliarEnv {
  context: RuntimeContext;
  tracker: Tracker;
  atlas: SpriteAtlas;
  debug: DebugLogger;
  options: FamiliarOptions;
}

interface DebugLogger {
  enabled: boolean;
  note(message: string): void;
  event(type: string, data: unknown): void;
}

function createDebugLogger(enabled: boolean): DebugLogger {
  let logPath = "";
  try {
    const home = process.env.HOME || "";
    const dataHome = process.env.XDG_DATA_HOME || (home ? join(home, ".local", "share") : "");
    if (dataHome) logPath = join(dataHome, "opencode", "log", "draco-familiar-events.log");
  } catch {
    logPath = "";
  }
  const lastByType = new Map<string, number>();

  const write = (line: string) => {
    if (!enabled || !logPath) return;
    try {
      mkdirSync(dirname(logPath), { recursive: true });
      appendFileSync(logPath, `${new Date().toISOString()} ${line}\n`);
    } catch {
      /* logging must never break the TUI */
    }
  };

  return {
    enabled,
    note(message) {
      write(message);
    },
    event(type, data) {
      if (!enabled) return;
      const now = Date.now();
      const last = lastByType.get(type) ?? 0;
      if (now - last < 1000) return; // throttle: at most one line per event type per second
      lastByType.set(type, now);
      const record = data && typeof data === "object" ? (data as Record<string, unknown>) : undefined;
      const keys = record ? Object.keys(record).slice(0, 16).join(",") : typeof data;
      const sessionID = record && typeof record.sessionID === "string" ? record.sessionID : "-";
      const form = record?.form && typeof record.form === "object" ? (record.form as Record<string, unknown>) : undefined;
      const formSession = form && typeof form.sessionID === "string" ? ` form.sessionID=${form.sessionID}` : "";
      write(`event ${type} sessionID=${sessionID}${formSession} data={${keys}}`);
    },
  };
}

// ---------------------------------------------------------------------------
// Event ingestion
// ---------------------------------------------------------------------------

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function handleEvent(env: FamiliarEnv, payload: ListenPayload): void {
  try {
    const details = payload?.details ?? (payload as unknown as ServerEventLike | undefined);
    const type =
      typeof details?.type === "string"
        ? details.type
        : typeof payload?.name === "string"
          ? payload.name
          : "unknown";
    const data =
      details?.data && typeof details.data === "object"
        ? (details.data as Record<string, unknown>)
        : ({} as Record<string, unknown>);
    env.debug.event(type, data);

    const now = Date.now();
    const { tracker } = env;

    switch (type) {
      case "session.execution.started": {
        const id = asString(data.sessionID);
        if (id) {
          const runtime = tracker.runtimeFor(id);
          runtime.runStartedAt = now;
          runtime.outcome = undefined;
          runtime.lastEventAt = now;
        }
        break;
      }
      case "session.execution.succeeded":
      case "session.execution.failed":
      case "session.execution.interrupted": {
        const id = asString(data.sessionID);
        const kind: OutcomeKind =
          type === "session.execution.succeeded"
            ? "succeeded"
            : type === "session.execution.failed"
              ? "failed"
              : "interrupted";
        if (id) {
          const runtime = tracker.runtimeFor(id);
          runtime.runStartedAt = undefined;
          runtime.outcome = { kind, at: now };
          runtime.lastEventAt = now;
        }
        break;
      }
      case "permission.asked":
      case "permission.replied": {
        const id = asString(data.sessionID);
        if (id) tracker.runtimeFor(id).lastEventAt = now;
        break;
      }
      case "form.created": {
        const form = data.form && typeof data.form === "object" ? (data.form as Record<string, unknown>) : undefined;
        const id = asString(form?.sessionID);
        if (id) tracker.runtimeFor(id).lastEventAt = now;
        break;
      }
      case "form.replied":
      case "form.cancelled": {
        const id = asString(data.sessionID);
        if (id) tracker.runtimeFor(id).lastEventAt = now;
        break;
      }
      case "session.deleted": {
        const id = asString(data.sessionID);
        if (id) tracker.forget(id);
        break;
      }
      default:
        break;
    }

    tracker.bump();
  } catch (error) {
    env.debug.note(`listen error: ${error instanceof Error ? error.message : String(error)}`);
  }
}

// ---------------------------------------------------------------------------
// Signal collection (session data -> pure state machine input)
// ---------------------------------------------------------------------------

function readSignals(env: FamiliarEnv, sessionID: string | undefined, now: number): FamiliarSignals {
  env.tracker.version(); // subscribe to event-driven refreshes

  const empty: FamiliarSignals = {
    running: false,
    childRunning: false,
    pendingPermission: false,
    pendingForm: false,
  };
  if (!sessionID) return empty;

  const { context, tracker } = env;
  const sessionApi = context.data?.session;
  if (!sessionApi) return empty;

  let session: SessionLike | undefined;
  let status: string | undefined;
  try {
    session = sessionApi.get(sessionID);
  } catch {
    session = undefined;
  }
  try {
    status = sessionApi.status(sessionID);
  } catch {
    status = undefined;
  }
  const running = status === "running" || (status === undefined && session?.live === "running");

  const runtime = tracker.runtime(sessionID);

  let pendingPermission = false;
  try {
    const list = sessionApi.permission?.list?.(sessionID);
    pendingPermission = Array.isArray(list) && list.length > 0;
  } catch {
    pendingPermission = false;
  }

  let pendingForm = false;
  try {
    const location = context.location ?? context.data.location?.default?.();
    const list = sessionApi.form?.list?.(sessionID, location);
    pendingForm = Array.isArray(list) && list.length > 0;
  } catch {
    pendingForm = false;
  }

  let childRunning = false;
  try {
    const family = sessionApi.family(sessionID) ?? [];
    for (const other of family) {
      if (!other || other === sessionID) continue;
      let otherSession: SessionLike | undefined;
      let otherStatus: string | undefined;
      try {
        otherSession = sessionApi.get(other);
      } catch {
        otherSession = undefined;
      }
      try {
        otherStatus = sessionApi.status(other);
      } catch {
        otherStatus = undefined;
      }
      const otherRunning = otherStatus === "running" || (otherStatus === undefined && otherSession?.live === "running");
      if (otherSession?.parentID === sessionID && otherRunning) {
        childRunning = true;
        break;
      }
    }
  } catch {
    childRunning = false;
  }

  // Outcome: prefer the event we observed live, else the durable session record.
  let lastOutcome: OutcomeKind | undefined;
  let outcomeAt: number | undefined;
  if (runtime?.outcome) {
    lastOutcome = runtime.outcome.kind;
    outcomeAt = runtime.outcome.at;
  } else if (session) {
    const kind = normalizeOutcome(session.outcome);
    if (kind) {
      lastOutcome = kind;
      const candidate = session.time?.idle ?? session.time?.updated;
      if (typeof candidate === "number" && Number.isFinite(candidate)) outcomeAt = candidate;
    }
  }
  const outcomeAgeMs =
    outcomeAt !== undefined && outcomeAt <= now + 1000 ? Math.max(0, now - outcomeAt) : undefined;

  // Running duration (for the "En vuelo" threshold).
  let runningForMs: number | undefined;
  if (running) {
    let startedAt = runtime?.runStartedAt;
    if (startedAt === undefined) {
      // Plugin may have loaded mid-run: use the last update as a conservative start.
      const updated = session?.time?.updated;
      const usableUpdated =
        typeof updated === "number" && updated <= now && now - updated < 10 * 60_000 ? updated : undefined;
      startedAt = usableUpdated ?? now;
      tracker.runtimeFor(sessionID).runStartedAt = startedAt;
    }
    runningForMs = Math.max(0, now - startedAt);
  } else if (runtime?.runStartedAt !== undefined) {
    tracker.runtimeFor(sessionID).runStartedAt = undefined;
  }

  // Last sign of activity.
  const marks: number[] = [];
  const time = session?.time;
  if (time) {
    for (const value of [time.updated, time.idle, time.created]) {
      if (typeof value === "number" && Number.isFinite(value)) marks.push(value);
    }
  }
  if (runtime && typeof runtime.lastEventAt === "number") marks.push(runtime.lastEventAt);
  const lastActivity = marks.length > 0 ? Math.max(...marks) : undefined;
  const lastActivityAgeMs = lastActivity !== undefined ? Math.max(0, now - lastActivity) : undefined;

  return {
    running,
    runningForMs,
    childRunning,
    pendingPermission,
    pendingForm,
    lastOutcome,
    outcomeAgeMs,
    lastActivityAgeMs,
  };
}

// ---------------------------------------------------------------------------
// Theme helpers
// ---------------------------------------------------------------------------

const ACCENT_TOKENS: Record<AccentKey, { path: string; fallback: string }> = {
  muted: { path: "text.muted", fallback: "#546e7a" },
  primary: { path: "text.action.primary.selected", fallback: "#82aaff" },
  info: { path: "text.feedback.info.base", fallback: "#c792ea" },
  success: { path: "text.feedback.success.base", fallback: "#c3e88d" },
  warning: { path: "text.feedback.warning.base", fallback: "#ffcb6b" },
  error: { path: "text.feedback.error.base", fallback: "#f07178" },
};

const TEXT_BASE = { path: "text.base", fallback: "#eeffff" } as const;
const TEXT_MUTED = { path: "text.muted", fallback: "#546e7a" } as const;

function resolveThemeColor(theme: unknown, path: string, fallback: string): string {
  try {
    const value = path
      .split(".")
      .reduce<unknown>(
        (acc, key) => (acc === null || acc === undefined ? undefined : (acc as Record<string, unknown>)[key]),
        theme,
      );
    return typeof value === "string" && value.length > 0 ? value : fallback;
  } catch {
    return fallback;
  }
}

function accentColor(theme: unknown, accent: AccentKey): string {
  const token = ACCENT_TOKENS[accent] ?? ACCENT_TOKENS.muted;
  return resolveThemeColor(theme, token.path, token.fallback);
}

function runStyle(run: SpriteRun): { fg?: string; bg?: string } {
  const style: { fg?: string; bg?: string } = {};
  if (run.fg) style.fg = run.fg;
  if (run.bg) style.bg = run.bg;
  return style;
}

// ---------------------------------------------------------------------------
// Data syncing helpers
// ---------------------------------------------------------------------------

function fireAndForget(value: unknown): void {
  try {
    if (value && typeof (value as Promise<unknown>).catch === "function") {
      (value as Promise<unknown>).catch(() => {});
    }
  } catch {
    /* ignore */
  }
}

function syncSession(env: FamiliarEnv, sessionID: string | undefined): void {
  if (!sessionID) return;
  try {
    const { context } = env;
    const sessionApi = context.data.session;
    fireAndForget(sessionApi.sync?.(sessionID, { children: true }));
    fireAndForget(sessionApi.permission?.sync?.(sessionID));
    const location = context.location ?? context.data.location?.default?.();
    fireAndForget(sessionApi.form?.sync?.(sessionID, location));
  } catch {
    /* data sync is best-effort */
  }
}

// ---------------------------------------------------------------------------
// Shared reactive derivation for a session
// ---------------------------------------------------------------------------

function useFamiliar(sessionID: () => string | undefined, env: FamiliarEnv) {
  const [now, setNow] = createSignal(Date.now());

  createEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    onCleanup(() => clearInterval(timer));
  });

  const signals = createMemo(() => readSignals(env, sessionID(), now()));
  const derived = createMemo(() =>
    deriveFamiliarState(signals(), env.options.idleState ? { idleState: env.options.idleState } : {}),
  );
  const lines = createMemo<SpriteRun[][]>(() => {
    const sprite = spriteFor(env.atlas, derived().spec.sprite);
    if (!sprite || sprite.runs.length === 0) {
      return [[{ text: " " }]];
    }
    return sprite.runs;
  });

  return { derived, lines, signals };
}

// ---------------------------------------------------------------------------
// Components
// ---------------------------------------------------------------------------

function Sprite(props: { lines: SpriteRun[][]; maxCols: number; totalCols: number }) {
  const fitted = createMemo(() => {
    const maxCols = props.maxCols;
    const totalCols = props.totalCols;
    return props.lines.map((line) => {
      const result = fitRuns(line, maxCols, totalCols);
      return result.length > 0 ? result : [{ text: " " } as SpriteRun];
    });
  });

  return (
    <box flexDirection="column" flexShrink={0}>
      <For each={fitted()}>
        {(line) => (
          <text>
            <For each={line}>{(run) => <span style={runStyle(run)}>{run.text}</span>}</For>
          </text>
        )}
      </For>
    </box>
  );
}

function DragonSidebar(props: { sessionID?: string; env: FamiliarEnv }) {
  const plugin = usePlugin() as unknown as RuntimeContext;
  const theme = () => plugin?.theme;
  const familiar = useFamiliar(() => props.sessionID, props.env);

  createEffect(() => {
    syncSession(props.env, props.sessionID);
  });

  const accent = createMemo(() => accentColor(theme(), familiar.derived().spec.accent));
  const traitLines = createMemo(() => wrapTraitNames(SIDEBAR_SPRITE_MAX_COLS));

  return (
    <box flexDirection="column" flexShrink={0}>
      <Sprite
        lines={familiar.lines()}
        maxCols={SIDEBAR_SPRITE_MAX_COLS}
        totalCols={props.env.atlas.cols}
      />
      <text>
        <span style={{ fg: accent() }}>{familiar.derived().spec.caption}</span>
        <span style={{ fg: resolveThemeColor(theme(), TEXT_MUTED.path, TEXT_MUTED.fallback) }}>
          {` · ${EMBERCLAW.name}`}
        </span>
      </text>
      <For each={traitLines()}>
        {(line) => (
          <text>
            <span style={{ fg: resolveThemeColor(theme(), TEXT_MUTED.path, TEXT_MUTED.fallback) }}>{line}</span>
          </text>
        )}
      </For>
    </box>
  );
}

function TraitCell(props: { trait: Trait; width: number; muted: string; base: string }) {
  return (
    <box width={props.width} flexShrink={0}>
      <text>
        <span style={{ fg: props.muted }}>{`${props.trait.label}: `}</span>
        <span style={{ fg: props.base }}>{props.trait.value}</span>
      </text>
    </box>
  );
}

function registerPanelKeys(context: RuntimeContext, panel: PanelHandle): void {
  try {
    context.keymap.layer(() => ({
      commands: [
        {
          id: `${PLUGIN_ID}.close`,
          title: "Dragón: cerrar panel",
          group: "Draconarium",
          bind: "escape",
          run: () => {
            try {
              panel.close();
            } catch {
              /* ignore */
            }
          },
        },
        {
          id: `${PLUGIN_ID}.fullscreen`,
          title: "Dragón: pantalla completa",
          group: "Draconarium",
          bind: "f",
          run: () => {
            try {
              panel.toggleFullscreen?.();
            } catch {
              /* ignore */
            }
          },
        },
      ] as KeymapLayerCommand[],
    }));
  } catch {
    /* keymap unavailable: the host still closes panels with its own keys */
  }
}

function shortcutLabel(context: RuntimeContext, commandID: string, fallback: string): string {
  try {
    const list = context.keymap.shortcuts?.(commandID);
    if (Array.isArray(list) && typeof list[0] === "string" && list[0].length > 0) return list[0];
  } catch {
    /* ignore */
  }
  return fallback;
}

function DragonPanel(props: { panel: PanelHandle; env: FamiliarEnv }) {
  const plugin = usePlugin() as unknown as RuntimeContext;
  const theme = () => plugin?.theme;
  const familiar = useFamiliar(() => props.panel?.sessionID, props.env);

  createEffect(() => {
    syncSession(props.env, props.panel?.sessionID);
  });

  registerPanelKeys(props.env.context, props.panel);

  const accent = createMemo(() => accentColor(theme(), familiar.derived().spec.accent));
  const muted = () => resolveThemeColor(theme(), TEXT_MUTED.path, TEXT_MUTED.fallback);
  const base = () => resolveThemeColor(theme(), TEXT_BASE.path, TEXT_BASE.fallback);

  const maxCols = createMemo(() => {
    let width: unknown;
    try {
      width = props.panel?.width;
    } catch {
      width = undefined;
    }
    if (typeof width !== "number" || !Number.isFinite(width) || width <= 0) return 0;
    return Math.max(8, Math.floor(width) - 4);
  });

  const traitRows = createMemo(() => {
    const rows: Trait[][] = [];
    const traits = EMBERCLAW.traits as readonly Trait[];
    for (let i = 0; i < traits.length; i += 2) {
      const row: Trait[] = [];
      if (traits[i]) row.push(traits[i]);
      if (traits[i + 1]) row.push(traits[i + 1]);
      rows.push(row);
    }
    return rows;
  });

  const hint = createMemo(() => {
    const closeKey = shortcutLabel(props.env.context, `${PLUGIN_ID}.close`, "Esc");
    const fullKey = shortcutLabel(props.env.context, `${PLUGIN_ID}.fullscreen`, "f");
    return `${closeKey} cerrar · ${fullKey} pantalla completa · /draco`;
  });

  const stateLine = createMemo(() => {
    const derivation = familiar.derived();
    return `${derivation.spec.caption} · ${EMBERCLAW.name}`;
  });

  return (
    <box flexDirection="column" alignItems="center" paddingX={1} paddingY={1} gap={1} flexGrow={1}>
      <Sprite lines={familiar.lines()} maxCols={maxCols()} totalCols={props.env.atlas.cols} />
      <text>
        <span style={{ fg: accent() }}>{stateLine()}</span>
      </text>
      <text>
        <span style={{ fg: muted() }}>{familiar.derived().reason}</span>
      </text>
      <box flexDirection="column" alignItems="flex-start" gap={0}>
        <For each={traitRows()}>
          {(row) => (
            <box flexDirection="row" gap={2}>
              <For each={row}>
                {(trait) => (
                  <TraitCell trait={trait} width={24} muted={muted()} base={base()} />
                )}
              </For>
            </box>
          )}
        </For>
      </box>
      <text>
        <span style={{ fg: muted() }}>{hint()}</span>
      </text>
    </box>
  );
}

// ---------------------------------------------------------------------------
// Atlas discovery
// ---------------------------------------------------------------------------

function candidateAtlasPaths(): string[] {
  const candidates: string[] = [];
  const push = (value: unknown) => {
    if (typeof value === "string" && value.length > 0 && !candidates.includes(value)) candidates.push(value);
  };

  try {
    push(process.env[SPRITES_ENV]);
  } catch {
    /* ignore */
  }

  let moduleDir = "";
  try {
    const meta = import.meta as ImportMeta & { dir?: string; url?: string };
    if (typeof meta.dir === "string") moduleDir = meta.dir;
    else if (typeof meta.url === "string") moduleDir = dirname(new URL(meta.url).pathname);
  } catch {
    moduleDir = "";
  }

  const dirs: string[] = [];
  if (moduleDir) {
    dirs.push(moduleDir);
    try {
      const real = realpathSync(moduleDir);
      if (real && real !== moduleDir) dirs.push(real);
    } catch {
      /* not a symlink / unreadable: keep the unresolved dir */
    }
  }

  for (const dir of dirs) {
    push(join(dir, "sprites.json"));
    push(join(dir, "..", "..", "familiar", "sprites.json"));
  }
  push(WORKSPACE_ATLAS);
  return candidates;
}

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------

function togglePanel(context: RuntimeContext): void {
  try {
    const current = context.ui.panel?.current?.();
    if (current?.name === PANEL_NAME) {
      context.ui.panel.close();
      return;
    }
    const opened = context.ui.panel.open(PANEL_NAME);
    if (opened === false) {
      // open() returns false outside a session route.
      context.ui.toast?.show({
        title: "Draconarium",
        message: "Abre una sesión para ver a tu dragón.",
        variant: "warning",
        duration: 2500,
      });
    }
  } catch (error) {
    try {
      context.ui.toast?.show({
        title: "Draconarium",
        message: `No se pudo abrir el panel: ${error instanceof Error ? error.message : String(error)}`,
        variant: "error",
        duration: 3500,
      });
    } catch {
      /* ignore */
    }
  }
}

// ---------------------------------------------------------------------------
// Plugin definition
// ---------------------------------------------------------------------------

export default Plugin.define({
  id: PLUGIN_ID,
  setup(context) {
    const cleanups: Array<() => void> = [];
    const runCleanups = () => {
      for (const cleanup of cleanups.splice(0).reverse()) {
        try {
          cleanup();
        } catch {
          /* ignore */
        }
      }
    };

    try {
      const ctx = context as unknown as RuntimeContext;

      const debugEnabled =
        ctx.options?.debug === true || ctx.options?.debug === "true" || process.env[EMBERCLAW_DEBUG_ENV] === "1";
      const debug = createDebugLogger(debugEnabled);

      const loaded = loadAtlas(candidateAtlasPaths());
      const tracker = createTracker();
      cleanups.push(() => tracker.dispose());

      const idleState: IdleStateKey = ctx.options?.idleState === "sejant" ? "sejant" : "passant";
      const env: FamiliarEnv = {
        context: ctx,
        tracker,
        atlas: loaded.atlas,
        debug,
        options: { idleState },
      };
      debug.note(
        `setup atlas=${loaded.origin} path=${loaded.path ?? "-"} cols=${loaded.atlas.cols} rows=${loaded.atlas.rows} states=${loaded.atlas.order.join(",")}${loaded.error ? ` error=${loaded.error}` : ""}`,
      );

      // Events: one shared listener feeds the per-instance tracker.
      try {
        const stopEvents = ctx.data.listen((payload) => handleEvent(env, payload));
        if (typeof stopEvents === "function") cleanups.push(stopEvents);
      } catch (error) {
        debug.note(`listen unavailable: ${error instanceof Error ? error.message : String(error)}`);
      }

      // Sidebar presence.
      try {
        const releaseSidebar = ctx.ui.slot<SidebarInput>({
          append: "sidebar.content",
          render: (input) => <DragonSidebar sessionID={input?.sessionID} env={env} />,
        });
        if (typeof releaseSidebar === "function") cleanups.push(releaseSidebar);
      } catch (error) {
        debug.note(`sidebar slot error: ${error instanceof Error ? error.message : String(error)}`);
      }

      // Session panel contribution.
      try {
        const releasePanel = ctx.ui.slot<PanelHandle>({
          append: "session.panel",
          render: (panel) => (
            <Show when={panel?.name === PANEL_NAME}>
              <DragonPanel panel={panel} env={env} />
            </Show>
          ),
        });
        if (typeof releasePanel === "function") cleanups.push(releasePanel);
      } catch (error) {
        debug.note(`panel slot error: ${error instanceof Error ? error.message : String(error)}`);
      }

      // Global command: palette + /draco slash.
      try {
        const releaseLayer = ctx.keymap.layer(() => ({
          mode: "global",
          priority: 10,
          commands: [
            {
              id: `${PLUGIN_ID}.open`,
              title: "Dragón: abrir panel",
              group: "Draconarium",
              slash: { name: "draco" },
              palette: true,
              run: () => togglePanel(ctx),
            },
          ] as KeymapLayerCommand[],
        }));
        if (typeof releaseLayer === "function") cleanups.push(releaseLayer);
      } catch (error) {
        debug.note(`keymap layer error: ${error instanceof Error ? error.message : String(error)}`);
      }

      return runCleanups;
    } catch (error) {
      try {
        console.error("[draco-familiar] setup failed", error);
      } catch {
        /* ignore */
      }
      runCleanups();
      return () => {};
    }
  },
});
