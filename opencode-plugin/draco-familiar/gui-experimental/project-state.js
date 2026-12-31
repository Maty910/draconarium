"use strict";

// Lógica pura de actividad por proyecto para la prueba GUI de escritorio.
// Sin imports de OpenCode, reloj, DOM ni efectos: recibe snapshots/eventos y devuelve el siguiente
// estado. Las reglas y umbrales son los del TUI (state.ts); la agregación por proyecto está aquí.

/**
 * @typedef {"dormant" | "sejant" | "passant" | "rampant" | "volant" | "alerta" | "logro" | "pausa"} FamiliarStateKey
 * @typedef {"muted" | "primary" | "info" | "success" | "warning" | "error"} AccentKey
 * @typedef {"succeeded" | "failed" | "interrupted"} OutcomeKind
 * @typedef {"idle" | "busy" | "waiting-permission" | "waiting-question" | "error"} SessionStatus
 * @typedef {{ id: string, serverId: string, directory: string, title?: string, parentId?: string, projectId?: string, busy?: boolean, status?: SessionStatus, version?: number, created?: number, updated?: number }} SessionSnapshot
 * @typedef {{ serverId: string, directory: string }} ProjectScope
 * @typedef {{ kind: OutcomeKind, at: number }} OutcomeRecord
 * @typedef {{ startedEventAt?: number, inferredStartAt?: number, outcome?: OutcomeRecord, lastEventAt?: number }} SessionRuntime
 * @typedef {{ runtime: Map<string, SessionRuntime> }} ActivityState
 * @typedef {{ type?: string, serverId?: string, server?: string, data?: Record<string, any>, at?: number }} RawServerEvent
 * @typedef {{ type: string, serverId: string, sessionId: string, at: number }} NormalizedEvent
 * @typedef {{ sessions: number, running: number, subagentsRunning: number, waitingPermission: number, waitingQuestion: number, recentFailed: number, recentSucceeded: number, recentInterrupted: number }} ProjectCounts
 * @typedef {{ key: FamiliarStateKey, caption: string, sprite: string, accent: AccentKey }} FamiliarStateSpec
 * @typedef {{ scopeKey: string, hasProject: boolean, state: FamiliarStateKey, spec: FamiliarStateSpec, reason: string, summary: string, counts: ProjectCounts, nextChangeAt: number | null, lastActivityAt: number | null }} ProjectDerivation
 * @typedef {{ scope?: Partial<ProjectScope> | null, sessions?: unknown[] | null, activity?: ActivityState | null, now?: number, idleState?: string, thresholds?: Record<string, number> }} DeriveInput
 */

const THRESHOLDS = Object.freeze({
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
});

/**
 * Misma tabla que `FAMILIAR_STATES` del TUI.
 * @type {Readonly<Record<FamiliarStateKey, FamiliarStateSpec>>}
 */
const FAMILIAR_STATES = Object.freeze({
    dormant: { key: "dormant", caption: "Dormido", sprite: "dormant", accent: "muted" },
    sejant: { key: "sejant", caption: "Alerta", sprite: "sejant", accent: "info" },
    passant: { key: "passant", caption: "De guardia", sprite: "passant", accent: "success" },
    rampant: { key: "rampant", caption: "Cazando", sprite: "rampant", accent: "warning" },
    volant: { key: "volant", caption: "En vuelo", sprite: "volant", accent: "info" },
    alerta: { key: "alerta", caption: "¡Alerta!", sprite: "rampant", accent: "error" },
    logro: { key: "logro", caption: "¡Logro!", sprite: "passant", accent: "primary" },
    pausa: { key: "pausa", caption: "Pausa", sprite: "sejant", accent: "info" },
});

// Desempate determinista si dos eventos terminales comparten milisegundo.
/** @type {Readonly<Record<OutcomeKind, number>>} */
const OUTCOME_TIE_RANK = Object.freeze({ failed: 3, succeeded: 2, interrupted: 1 });

/** @type {Readonly<Record<string, number>>} */
const STATUS_RANK = Object.freeze({
    idle: 1,
    busy: 2,
    error: 3,
    "waiting-question": 4,
    "waiting-permission": 5,
});

const EVENT_TYPES = new Set([
    "session.execution.started",
    "session.execution.succeeded",
    "session.execution.failed",
    "session.execution.interrupted",
    "permission.asked",
    "permission.replied",
    "form.created",
    "form.replied",
    "form.cancelled",
    "session.deleted",
]);

/**
 * @param {unknown} value
 * @returns {string}
 */
function text(value) {
    return typeof value === "string" && value.length > 0 ? value : "";
}

/**
 * @param {unknown} value
 * @returns {number | undefined}
 */
function finiteTime(value) {
    return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined;
}

/**
 * @param {unknown} value
 * @returns {OutcomeKind | undefined}
 */
function normalizeOutcome(value) {
    return value === "succeeded" || value === "failed" || value === "interrupted" ? value : undefined;
}

/**
 * @param {string} serverId
 * @param {string} sessionId
 * @returns {string}
 */
function activityKey(serverId, sessionId) {
    return `${serverId}\u0000${sessionId}`;
}

/** @returns {ActivityState} */
function createActivityState() {
    return { runtime: new Map() };
}

/**
 * @param {Partial<ProjectScope> | null | undefined} scope
 * @returns {{ serverId: string, directory: string, valid: boolean }}
 */
function normalizeScope(scope) {
    const serverId = text(scope && scope.serverId);
    const directory = text(scope && scope.directory);
    return { serverId, directory, valid: Boolean(serverId && directory) };
}

/**
 * @param {Partial<ProjectScope> | null | undefined} scope
 * @returns {string}
 */
function scopeKey(scope) {
    const norm = normalizeScope(scope);
    return `${norm.serverId}\u0000${norm.directory}`;
}

/**
 * @param {SessionSnapshot} session
 * @returns {string}
 */
function sessionKey(session) {
    return activityKey(text(session.serverId), text(session.id));
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isSessionRunning(value) {
    if (!value || typeof value !== "object") return false;
    const session = /** @type {Record<string, any>} */ (value);
    return Boolean(
        session.busy === true
        || session.status === "busy"
        || session.status === "waiting-permission"
        || session.status === "waiting-question",
    );
}

/**
 * @param {SessionSnapshot} session
 * @returns {Array<string | number>}
 */
function sessionRank(session) {
    return [
        finiteTime(session.version) ?? -1,
        finiteTime(session.updated) ?? -1,
        session.busy === true ? 1 : 0,
        STATUS_RANK[session.status || ""] ?? 0,
        text(session.parentId),
        finiteTime(session.created) ?? -1,
        text(session.status),
    ];
}

/**
 * Comparación total y determinista para duplicados del mismo id en el mismo servidor.
 * @param {SessionSnapshot} a
 * @param {SessionSnapshot} b
 * @returns {number}
 */
function compareSessions(a, b) {
    const ra = sessionRank(a);
    const rb = sessionRank(b);
    for (let i = 0; i < Math.max(ra.length, rb.length); i++) {
        const va = ra[i] ?? "";
        const vb = rb[i] ?? "";
        if (typeof va === "number" && typeof vb === "number") {
            if (va !== vb) return va < vb ? -1 : 1;
        } else {
            const sa = String(va);
            const sb = String(vb);
            if (sa !== sb) return sa < sb ? -1 : 1;
        }
    }
    return 0;
}

/**
 * Filtra al ámbito exacto (servidor + directorio de la sidebar) y deduplica por id de sesión.
 * No usa `Sessions.Open`/`Routed`: también conserva sesiones inactivas en segundo plano.
 *
 * @param {Partial<ProjectScope> | null | undefined} scope
 * @param {unknown[] | null | undefined} sessions
 * @returns {{ valid: boolean, scopeKey: string, sessions: SessionSnapshot[] }}
 */
function selectProjectSessions(scope, sessions) {
    const norm = normalizeScope(scope);
    if (!norm.valid || !Array.isArray(sessions)) {
        return { valid: norm.valid, scopeKey: scopeKey(norm), sessions: [] };
    }
    /** @type {Map<string, SessionSnapshot>} */
    const byId = new Map();
    for (const raw of sessions) {
        if (!raw || typeof raw !== "object") continue;
        const session = /** @type {SessionSnapshot} */ (raw);
        if (session.serverId !== norm.serverId || session.directory !== norm.directory) continue;
        const id = text(session.id);
        if (!id) continue;
        const previous = byId.get(id);
        if (!previous || compareSessions(session, previous) > 0) byId.set(id, session);
    }
    const list = Array.from(byId.values()).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    return { valid: true, scopeKey: scopeKey(norm), sessions: list };
}

/**
 * @param {OutcomeRecord | undefined} previous
 * @param {OutcomeRecord} candidate
 * @returns {OutcomeRecord}
 */
function pickBetterOutcome(previous, candidate) {
    if (!previous) return candidate;
    if (candidate.at > previous.at) return candidate;
    if (candidate.at < previous.at) return previous;
    const prevRank = OUTCOME_TIE_RANK[previous.kind] ?? 0;
    const nextRank = OUTCOME_TIE_RANK[candidate.kind] ?? 0;
    return nextRank > prevRank ? candidate : previous;
}

/**
 * Normaliza un `ServerEvent` del contrato GUI. `event.at` es opcional (tests/catch-up);
 * en vivo se usa el reloj de recepción `now`.
 *
 * @param {RawServerEvent | null | undefined} event
 * @param {number} now
 * @returns {NormalizedEvent | null}
 */
function normalizeServerEvent(event, now) {
    if (!event || typeof event !== "object") return null;
    const type = text(event.type);
    if (!EVENT_TYPES.has(type)) return null;
    const serverId = text(event.serverId) || text(event.server);
    if (!serverId) return null;
    const data = event.data && typeof event.data === "object" ? event.data : {};
    let sessionId = "";
    if (type === "session.deleted") {
        sessionId = text(data.sessionID) || text(data.id);
    } else if (type === "form.created") {
        const form = data.form && typeof data.form === "object" ? /** @type {Record<string, any>} */ (data.form) : {};
        sessionId = text(form.sessionID) || text(data.sessionID);
    } else {
        sessionId = text(data.sessionID);
    }
    if (!sessionId) return null;
    const at = finiteTime(event.at) ?? finiteTime(now);
    if (at === undefined) return null;
    return { type, serverId, sessionId, at };
}

/**
 * Aplica un evento de servidor observable. Es conmutativo para eventos no terminales y
 * determinista para los terminales: gana el `at` más reciente y, a igual tiempo, el desempate
 * fijo de `OUTCOME_TIE_RANK`. No crea estados de actividad "optimistas".
 *
 * @param {ActivityState} activity
 * @param {RawServerEvent | null | undefined} rawEvent
 * @param {number} now
 * @returns {ActivityState}
 */
function applyActivityEvent(activity, rawEvent, now) {
    const event = normalizeServerEvent(rawEvent, now);
    if (!event) return activity;
    const runtime = new Map(activity.runtime);
    const key = activityKey(event.serverId, event.sessionId);
    if (event.type === "session.deleted") {
        runtime.delete(key);
        return { runtime };
    }
    /** @type {SessionRuntime} */
    const previous = runtime.get(key) || {};
    /** @type {SessionRuntime} */
    const next = { ...previous };
    next.lastEventAt = Math.max(previous.lastEventAt ?? -Infinity, event.at);

    if (event.type === "session.execution.started") {
        next.startedEventAt = Math.max(previous.startedEventAt ?? -Infinity, event.at);
    } else if (event.type === "session.execution.succeeded"
        || event.type === "session.execution.failed"
        || event.type === "session.execution.interrupted") {
        /** @type {OutcomeKind} */
        const kind = event.type === "session.execution.succeeded"
            ? "succeeded"
            : event.type === "session.execution.failed"
                ? "failed"
                : "interrupted";
        next.outcome = pickBetterOutcome(previous.outcome, { kind, at: event.at });
        if (next.inferredStartAt !== undefined && next.outcome && next.outcome.at >= next.inferredStartAt) {
            delete next.inferredStartAt;
        }
    }
    runtime.set(key, next);
    return { runtime };
}

/**
 * @param {ActivityState} activity
 * @param {ReadonlyArray<RawServerEvent> | null | undefined} events
 * @param {number} now
 * @returns {ActivityState}
 */
function applyActivityEvents(activity, events, now) {
    if (!Array.isArray(events)) return activity;
    return events.reduce((state, event) => applyActivityEvent(state, event, now), activity);
}

/**
 * @param {unknown} updated
 * @param {number} now
 * @returns {number | undefined}
 */
function validUpdatedAt(updated, now) {
    return typeof updated === "number" && Number.isFinite(updated) && updated <= now && now - updated < THRESHOLDS.dormantAfterMs
        ? updated
        : undefined;
}

/**
 * Fija una única vez el inicio estimado de una ejecución ya en curso cuando no se vio su evento
 * `started` (fallback conservador del TUI: última actualización si es reciente; si no, `now`).
 * También limpia el inicio estimado cuando la sesión deja de estar en marcha.
 *
 * @param {ActivityState} activity
 * @param {ReadonlyArray<SessionSnapshot>} sessions
 * @param {number} now
 * @returns {ActivityState}
 */
function observeSessions(activity, sessions, now) {
    if (!Array.isArray(sessions) || sessions.length === 0) return activity;
    const runtime = new Map(activity.runtime);
    const seen = new Set();
    let changed = false;

    for (const session of sessions) {
        const serverId = text(session && session.serverId);
        const id = text(session && session.id);
        if (!serverId || !id) continue;
        const key = activityKey(serverId, id);
        if (seen.has(key)) continue;
        seen.add(key);

        /** @type {SessionRuntime} */
        const previous = runtime.get(key) || {};
        /** @type {SessionRuntime} */
        const next = { ...previous };
        const running = isSessionRunning(session);
        const hasCurrentStartEvent = typeof next.startedEventAt === "number"
            && Number.isFinite(next.startedEventAt)
            && (!next.outcome || next.startedEventAt >= next.outcome.at);
        let touched = false;

        if (running) {
            if (hasCurrentStartEvent) {
                if (next.inferredStartAt !== undefined) {
                    delete next.inferredStartAt;
                    touched = true;
                }
            } else if (next.inferredStartAt === undefined
                || (next.outcome && next.inferredStartAt <= next.outcome.at)) {
                const updated = validUpdatedAt(session.updated, now);
                next.inferredStartAt = updated !== undefined && (!next.outcome || updated >= next.outcome.at)
                    ? updated
                    : now;
                if (next.outcome && next.outcome.at < next.inferredStartAt) {
                    delete next.outcome;
                }
                touched = true;
            }
        } else if (next.inferredStartAt !== undefined) {
            if (next.outcome && next.outcome.at < next.inferredStartAt) {
                delete next.outcome;
            }
            delete next.inferredStartAt;
            touched = true;
        }

        if (touched) {
            runtime.set(key, next);
            changed = true;
        }
    }
    return changed ? { runtime } : activity;
}

/**
 * @param {SessionSnapshot} session
 * @param {SessionRuntime | undefined} entry
 * @param {number} now
 * @returns {number}
 */
function effectiveStartedAt(session, entry, now) {
    const startedEventAt = entry && finiteTime(entry.startedEventAt);
    if (startedEventAt !== undefined && (!entry || !entry.outcome || startedEventAt >= entry.outcome.at)) {
        return startedEventAt;
    }
    const inferred = entry && finiteTime(entry.inferredStartAt);
    if (inferred !== undefined && (!entry || !entry.outcome || inferred > entry.outcome.at)) return inferred;
    const updated = validUpdatedAt(session.updated, now);
    if (updated !== undefined && (!entry || !entry.outcome || updated >= entry.outcome.at)) return updated;
    return now;
}

/**
 * @param {SessionSnapshot} session
 * @param {SessionRuntime | undefined} entry
 * @returns {number | undefined}
 */
function sessionActivityAt(session, entry) {
    /** @type {number | undefined} */
    let latest;
    for (const value of [
        session && session.created,
        session && session.updated,
        entry && entry.lastEventAt,
    ]) {
        if (typeof value === "number" && Number.isFinite(value)) {
            latest = latest === undefined ? value : Math.max(latest, value);
        }
    }
    return latest;
}

/**
 * @param {SessionSnapshot} session
 * @param {SessionRuntime | undefined} entry
 * @param {number} now
 * @returns {OutcomeRecord[]}
 */
function outcomeCandidates(session, entry, now) {
    const running = isSessionRunning(session);
    const startedEventAt = entry && finiteTime(entry.startedEventAt);
    const inferredStartAt = entry && finiteTime(entry.inferredStartAt);
    const currentRunStartAt = Math.max(startedEventAt ?? -Infinity, inferredStartAt ?? -Infinity);
    const runtimeOutcome = entry && entry.outcome
        && normalizeOutcome(entry.outcome.kind)
        && finiteTime(entry.outcome.at) !== undefined
        ? entry.outcome
        : undefined;
    const runtimeStale = Boolean(runtimeOutcome && Number.isFinite(currentRunStartAt) && runtimeOutcome.at < currentRunStartAt);

    if (runtimeOutcome && !runtimeStale) {
        return runtimeOutcome.at <= now + 1_000 ? [runtimeOutcome] : [];
    }
    if (runtimeStale) return [];

    // El registro Session de Desktop no expone `outcome` ni `time.idle`. El único fallback
    // durable real es `status === "error"` (fallo del último asistente/outcome fallido),
    // con `updated` como marca temporal; no se inventan éxitos ni interrupciones durables.
    if (!running && session && session.status === "error") {
        const updated = finiteTime(session.updated);
        if (updated !== undefined && updated <= now + 1_000) {
            return [{ kind: "failed", at: updated }];
        }
    }
    return [];
}

/**
 * Deriva el estado agregado de un proyecto aplicando la prioridad pedida:
 * atención > subagente/trabajo prolongado > trabajo normal > logro/pausa recientes > reposo/sueño.
 * Devuelve también `nextChangeAt` (ms) para programar un único aviso temporal, sin polling.
 *
 * @param {DeriveInput} input
 * @returns {ProjectDerivation}
 */
function deriveProjectState(input) {
    const now = finiteTime(input && input.now);
    if (now === undefined) throw new TypeError("now must be a non-negative finite number");
    const activity = input && input.activity ? input.activity : createActivityState();
    const selected = selectProjectSessions(input && input.scope, input && input.sessions);
    /** @type {"passant" | "sejant"} */
    const idleState = input && input.idleState === "sejant" ? "sejant" : "passant";
    const thresholds = { ...THRESHOLDS, ...(input && input.thresholds ? input.thresholds : {}) };

    /** @type {ProjectCounts} */
    const baseCounts = {
        sessions: selected.sessions.length,
        running: 0,
        subagentsRunning: 0,
        waitingPermission: 0,
        waitingQuestion: 0,
        recentFailed: 0,
        recentSucceeded: 0,
        recentInterrupted: 0,
    };

    if (!selected.valid) {
        return {
            scopeKey: selected.scopeKey,
            hasProject: false,
            state: "passant",
            spec: FAMILIAR_STATES.passant,
            reason: "sin proyecto activo",
            summary: "Sin sesión activa",
            counts: baseCounts,
            nextChangeAt: null,
            lastActivityAt: null,
        };
    }
    if (selected.sessions.length === 0) {
        /** @type {"passant" | "sejant"} */
        const emptyState = idleState === "sejant" ? "sejant" : "passant";
        return {
            scopeKey: selected.scopeKey,
            hasProject: true,
            state: emptyState,
            spec: FAMILIAR_STATES[emptyState],
            reason: "sin sesiones en el proyecto",
            summary: "Sin sesión activa",
            counts: baseCounts,
            nextChangeAt: null,
            lastActivityAt: null,
        };
    }

    let anyPendingPermission = false;
    let anyPendingForm = false;
    let anyRunning = false;
    let anySubagentRunning = false;
    let anyProlonged = false;
    let anyFailedFlash = false;
    /** @type {{ kind: OutcomeKind, at: number } | null} */
    let bestFlash = null;
    /** @type {number | undefined} */
    let latestActivityAt;
    let nextChangeAt = Infinity;
    let maxRunningForMs = 0;

    /** @param {number} at */
    const considerChange = (at) => {
        if (typeof at === "number" && Number.isFinite(at) && at > now && at < nextChangeAt) {
            nextChangeAt = at;
        }
    };

    for (const session of selected.sessions) {
        const entry = activity.runtime.get(sessionKey(session));
        const running = isSessionRunning(session);
        const pendingPermission = session.status === "waiting-permission";
        const pendingForm = session.status === "waiting-question";
        const subagent = text(session.parentId).length > 0;

        let startedAt;
        let runningForMs = 0;
        if (running) {
            anyRunning = true;
            if (subagent) anySubagentRunning = true;
            if (pendingPermission) anyPendingPermission = true;
            if (pendingForm) anyPendingForm = true;
            startedAt = effectiveStartedAt(session, entry, now);
            runningForMs = Math.max(0, now - startedAt);
            maxRunningForMs = Math.max(maxRunningForMs, runningForMs);
            if (runningForMs >= thresholds.flightAfterMs) anyProlonged = true;
            considerChange(startedAt + thresholds.flightAfterMs);
        } else {
            if (pendingPermission) anyPendingPermission = true;
            if (pendingForm) anyPendingForm = true;
        }

        const candidates = outcomeCandidates(session, entry, now);
        for (const outcome of candidates) {
            const threshold = outcome.kind === "succeeded"
                ? thresholds.logroFlashMs
                : outcome.kind === "failed"
                    ? thresholds.alertaFlashMs
                    : thresholds.pausaFlashMs;
            considerChange(outcome.at + threshold);
            const age = Math.max(0, now - outcome.at);
            if (age >= threshold) continue;
            if (outcome.kind === "failed") {
                anyFailedFlash = true;
                baseCounts.recentFailed += 1;
            } else if (outcome.kind === "succeeded") {
                baseCounts.recentSucceeded += 1;
                if (!bestFlash
                    || outcome.at > bestFlash.at
                    || (outcome.at === bestFlash.at && OUTCOME_TIE_RANK.succeeded > OUTCOME_TIE_RANK[bestFlash.kind])) {
                    bestFlash = { kind: "succeeded", at: outcome.at };
                }
            } else if (outcome.kind === "interrupted") {
                baseCounts.recentInterrupted += 1;
                if (!bestFlash
                    || outcome.at > bestFlash.at
                    || (outcome.at === bestFlash.at && OUTCOME_TIE_RANK.interrupted > OUTCOME_TIE_RANK[bestFlash.kind])) {
                    bestFlash = { kind: "interrupted", at: outcome.at };
                }
            }
        }

        const activityAt = sessionActivityAt(session, entry);
        if (activityAt !== undefined) {
            latestActivityAt = latestActivityAt === undefined ? activityAt : Math.max(latestActivityAt, activityAt);
            considerChange(activityAt + thresholds.dormantAfterMs);
        }
    }

    baseCounts.running = selected.sessions.filter(isSessionRunning).length;
    baseCounts.subagentsRunning = selected.sessions.filter((s) => isSessionRunning(s) && text(s.parentId)).length;
    baseCounts.waitingPermission = selected.sessions.filter((s) => s.status === "waiting-permission").length;
    baseCounts.waitingQuestion = selected.sessions.filter((s) => s.status === "waiting-question").length;

    /**
     * @param {FamiliarStateKey} state
     * @param {string} reason
     * @returns {ProjectDerivation}
     */
    const pick = (state, reason) => ({
        scopeKey: selected.scopeKey,
        hasProject: true,
        state,
        spec: FAMILIAR_STATES[state],
        reason,
        summary: formatSummary(baseCounts),
        counts: baseCounts,
        nextChangeAt: Number.isFinite(nextChangeAt) ? nextChangeAt : null,
        lastActivityAt: latestActivityAt ?? null,
    });

    // 1. Atención: permiso, pregunta o fallo reciente.
    if (anyPendingPermission && anyPendingForm) return pick("alerta", "permiso y pregunta pendientes");
    if (anyPendingPermission) return pick("alerta", "permiso pendiente");
    if (anyPendingForm) return pick("alerta", "pregunta pendiente");
    if (anyFailedFlash) return pick("alerta", "ejecución fallida");

    // 2. Trabajo con subagente o ejecución prolongada.
    if (anySubagentRunning || anyProlonged) {
        if (anySubagentRunning) return pick("volant", "subagente en marcha");
        return pick("volant", `ejecución en curso desde hace ${Math.round(maxRunningForMs / 1000)} s`);
    }

    // 3. Trabajo normal.
    if (anyRunning) return pick("rampant", "ejecución en curso");

    // 4. Logro o pausa recientes; el más reciente gana y, a igual tiempo, logro antes que pausa.
    if (bestFlash) {
        return bestFlash.kind === "succeeded"
            ? pick("logro", "ejecución completada")
            : pick("pausa", "ejecución interrumpida");
    }

    // 5. Reposo / sueño.
    const idleFor = latestActivityAt !== undefined ? Math.max(0, now - latestActivityAt) : undefined;
    if (idleFor !== undefined && idleFor >= thresholds.dormantAfterMs) {
        return pick("dormant", "sin actividad");
    }
    return pick(idleState, "en espera");
}

/**
 * @param {ProjectCounts} counts
 * @returns {string}
 */
function formatSummary(counts) {
    if (counts.sessions === 0) return "Sin sesión activa";
    const parts = [`${counts.sessions} ${counts.sessions === 1 ? "sesión" : "sesiones"}`];
    if (counts.running > 0) parts.push(`${counts.running} en marcha`);
    if (counts.subagentsRunning > 0) {
        parts.push(`${counts.subagentsRunning} ${counts.subagentsRunning === 1 ? "subagente" : "subagentes"}`);
    }
    return parts.join(" · ");
}

module.exports = {
    THRESHOLDS,
    FAMILIAR_STATES,
    createActivityState,
    normalizeOutcome,
    normalizeServerEvent,
    applyActivityEvent,
    applyActivityEvents,
    observeSessions,
    selectProjectSessions,
    deriveProjectState,
    scopeKey,
    activityKey,
    isSessionRunning,
};
