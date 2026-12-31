// atlas.ts — sprite atlas loading + truecolor ANSI half-block parsing.
//
// The sibling sprite generator writes `familiar/sprites.json`:
//   { "version": 1, "cols": 36, "rows": 11,
//     "states": [ { "key": "rampant", "label": "...", "pose": "Rampant", "lines": ["<ANSI>", ...] } ] }
//
// OpenTUI's <text> does not interpret raw ANSI, so every line is parsed into
// styled runs ({ fg, bg, text }) that tui.tsx renders with <span style={...}>.
// If the atlas file is missing or malformed, a tiny inline fallback sprite is
// used so the plugin still loads.

import { existsSync, readFileSync } from "node:fs";

export interface SpriteRun {
  fg?: string;
  bg?: string;
  text: string;
}

export interface AtlasState {
  key: string;
  label?: string;
  pose?: string;
  lines: string[];
}

export interface ParsedSprite {
  key: string;
  label?: string;
  pose?: string;
  /** Parsed rows of styled runs (one array per terminal line). */
  runs: SpriteRun[][];
}

export interface SpriteAtlas {
  version: number;
  cols: number;
  rows: number;
  sprites: Record<string, ParsedSprite>;
  order: string[];
}

export interface AtlasLoadResult {
  atlas: SpriteAtlas;
  origin: "file" | "fallback";
  path?: string;
  error?: string;
}

export const SPRITE_KEYS = ["dormant", "sejant", "passant", "rampant", "volant"] as const;

/** Width of the sidebar's usable content area (sidebar is 42 cols minus 5 cols padding). */
export const SIDEBAR_SPRITE_MAX_COLS = 36;

// ---------------------------------------------------------------------------
// ANSI parsing
// ---------------------------------------------------------------------------

function toHex(r: number, g: number, b: number): string {
  const channel = (value: number) =>
    Math.max(0, Math.min(255, Math.round(Number.isFinite(value) ? value : 0)))
      .toString(16)
      .padStart(2, "0");
  return `#${channel(r)}${channel(g)}${channel(b)}`;
}

/**
 * Parse one line of truecolor ANSI (SGR 38;2 / 48;2 / 0 / 39 / 49) into
 * coalesced runs of styled text. Unknown SGR codes are ignored.
 */
export function parseAnsiLine(line: string): SpriteRun[] {
  const runs: SpriteRun[] = [];
  const src = typeof line === "string" ? line : "";
  let fg: string | undefined;
  let bg: string | undefined;
  let text = "";

  const flush = () => {
    if (!text) return;
    const last = runs[runs.length - 1];
    if (last && last.fg === fg && last.bg === bg) {
      last.text += text;
    } else {
      const run: SpriteRun = { text };
      if (fg) run.fg = fg;
      if (bg) run.bg = bg;
      runs.push(run);
    }
    text = "";
  };

  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (ch === "\u001b" && src[i + 1] === "[") {
      const end = src.indexOf("m", i + 2);
      if (end === -1) break; // malformed escape: stop, keep what we parsed
      const params = src
        .slice(i + 2, end)
        .split(";")
        .map((part) => (part === "" ? 0 : Number(part)));
      flush();
      for (let p = 0; p < params.length; p++) {
        const code = params[p];
        if (code === 0) {
          fg = undefined;
          bg = undefined;
        } else if (code === 39) {
          fg = undefined;
        } else if (code === 49) {
          bg = undefined;
        } else if (code === 38 && params[p + 1] === 2 && p + 4 < params.length) {
          fg = toHex(params[p + 2], params[p + 3], params[p + 4]);
          p += 4;
        } else if (code === 48 && params[p + 1] === 2 && p + 4 < params.length) {
          bg = toHex(params[p + 2], params[p + 3], params[p + 4]);
          p += 4;
        } else if ((code === 38 || code === 48) && params[p + 1] === 5 && p + 2 < params.length) {
          p += 2; // 256-color palette: unsupported, skip its arguments
        }
      }
      i = end + 1;
      continue;
    }
    if (ch === "\r" || ch === "\n") {
      i += 1;
      continue;
    }
    const cp = src.codePointAt(i);
    const glyph = cp === undefined ? ch : String.fromCodePoint(cp);
    text += glyph;
    i += glyph.length;
  }
  flush();
  return runs;
}

/** Number of terminal columns occupied by runs (half-block glyphs are 1 col). */
export function runsColumns(runs: SpriteRun[]): number {
  let width = 0;
  for (const run of runs) width += Array.from(run.text).length;
  return width;
}

/** Keep only the columns in [start, end) of a run list. */
export function sliceRuns(runs: SpriteRun[], start: number, end: number): SpriteRun[] {
  if (end <= start) return [];
  const out: SpriteRun[] = [];
  let pos = 0;
  for (const run of runs) {
    const chars = Array.from(run.text);
    const runStart = pos;
    const runEnd = pos + chars.length;
    pos = runEnd;
    if (runEnd <= start || runStart >= end) continue;
    const from = Math.max(0, start - runStart);
    const to = Math.min(chars.length, end - runStart);
    if (to <= from) continue;
    out.push({ ...run, text: chars.slice(from, to).join("") });
  }
  return out;
}

/**
 * Fit a sprite line into `maxCols` columns, cropping symmetrically around the
 * atlas width so every line of the sprite stays aligned. `maxCols <= 0` means
 * "no limit".
 */
export function fitRuns(runs: SpriteRun[], maxCols: number, totalCols?: number): SpriteRun[] {
  if (!Number.isFinite(maxCols) || maxCols <= 0) return runs;
  const width = Math.floor(maxCols);
  const total = typeof totalCols === "number" && totalCols > 0 ? totalCols : runsColumns(runs);
  if (total <= width) return runs;
  const start = Math.floor((total - width) / 2);
  return sliceRuns(runs, start, start + width);
}

// ---------------------------------------------------------------------------
// Atlas parsing
// ---------------------------------------------------------------------------

function asNonEmptyString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value : undefined;
}

function asPositiveInt(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.floor(value) : undefined;
}

/**
 * Validate + parse raw JSON into a SpriteAtlas. Throws on unusable input
 * (no valid states or no drawable lines); `loadAtlas` catches and falls back.
 */
export function parseAtlas(raw: unknown): SpriteAtlas {
  if (!raw || typeof raw !== "object") throw new Error("atlas: not an object");
  const record = raw as Record<string, unknown>;
  const states = Array.isArray(record.states) ? record.states : undefined;
  if (!states || states.length === 0) throw new Error("atlas: missing states[]");

  const sprites: Record<string, ParsedSprite> = {};
  const order: string[] = [];
  let observedCols = 0;
  let observedRows = 0;

  for (const entry of states) {
    if (!entry || typeof entry !== "object") continue;
    const state = entry as Record<string, unknown>;
    const key = asNonEmptyString(state.key);
    if (!key) continue;
    const lines = Array.isArray(state.lines)
      ? state.lines.filter((line): line is string => typeof line === "string")
      : [];
    if (lines.length === 0) continue;
    const runs = lines.map((line) => parseAnsiLine(line));
    for (const line of runs) observedCols = Math.max(observedCols, runsColumns(line));
    observedRows = Math.max(observedRows, runs.length);
    if (!sprites[key]) order.push(key);
    const sprite: ParsedSprite = { key, runs };
    const label = asNonEmptyString(state.label);
    const pose = asNonEmptyString(state.pose);
    if (label) sprite.label = label;
    if (pose) sprite.pose = pose;
    sprites[key] = sprite;
  }

  if (order.length === 0) throw new Error("atlas: no valid sprite states");

  const cols = Math.max(asPositiveInt(record.cols) ?? 0, observedCols);
  const rows = Math.max(asPositiveInt(record.rows) ?? 0, observedRows);

  // Pad every sprite to the common row count so states keep the same height.
  for (const key of order) {
    const sprite = sprites[key];
    while (sprite.runs.length < rows) sprite.runs.push([]);
  }

  return {
    version: asPositiveInt(record.version) ?? 1,
    cols: cols > 0 ? cols : 1,
    rows: rows > 0 ? rows : 1,
    sprites,
    order,
  };
}

/**
 * Pick the sprite for a state key, degrading gracefully when the atlas lacks
 * that key (falls back to passant, then to the first available sprite).
 */
export function spriteFor(atlas: SpriteAtlas, key: string): ParsedSprite | undefined {
  return atlas.sprites[key] ?? atlas.sprites.passant ?? atlas.sprites[atlas.order[0]];
}

// ---------------------------------------------------------------------------
// Inline fallback sprite (used until familiar/sprites.json exists / if broken)
// ---------------------------------------------------------------------------

// 12 x 12 pixel grid → 6 half-block lines. C = copper, E = ember, . = transparent.
const FALLBACK_PIXELS = [
  "............",
  "..C......C..",
  "..CC....CC..",
  "...CCCCCC...",
  "..CEECCECC..",
  ".CCCCCCCCCC.",
  "..CCCCCCCC..",
  "...CCCCCC...",
  "...ECCCCE...",
  "..CC.CC.CC..",
  ".CC..CC..CC.",
  "...........E",
];

const FALLBACK_PALETTE: Record<string, [number, number, number]> = {
  C: [184, 115, 51],
  E: [255, 140, 66],
};

function fallbackAnsiLine(top: string, bottom: string): string {
  const width = Math.max(top.length, bottom.length);
  let out = "";
  let open = false;
  for (let x = 0; x < width; x++) {
    const upper = FALLBACK_PALETTE[top[x] ?? "."];
    const lower = FALLBACK_PALETTE[bottom[x] ?? "."];
    if (!upper && !lower) {
      out += " ";
      continue;
    }
    out += "\u001b[0m";
    if (upper) out += `\u001b[38;2;${upper[0]};${upper[1]};${upper[2]}m`;
    if (lower) out += `\u001b[48;2;${lower[0]};${lower[1]};${lower[2]}m`;
    out += "▀";
    open = true;
  }
  return open ? `${out}\u001b[0m` : out;
}

export function fallbackSpriteLines(): string[] {
  const lines: string[] = [];
  for (let row = 0; row < FALLBACK_PIXELS.length; row += 2) {
    lines.push(fallbackAnsiLine(FALLBACK_PIXELS[row] ?? "", FALLBACK_PIXELS[row + 1] ?? ""));
  }
  return lines;
}

const FALLBACK_POSES: Record<(typeof SPRITE_KEYS)[number], string> = {
  dormant: "Dormant",
  sejant: "Sejant",
  passant: "Passant",
  rampant: "Rampant",
  volant: "Volant",
};

let cachedFallback: SpriteAtlas | undefined;

/** Build (once) the tiny inline fallback atlas used when sprites.json is unavailable. */
export function fallbackAtlas(): SpriteAtlas {
  if (cachedFallback) return cachedFallback;
  const lines = fallbackSpriteLines();
  const atlas = parseAtlas({
    version: 1,
    cols: 12,
    rows: lines.length,
    states: SPRITE_KEYS.map((key) => ({
      key,
      label: key,
      pose: FALLBACK_POSES[key],
      lines,
    })),
  });
  cachedFallback = atlas;
  return atlas;
}

// ---------------------------------------------------------------------------
// Disk loading
// ---------------------------------------------------------------------------

/**
 * Try each candidate path in order; the first readable, valid atlas wins.
 * Never throws: any failure degrades to the inline fallback sprite.
 */
export function loadAtlas(candidates: string[]): AtlasLoadResult {
  let lastError: string | undefined;
  for (const candidate of candidates) {
    if (typeof candidate !== "string" || candidate.length === 0) continue;
    try {
      if (!existsSync(candidate)) continue;
      const text = readFileSync(candidate, "utf8");
      const atlas = parseAtlas(JSON.parse(text));
      return { atlas, origin: "file", path: candidate };
    } catch (error) {
      lastError = `${candidate}: ${error instanceof Error ? error.message : String(error)}`;
    }
  }
  const result: AtlasLoadResult = { atlas: fallbackAtlas(), origin: "fallback" };
  if (lastError) result.error = lastError;
  return result;
}
