// state.ts — pure state machine for the draco-familiar TUI plugin.
//
// No OpenCode, Solid or filesystem imports live here so the whole module can be
// unit-tested with `bun test`. `tui.tsx` feeds it a `FamiliarSignals` snapshot
// collected from OpenCode's session data and `deriveFamiliarState` decides which
// wyvern state (and therefore which sprite, caption and accent) to show.

export type FamiliarStateKey =
  | "dormant"
  | "sejant"
  | "passant"
  | "rampant"
  | "volant"
  | "alerta"
  | "logro"
  | "pausa";

/** Sprite keys published by the sprite atlas (`familiar/sprites.json`). */
export type SpriteKey = "dormant" | "sejant" | "passant" | "rampant" | "volant";

export type AccentKey = "muted" | "primary" | "info" | "success" | "warning" | "error";

export type OutcomeKind = "succeeded" | "failed" | "interrupted";

export type IdleStateKey = "passant" | "sejant";

export interface FamiliarStateSpec {
  readonly key: FamiliarStateKey;
  /** Spanish caption shown in the sidebar and the panel. */
  readonly caption: string;
  /** Atlas sprite key rendered for this state. */
  readonly sprite: SpriteKey;
  /** Semantic accent used for the caption (mapped to theme tokens in tui.tsx). */
  readonly accent: AccentKey;
}

/**
 * Canonical state table. Several states intentionally reuse a sprite and differ
 * only in caption/accent (`alerta` reuses rampant, `logro` reuses passant,
 * `pausa` reuses sejant).
 */
export const FAMILIAR_STATES: Readonly<Record<FamiliarStateKey, FamiliarStateSpec>> = {
  dormant: { key: "dormant", caption: "Dormido", sprite: "dormant", accent: "muted" },
  sejant: { key: "sejant", caption: "Alerta", sprite: "sejant", accent: "info" },
  passant: { key: "passant", caption: "De guardia", sprite: "passant", accent: "success" },
  rampant: { key: "rampant", caption: "Cazando", sprite: "rampant", accent: "warning" },
  volant: { key: "volant", caption: "En vuelo", sprite: "volant", accent: "info" },
  alerta: { key: "alerta", caption: "¡Alerta!", sprite: "rampant", accent: "error" },
  logro: { key: "logro", caption: "¡Logro!", sprite: "passant", accent: "primary" },
  pausa: { key: "pausa", caption: "Pausa", sprite: "sejant", accent: "info" },
};

export const STATE_KEYS = Object.keys(FAMILIAR_STATES) as FamiliarStateKey[];

/** Time thresholds (ms) used by the derivation. */
export const THRESHOLDS = {
  /** A run longer than this takes flight (En vuelo). */
  flightAfterMs: 45_000,
  /** Succeeded flash (¡Logro!). */
  logroFlashMs: 8_000,
  /** Failed flash (¡Alerta!). */
  alertaFlashMs: 30_000,
  /** Interrupted flash (Pausa). */
  pausaFlashMs: 10_000,
  /** Idle inactivity before falling asleep (Dormido). */
  dormantAfterMs: 10 * 60_000,
} as const;

export type ThresholdKey = keyof typeof THRESHOLDS;

export interface FamiliarSignals {
  /** The session itself is executing (`session.status(sessionID) === "running"`). */
  running: boolean;
  /** How long the current run has been going, when known. */
  runningForMs?: number | null;
  /** A direct child (subagent) session is executing. */
  childRunning: boolean;
  /** A permission request is pending for this session. */
  pendingPermission: boolean;
  /** A question/form is pending for this session. */
  pendingForm: boolean;
  /** Outcome of the last execution (event outcome or durable session outcome). */
  lastOutcome?: OutcomeKind | null;
  /** Age of that outcome, when known. */
  outcomeAgeMs?: number | null;
  /** Age of the most recent sign of activity, when known. */
  lastActivityAgeMs?: number | null;
}

export interface DeriveOptions {
  /** Which state to show while idle but recently active (default: "passant"). */
  idleState?: IdleStateKey;
  /** Override individual thresholds (used by tests or future tuning options). */
  thresholds?: Partial<Record<ThresholdKey, number>>;
}

export interface FamiliarDerivation {
  state: FamiliarStateKey;
  spec: FamiliarStateSpec;
  /** Short Spanish explanation of why this state was picked (shown in the panel). */
  reason: string;
}

function ageValue(value: number | null | undefined): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined;
}

/**
 * Derive the familiar state from a signal snapshot.
 *
 * Precedence (highest first):
 *  1. Pending permission or form  → alerta  (¡Alerta!, rampant, error accent)
 *  2. Running with a running child, or running ≥ flightAfterMs → volant (En vuelo)
 *  3. Running                     → rampant (Cazando)
 *  4. Outcome flashes:
 *       succeeded   < logroFlashMs  → logro  (¡Logro!, passant)
 *       failed      < alertaFlashMs → alerta (¡Alerta!, rampant)
 *       interrupted < pausaFlashMs  → pausa  (Pausa, sejant)
 *  5. No activity for ≥ dormantAfterMs → dormant (Dormido)
 *  6. Otherwise                    → idleState (passant "De guardia" by default; sejant "Alerta" if configured)
 */
export function deriveFamiliarState(
  signals: FamiliarSignals,
  options: DeriveOptions = {},
): FamiliarDerivation {
  const thresholds = { ...THRESHOLDS, ...(options.thresholds ?? {}) };
  const idleState: IdleStateKey = options.idleState === "sejant" ? "sejant" : "passant";

  const pick = (state: FamiliarStateKey, reason: string): FamiliarDerivation => ({
    state,
    spec: FAMILIAR_STATES[state],
    reason,
  });

  if (signals.pendingPermission && signals.pendingForm) {
    return pick("alerta", "permiso y pregunta pendientes");
  }
  if (signals.pendingPermission) return pick("alerta", "permiso pendiente");
  if (signals.pendingForm) return pick("alerta", "pregunta pendiente");

  if (signals.running || signals.childRunning) {
    if (signals.childRunning) return pick("volant", "subagente en marcha");
    const runningFor = ageValue(signals.runningForMs);
    if (runningFor !== undefined && runningFor >= thresholds.flightAfterMs) {
      return pick("volant", `ejecución en curso desde hace ${Math.round(runningFor / 1000)} s`);
    }
    return pick("rampant", "ejecución en curso");
  }

  const outcomeAge = ageValue(signals.outcomeAgeMs);
  if (signals.lastOutcome && outcomeAge !== undefined) {
    if (signals.lastOutcome === "succeeded" && outcomeAge < thresholds.logroFlashMs) {
      return pick("logro", "ejecución completada");
    }
    if (signals.lastOutcome === "failed" && outcomeAge < thresholds.alertaFlashMs) {
      return pick("alerta", "ejecución fallida");
    }
    if (signals.lastOutcome === "interrupted" && outcomeAge < thresholds.pausaFlashMs) {
      return pick("pausa", "ejecución interrumpida");
    }
  }

  const idleFor = ageValue(signals.lastActivityAgeMs);
  if (idleFor !== undefined && idleFor >= thresholds.dormantAfterMs) {
    return pick("dormant", "sin actividad");
  }

  return pick(idleState, "en espera");
}

export function normalizeOutcome(value: unknown): OutcomeKind | undefined {
  return value === "succeeded" || value === "failed" || value === "interrupted" ? value : undefined;
}

// ---------------------------------------------------------------------------
// emberclaw (provisional hero look; per-project dragons come later)
// Canonical trait order: pose head wings tail dorsum integument skin tincture.
// Source: draconarium README ("draconarium traits emberclaw").
// ---------------------------------------------------------------------------

export interface Trait {
  readonly axis: string;
  readonly label: string;
  readonly value: string;
}

export const EMBERCLAW = {
  name: "emberclaw",
  traits: [
    { axis: "pose", label: "Pose", value: "Passant" },
    { axis: "head", label: "Cabeza", value: "Horned" },
    { axis: "wings", label: "Alas", value: "Bat" },
    { axis: "tail", label: "Cola", value: "Spade" },
    { axis: "dorsum", label: "Dorso", value: "Smooth" },
    { axis: "integument", label: "Integumento", value: "Pebbled" },
    { axis: "skin", label: "Piel", value: "Scaled" },
    { axis: "tincture", label: "Tintura", value: "Copper" },
  ] as const satisfies readonly Trait[],
} as const;

export function traitValues(): string[] {
  return EMBERCLAW.traits.map((trait) => trait.value);
}

/**
 * Wrap the 8 trait names into lines of at most `maxCols` columns (ASCII width),
 * joined with " · ". Used for the compact sidebar traits line(s).
 */
export function wrapTraitNames(maxCols: number): string[] {
  const sep = " · ";
  const width = Number.isFinite(maxCols) && maxCols > 0 ? Math.floor(maxCols) : 30;
  const lines: string[] = [];
  let current = "";
  for (const item of traitValues()) {
    if (!current) {
      current = item;
    } else if (current.length + sep.length + item.length <= width) {
      current += sep + item;
    } else {
      lines.push(current);
      current = item;
    }
  }
  if (current) lines.push(current);
  return lines;
}
