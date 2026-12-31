import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import {
  SIDEBAR_SPRITE_MAX_COLS,
  SPRITE_KEYS,
  fallbackAtlas,
  fallbackSpriteLines,
  fitRuns,
  loadAtlas,
  parseAnsiLine,
  parseAtlas,
  runsColumns,
  sliceRuns,
  spriteFor,
} from "./atlas";

const REAL_ATLAS = "/home/ma7ito/dev/blood-projects/draconarium/familiar/sprites.json";

describe("parseAnsiLine", () => {
  test("parses truecolor fg+bg half blocks and coalesces identical styles", () => {
    const runs = parseAnsiLine("\u001b[38;2;255;0;10m\u001b[48;2;0;16;255m▀▀\u001b[0m");
    expect(runs).toEqual([{ fg: "#ff000a", bg: "#0010ff", text: "▀▀" }]);
  });

  test("handles fg-only, bg-only, transparent spaces and style changes", () => {
    const line =
      "\u001b[38;2;255;255;255m▀\u001b[48;2;1;2;3m▀\u001b[0m \u001b[38;2;10;20;30m▄\u001b[0m";
    const runs = parseAnsiLine(line);
    expect(runs).toEqual([
      { fg: "#ffffff", text: "▀" },
      { fg: "#ffffff", bg: "#010203", text: "▀" },
      { text: " " },
      { fg: "#0a141e", text: "▄" },
    ]);
  });

  test("reset splits runs and 39/49 clear only their channel", () => {
    const runs = parseAnsiLine(
      "\u001b[38;2;1;1;1m\u001b[48;2;2;2;2m▀\u001b[39m▀\u001b[49m▀\u001b[0m▀",
    );
    expect(runs).toEqual([
      { fg: "#010101", bg: "#020202", text: "▀" },
      { bg: "#020202", text: "▀" },
      { text: "▀▀" },
    ]);
  });

  test("padding is preserved as spaces", () => {
    const runs = parseAnsiLine("\u001b[38;2;184;115;51m▀\u001b[0m");
    expect(runsColumns(runs)).toBe(1);
    expect(parseAnsiLine("  \u001b[38;2;184;115;51m▀\u001b[0m  ")).toEqual([
      { text: "  " },
      { fg: "#b87333", text: "▀" },
      { text: "  " },
    ]);
  });

  test("tolerates empty strings, plain text and malformed escapes", () => {
    expect(parseAnsiLine("")).toEqual([]);
    expect(parseAnsiLine("abc")).toEqual([{ text: "abc" }]);
    expect(parseAnsiLine("▀\u001b[38;2;1;2")).toEqual([{ text: "▀" }]);
    expect(parseAnsiLine(null as unknown as string)).toEqual([]);
  });

  test("clamps out-of-range channels", () => {
    expect(parseAnsiLine("\u001b[38;2;300;-5;12m▀")).toEqual([{ fg: "#ff000c", text: "▀" }]);
  });
});

describe("sliceRuns / fitRuns", () => {
  const line = parseAnsiLine("abcdefghij");

  test("sliceRuns keeps the requested columns across runs", () => {
    const runs = parseAnsiLine("\u001b[38;2;1;1;1mab\u001b[38;2;2;2;2mcdef\u001b[0m");
    expect(sliceRuns(runs, 1, 4)).toEqual([
      { fg: "#010101", text: "b" },
      { fg: "#020202", text: "cd" },
    ]);
    expect(sliceRuns(runs, 0, 6)).toEqual(runs);
    expect(sliceRuns(runs, 4, 4)).toEqual([]);
  });

  test("fitRuns crops symmetrically around the atlas width", () => {
    const cropped = fitRuns(line, 6, 10);
    expect(cropped).toEqual([{ text: "cdefgh" }]);
  });

  test("fitRuns leaves narrower or unlimited cases untouched", () => {
    expect(fitRuns(line, 10, 10)).toBe(line);
    expect(fitRuns(line, 20, 10)).toBe(line);
    expect(fitRuns(line, 0, 10)).toBe(line);
    expect(fitRuns(line, -3, 10)).toBe(line);
    expect(fitRuns(line, 1, 10)).toEqual([{ text: "e" }]);
  });

  test("fitRuns stays aligned across lines even when a line is shorter", () => {
    const short = parseAnsiLine("abc");
    expect(fitRuns(short, 6, 10)).toEqual([{ text: "c" }]); // start=2 → only column 2 survives
    const padded = parseAnsiLine(" abc   ");
    expect(fitRuns(padded, 6, 10)).toEqual([{ text: "bc   " }]);
  });
});

describe("parseAtlas", () => {
  function sample(json: unknown): unknown {
    return json;
  }

  test("parses states, computes cols/rows and pads short sprites", () => {
    const atlas = parseAtlas(
      sample({
        version: 1,
        cols: 4,
        rows: 3,
        states: [
          {
            key: "rampant",
            label: "Cazando",
            pose: "Rampant",
            lines: ["\u001b[38;2;255;0;0m▀▀▀▀\u001b[0m", "\u001b[38;2;0;255;0m▄▄▄▄\u001b[0m"],
          },
          { key: "dormant", lines: ["▀▀▀▀"] },
        ],
      }),
    );
    expect(atlas.version).toBe(1);
    expect(atlas.cols).toBe(4);
    expect(atlas.rows).toBe(3);
    expect(atlas.order).toEqual(["rampant", "dormant"]);
    expect(atlas.sprites.rampant.runs.length).toBe(3); // padded to rows
    expect(atlas.sprites.rampant.runs[2]).toEqual([]);
    expect(atlas.sprites.rampant.label).toBe("Cazando");
    expect(atlas.sprites.dormant.runs.length).toBe(3);
  });

  test("infers cols/rows from the lines when missing and tolerates unknown keys", () => {
    const atlas = parseAtlas({
      states: [{ key: "future", lines: ["▀▀▀▀▀▀", "▀▀▀▀▀▀"] }],
    });
    expect(atlas.cols).toBe(6);
    expect(atlas.rows).toBe(2);
    expect(atlas.order).toEqual(["future"]);
    expect(atlas.version).toBe(1);
  });

  test("spriteFor falls back to passant then to the first sprite", () => {
    const atlas = parseAtlas({
      cols: 1,
      rows: 1,
      states: [
        { key: "passant", lines: ["▀"] },
        { key: "rampant", lines: ["▄"] },
      ],
    });
    expect(spriteFor(atlas, "rampant")?.key).toBe("rampant");
    expect(spriteFor(atlas, "volant")?.key).toBe("passant");
    const only = parseAtlas({ states: [{ key: "dormant", lines: ["▀"] }] });
    expect(spriteFor(only, "volant")?.key).toBe("dormant");
  });

  test("throws on unusable input", () => {
    expect(() => parseAtlas(null)).toThrow();
    expect(() => parseAtlas({})).toThrow();
    expect(() => parseAtlas({ states: [] })).toThrow();
    expect(() => parseAtlas({ states: [{ key: "", lines: ["▀"] }] })).toThrow();
    expect(() => parseAtlas({ states: [{ key: "x", lines: [] }] })).toThrow();
    expect(() => parseAtlas({ states: [{ key: "x", lines: [1, null] }] })).toThrow();
  });

  test("skips malformed entries but keeps valid ones", () => {
    const atlas = parseAtlas({
      states: [
        null,
        { key: "sejant", lines: ["▀"] },
        { key: "bad", lines: "nope" },
        { lines: ["▀"] },
      ],
    });
    expect(atlas.order).toEqual(["sejant"]);
  });
});

describe("fallback atlas", () => {
  test("covers all five sprite keys with drawable half-block lines", () => {
    const atlas = fallbackAtlas();
    expect(atlas.order.sort()).toEqual([...SPRITE_KEYS].sort());
    expect(atlas.cols).toBe(12);
    expect(atlas.rows).toBe(fallbackSpriteLines().length);
    for (const key of SPRITE_KEYS) {
      const sprite = atlas.sprites[key];
      expect(sprite).toBeDefined();
      expect(sprite.runs.length).toBe(atlas.rows);
      expect(sprite.runs.every((line) => runsColumns(line) <= atlas.cols)).toBe(true);
    }
    expect(fallbackSpriteLines().every((line) => line.includes("▀"))).toBe(true);
  });

  test("fallback sprite fits the sidebar without cropping", () => {
    const atlas = fallbackAtlas();
    expect(atlas.cols).toBeLessThanOrEqual(SIDEBAR_SPRITE_MAX_COLS);
  });
});

describe("loadAtlas", () => {
  test("falls back when no candidate exists or files are broken", () => {
    const dir = "/tmp/opencode/draco-familiar-test";
    mkdirSync(dir, { recursive: true });
    const broken = join(dir, "broken.json");
    writeFileSync(broken, "{ not json");
    const result = loadAtlas([join(dir, "missing.json"), broken, ""]);
    expect(result.origin).toBe("fallback");
    expect(result.atlas.order.length).toBeGreaterThan(0);
    expect(result.error).toContain("broken.json");
    rmSync(broken, { force: true });
  });

  test("loads the first valid candidate file", () => {
    const dir = "/tmp/opencode/draco-familiar-test";
    mkdirSync(dir, { recursive: true });
    const good = join(dir, "sprites.json");
    writeFileSync(
      good,
      JSON.stringify({
        version: 1,
        cols: 3,
        rows: 1,
        states: [{ key: "passant", label: "De guardia", pose: "Passant", lines: ["\u001b[38;2;184;115;51m▀▀▀\u001b[0m"] }],
      }),
    );
    const result = loadAtlas([join(dir, "missing.json"), good]);
    expect(result.origin).toBe("file");
    expect(result.path).toBe(good);
    expect(result.atlas.cols).toBe(3);
    expect(result.atlas.sprites.passant.runs[0]).toEqual([{ fg: "#b87333", text: "▀▀▀" }]);
    rmSync(good, { force: true });
  });
});

describe("real sibling atlas (when present)", () => {
  const present = existsSync(REAL_ATLAS);

  test.skipIf(!present)("parses familiar/sprites.json: every state, line and width", () => {
    const raw = JSON.parse(readFileSync(REAL_ATLAS, "utf8"));
    const atlas = parseAtlas(raw);
    expect(atlas.order.length).toBeGreaterThan(0);
    for (const key of SPRITE_KEYS) {
      const sprite = atlas.sprites[key];
      if (!sprite) continue; // atlas may grow keys; missing ones fall back at render time
      for (const line of sprite.runs) {
        expect(Array.isArray(line)).toBe(true);
        expect(runsColumns(line)).toBeLessThanOrEqual(atlas.cols);
        expect(Array.isArray(line) && line.every((run) => typeof run.text === "string" && run.text.length > 0)).toBe(true);
      }
      // Render at sidebar width without throwing.
      for (const line of sprite.runs) {
        const fitted = fitRuns(line, SIDEBAR_SPRITE_MAX_COLS, atlas.cols);
        expect(runsColumns(fitted)).toBeLessThanOrEqual(Math.min(SIDEBAR_SPRITE_MAX_COLS, atlas.cols));
      }
    }
  });
});
