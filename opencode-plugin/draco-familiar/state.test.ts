import { describe, expect, test } from "bun:test";

import {
  EMBERCLAW,
  FAMILIAR_STATES,
  STATE_KEYS,
  THRESHOLDS,
  type FamiliarSignals,
  type FamiliarStateKey,
  deriveFamiliarState,
  normalizeOutcome,
  traitValues,
  wrapTraitNames,
} from "./state";

const idle: FamiliarSignals = {
  running: false,
  childRunning: false,
  pendingPermission: false,
  pendingForm: false,
};

describe("state table", () => {
  test("exposes the 8 documented states with the expected captions and sprites", () => {
    const expected: Record<FamiliarStateKey, { caption: string; sprite: string; accent: string }> = {
      dormant: { caption: "Dormido", sprite: "dormant", accent: "muted" },
      sejant: { caption: "Alerta", sprite: "sejant", accent: "info" },
      passant: { caption: "De guardia", sprite: "passant", accent: "success" },
      rampant: { caption: "Cazando", sprite: "rampant", accent: "warning" },
      volant: { caption: "En vuelo", sprite: "volant", accent: "info" },
      alerta: { caption: "¡Alerta!", sprite: "rampant", accent: "error" },
      logro: { caption: "¡Logro!", sprite: "passant", accent: "primary" },
      pausa: { caption: "Pausa", sprite: "sejant", accent: "info" },
    };
    expect(STATE_KEYS.sort()).toEqual(Object.keys(expected).sort());
    for (const key of STATE_KEYS) {
      expect(FAMILIAR_STATES[key].key).toBe(key);
      expect(FAMILIAR_STATES[key].caption).toBe(expected[key].caption);
      expect(FAMILIAR_STATES[key].sprite).toBe(expected[key].sprite as never);
      expect(FAMILIAR_STATES[key].accent).toBe(expected[key].accent as never);
    }
  });

  test("alerta/logro/pausa reuse existing sprites with different accents", () => {
    expect(FAMILIAR_STATES.alerta.sprite).toBe("rampant");
    expect(FAMILIAR_STATES.logro.sprite).toBe("passant");
    expect(FAMILIAR_STATES.pausa.sprite).toBe("sejant");
    expect(FAMILIAR_STATES.alerta.accent).not.toBe(FAMILIAR_STATES.rampant.accent);
    expect(FAMILIAR_STATES.logro.accent).not.toBe(FAMILIAR_STATES.passant.accent);
  });
});

describe("deriveFamiliarState precedence", () => {
  test("pending permission wins over everything", () => {
    const cases: FamiliarSignals[] = [
      { ...idle, pendingPermission: true },
      { ...idle, pendingPermission: true, running: true, childRunning: true, runningForMs: 999_999 },
      { ...idle, pendingPermission: true, lastOutcome: "succeeded", outcomeAgeMs: 0 },
      { ...idle, pendingPermission: true, lastActivityAgeMs: 0 },
      { ...idle, pendingPermission: true, lastActivityAgeMs: 3_600_000 },
    ];
    for (const signals of cases) {
      const result = deriveFamiliarState(signals);
      expect(result.state).toBe("alerta");
      expect(result.spec.caption).toBe("¡Alerta!");
      expect(result.spec.accent).toBe("error");
      expect(result.reason.length).toBeGreaterThan(0);
    }
  });

  test("pending question/form wins like a permission", () => {
    expect(deriveFamiliarState({ ...idle, pendingForm: true, running: true }).state).toBe("alerta");
    expect(deriveFamiliarState({ ...idle, pendingPermission: true, pendingForm: true }).reason).toContain("permiso");
  });

  test("running session is Cazando", () => {
    const result = deriveFamiliarState({ ...idle, running: true, runningForMs: 0 });
    expect(result.state).toBe("rampant");
    expect(result.spec.caption).toBe("Cazando");
    expect(result.spec.sprite).toBe("rampant");
  });

  test("running without a known duration stays Cazando", () => {
    expect(deriveFamiliarState({ ...idle, running: true }).state).toBe("rampant");
    expect(deriveFamiliarState({ ...idle, running: true, runningForMs: null }).state).toBe("rampant");
  });

  test("running >= 45 s takes flight", () => {
    expect(deriveFamiliarState({ ...idle, running: true, runningForMs: 44_999 }).state).toBe("rampant");
    expect(deriveFamiliarState({ ...idle, running: true, runningForMs: 45_000 }).state).toBe("volant");
    expect(deriveFamiliarState({ ...idle, running: true, runningForMs: 120_000 }).spec.caption).toBe("En vuelo");
  });

  test("a running child session takes flight even when the parent is idle", () => {
    expect(deriveFamiliarState({ ...idle, childRunning: true }).state).toBe("volant");
    expect(deriveFamiliarState({ ...idle, running: true, childRunning: true, runningForMs: 0 }).state).toBe("volant");
  });

  test("a running child does not outrank a pending permission", () => {
    expect(deriveFamiliarState({ ...idle, childRunning: true, pendingPermission: true }).state).toBe("alerta");
  });

  test("succeeded flashes Logro for 8 s then falls back", () => {
    expect(deriveFamiliarState({ ...idle, lastOutcome: "succeeded", outcomeAgeMs: 0 }).state).toBe("logro");
    expect(deriveFamiliarState({ ...idle, lastOutcome: "succeeded", outcomeAgeMs: 7_999 }).state).toBe("logro");
    const after = deriveFamiliarState({
      ...idle,
      lastOutcome: "succeeded",
      outcomeAgeMs: 8_000,
      lastActivityAgeMs: 8_000,
    });
    expect(after.state).toBe("passant");
    expect(after.spec.caption).toBe("De guardia");
    expect(after.spec.sprite).toBe("passant");
  });

  test("failed flashes Alerta for 30 s then falls back", () => {
    expect(deriveFamiliarState({ ...idle, lastOutcome: "failed", outcomeAgeMs: 0 }).state).toBe("alerta");
    expect(deriveFamiliarState({ ...idle, lastOutcome: "failed", outcomeAgeMs: 29_999 }).state).toBe("alerta");
    expect(
      deriveFamiliarState({ ...idle, lastOutcome: "failed", outcomeAgeMs: 30_000, lastActivityAgeMs: 30_000 }).state,
    ).toBe("passant");
  });

  test("interrupted shows Pausa (sejant sprite) for 10 s then falls back", () => {
    const during = deriveFamiliarState({ ...idle, lastOutcome: "interrupted", outcomeAgeMs: 1_000 });
    expect(during.state).toBe("pausa");
    expect(during.spec.sprite).toBe("sejant");
    expect(during.spec.caption).toBe("Pausa");
    expect(
      deriveFamiliarState({ ...idle, lastOutcome: "interrupted", outcomeAgeMs: 10_000, lastActivityAgeMs: 10_000 })
        .state,
    ).toBe("passant");
  });

  test("running outranks a finished outcome flash", () => {
    const result = deriveFamiliarState({
      ...idle,
      running: true,
      runningForMs: 1000,
      lastOutcome: "succeeded",
      outcomeAgeMs: 500,
    });
    expect(result.state).toBe("rampant");
  });

  test("no activity for 10 minutes falls asleep", () => {
    expect(deriveFamiliarState({ ...idle, lastActivityAgeMs: 599_999 }).state).toBe("passant");
    expect(deriveFamiliarState({ ...idle, lastActivityAgeMs: 600_000 }).state).toBe("dormant");
    expect(deriveFamiliarState({ ...idle, lastActivityAgeMs: 600_000 }).spec.caption).toBe("Dormido");
  });

  test("an expired outcome flash falls through to dormancy", () => {
    const result = deriveFamiliarState({
      ...idle,
      lastOutcome: "succeeded",
      outcomeAgeMs: 9_000,
      lastActivityAgeMs: 700_000,
    });
    // Flash already expired, so inactivity wins.
    expect(result.state).toBe("dormant");
  });

  test("unknown activity age does not sleep", () => {
    expect(deriveFamiliarState({ ...idle }).state).toBe("passant");
    expect(deriveFamiliarState({ ...idle, lastActivityAgeMs: null }).state).toBe("passant");
  });

  test("idleState option switches the recent-idle caption to sejant", () => {
    const result = deriveFamiliarState({ ...idle, lastActivityAgeMs: 1_000 }, { idleState: "sejant" });
    expect(result.state).toBe("sejant");
    expect(result.spec.caption).toBe("Alerta");
    expect(result.spec.sprite).toBe("sejant");
    // Dormancy still wins when inactive long enough.
    expect(deriveFamiliarState({ ...idle, lastActivityAgeMs: 700_000 }, { idleState: "sejant" }).state).toBe("dormant");
  });

  test("custom thresholds are honoured", () => {
    const result = deriveFamiliarState(
      { ...idle, running: true, runningForMs: 5_000 },
      { thresholds: { flightAfterMs: 5_000 } },
    );
    expect(result.state).toBe("volant");
    const logro = deriveFamiliarState(
      { ...idle, lastOutcome: "succeeded", outcomeAgeMs: 500 },
      { thresholds: { logroFlashMs: 100 } },
    );
    expect(logro.state).toBe("passant");
  });

  test("negative or NaN ages are treated as unknown", () => {
    expect(deriveFamiliarState({ ...idle, running: true, runningForMs: -5 }).state).toBe("rampant");
    expect(deriveFamiliarState({ ...idle, lastOutcome: "failed", outcomeAgeMs: -1 }).state).toBe("passant");
    expect(deriveFamiliarState({ ...idle, lastOutcome: "failed", outcomeAgeMs: Number.NaN }).state).toBe("passant");
    expect(deriveFamiliarState({ ...idle, lastActivityAgeMs: Number.NaN }).state).toBe("passant");
  });

  test("default thresholds match the documented values", () => {
    expect(THRESHOLDS.flightAfterMs).toBe(45_000);
    expect(THRESHOLDS.logroFlashMs).toBe(8_000);
    expect(THRESHOLDS.alertaFlashMs).toBe(30_000);
    expect(THRESHOLDS.pausaFlashMs).toBe(10_000);
    expect(THRESHOLDS.dormantAfterMs).toBe(600_000);
  });

  test("normalizeOutcome accepts only the three outcomes", () => {
    expect(normalizeOutcome("succeeded")).toBe("succeeded");
    expect(normalizeOutcome("failed")).toBe("failed");
    expect(normalizeOutcome("interrupted")).toBe("interrupted");
    expect(normalizeOutcome("cancelled")).toBeUndefined();
    expect(normalizeOutcome(undefined)).toBeUndefined();
  });
});

describe("emberclaw traits", () => {
  test("lists the 8 canonical traits", () => {
    expect(traitValues()).toEqual([
      "Passant",
      "Horned",
      "Bat",
      "Spade",
      "Smooth",
      "Pebbled",
      "Scaled",
      "Copper",
    ]);
    expect(EMBERCLAW.traits.map((trait) => trait.axis)).toEqual([
      "pose",
      "head",
      "wings",
      "tail",
      "dorsum",
      "integument",
      "skin",
      "tincture",
    ]);
  });

  test("wrapTraitNames keeps every trait and wraps to the sidebar width", () => {
    const lines = wrapTraitNames(36);
    expect(lines.length).toBe(2);
    expect(lines.join(" · ")).toBe(traitValues().join(" · "));
    for (const line of lines) expect(line.length).toBeLessThanOrEqual(36);
  });

  test("wrapTraitNames degrades safely for tiny/odd widths", () => {
    const tiny = wrapTraitNames(4);
    expect(tiny).toEqual(traitValues());
    expect(wrapTraitNames(Number.NaN)).toBeTruthy();
  });
});
