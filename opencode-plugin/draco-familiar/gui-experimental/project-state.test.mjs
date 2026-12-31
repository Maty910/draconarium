import assert from "node:assert/strict";
import test from "node:test";
import ps from "./project-state.js";

const T0 = 1_700_000_000_000;
const A = { serverId: "local", directory: "/proyectos/alfa" };
const B = { serverId: "local", directory: "/proyectos/beta" };
const C = { serverId: "remoto:otro", directory: "/proyectos/alfa" };

function session(id, overrides = {}) {
    return {
        id,
        serverId: "local",
        directory: A.directory,
        title: id,
        busy: false,
        status: "idle",
        version: 1,
        created: T0 - 60_000,
        updated: T0,
        ...overrides,
    };
}

function ev(type, sessionID, at, serverId = "local") {
    const data = type === "form.created" ? { form: { sessionID } } : { sessionID };
    return { type, serverId, data, at };
}

function activityWith(events, now = T0) {
    return ps.applyActivityEvents(ps.createActivityState(), events, now);
}

function derive(scope, sessions, activity, now, extra = {}) {
    return ps.deriveProjectState({ scope, sessions, activity, now, ...extra });
}

function permutations(items) {
    if (items.length <= 1) return [items];
    const out = [];
    for (let i = 0; i < items.length; i++) {
        const rest = items.slice(0, i).concat(items.slice(i + 1));
        for (const tail of permutations(rest)) out.push([items[i], ...tail]);
    }
    return out;
}

test("reglas del TUI: mismos umbrales y misma tabla de estados", () => {
    assert.deepEqual(ps.THRESHOLDS, {
        flightAfterMs: 45_000,
        logroFlashMs: 8_000,
        alertaFlashMs: 30_000,
        pausaFlashMs: 10_000,
        dormantAfterMs: 600_000,
    });
    assert.equal(ps.FAMILIAR_STATES.alerta.caption, "¡Alerta!");
    assert.equal(ps.FAMILIAR_STATES.alerta.accent, "error");
    assert.equal(ps.FAMILIAR_STATES.volant.caption, "En vuelo");
    assert.equal(ps.FAMILIAR_STATES.rampant.caption, "Cazando");
    assert.equal(ps.FAMILIAR_STATES.logro.caption, "¡Logro!");
    assert.equal(ps.FAMILIAR_STATES.pausa.caption, "Pausa");
    assert.equal(ps.FAMILIAR_STATES.passant.caption, "De guardia");
    assert.equal(ps.FAMILIAR_STATES.dormant.caption, "Dormido");
});

test("aislamiento por proyecto y servidor, con deduplicación por id", () => {
    const list = [
        session("a1", { version: 1, updated: T0 - 1000 }),
        session("a1", { version: 2, updated: T0, busy: true, status: "busy" }),
        session("a2", { parentId: "a1", version: 1 }),
        session("b1", { directory: B.directory, busy: true, status: "busy" }),
        session("a1", { serverId: C.serverId, busy: true, status: "busy" }),
        { id: "", serverId: "local", directory: A.directory },
        null,
    ];
    const selected = ps.selectProjectSessions(A, list);
    assert.equal(selected.valid, true);
    assert.deepEqual(selected.sessions.map((s) => s.id), ["a1", "a2"]);
    assert.equal(selected.sessions[0].version, 2);
    assert.equal(selected.sessions[0].busy, true);

    assert.deepEqual(ps.selectProjectSessions(B, list).sessions.map((s) => s.id), ["b1"]);
    assert.deepEqual(ps.selectProjectSessions(C, list).sessions.map((s) => s.id), ["a1"]);

    const a = derive(A, list, ps.createActivityState(), T0);
    assert.equal(a.state, "rampant");
    assert.equal(a.counts.sessions, 2, "a1 (una vez) y su subagente a2");
    assert.equal(a.counts.running, 1);
    assert.equal(a.summary, "2 sesiones · 1 en marcha");

    const b = derive(B, list, ps.createActivityState(), T0);
    assert.equal(b.state, "rampant");
    assert.equal(b.counts.sessions, 1);
    assert.equal(b.counts.subagentsRunning, 0);

    // Un evento del proyecto/servidor ajeno no altera al nuestro.
    const foreign = activityWith([
        ev("session.execution.succeeded", "a1", T0, C.serverId),
        ev("session.execution.failed", "b1", T0, "local"),
    ]);
    const aAfterForeign = derive(A, list, foreign, T0 + 1000);
    assert.equal(aAfterForeign.state, "rampant");
    assert.equal(aAfterForeign.counts.recentFailed, 0);
    assert.equal(aAfterForeign.counts.recentSucceeded, 0);
});

test("sesión inactiva en segundo plano que trabaja cuenta sin depender de rutas abiertas", () => {
    const list = [
        session("visible", { updated: T0 - 120_000 }),
        session("fondo", { busy: true, status: "busy", updated: T0 - 5000 }),
    ];
    const out = derive(A, list, ps.createActivityState(), T0);
    assert.equal(out.state, "rampant");
    assert.equal(out.counts.sessions, 2);
    assert.equal(out.counts.running, 1);
    assert.match(out.summary, /2 sesiones · 1 en marcha/);
});

test("prioridad: atención (permiso, pregunta, fallo reciente) por encima de trabajo", () => {
    const withChild = [
        session("root", { busy: true, status: "busy", updated: T0 }),
        session("child", { parentId: "root", busy: true, status: "busy", updated: T0 }),
    ];
    const alertCases = [
        [[session("root", { status: "waiting-permission", updated: T0 })], ps.createActivityState()],
        [[session("root", { status: "waiting-question", updated: T0 })], ps.createActivityState()],
        [withChild, activityWith([
            ev("session.execution.started", "root", T0 - 60_000),
            ev("session.execution.started", "child", T0 - 60_000),
            ev("session.execution.failed", "root", T0 - 1000),
        ])],
    ];
    for (const [sessions, activity] of alertCases) {
        const out = derive(A, sessions, activity, T0);
        assert.equal(out.state, "alerta");
        assert.equal(out.spec.caption, "¡Alerta!");
    }

    const both = derive(A, [
        session("p", { status: "waiting-permission" }),
        session("q", { status: "waiting-question" }),
    ], ps.createActivityState(), T0);
    assert.equal(both.state, "alerta");
    assert.equal(both.reason, "permiso y pregunta pendientes");

    const withRunning = derive(A, [
        session("p", { status: "waiting-permission" }),
        session("r", { busy: true, status: "busy" }),
    ], ps.createActivityState(), T0);
    assert.equal(withRunning.state, "alerta");
    assert.equal(withRunning.reason, "permiso pendiente");

    const failedOnly = derive(A, [session("f", { status: "error", updated: T0 - 1000 })], ps.createActivityState(), T0);
    assert.equal(failedOnly.state, "alerta");
    assert.equal(failedOnly.reason, "ejecución fallida");
    const failedExpired = derive(A, [session("f", { status: "error", updated: T0 - 30_000 })], ps.createActivityState(), T0);
    assert.equal(failedExpired.state, "passant");
});

test("trabajo con subagente o prolongado gana a trabajo normal; trabajo normal gana a logro/pausa", () => {
    const child = derive(A, [
        session("root", { busy: true, status: "busy", updated: T0 }),
        session("child", { parentId: "root", busy: true, status: "busy", updated: T0 }),
    ], ps.createActivityState(), T0);
    assert.equal(child.state, "volant");
    assert.equal(child.reason, "subagente en marcha");
    assert.equal(child.counts.subagentsRunning, 1);

    const startedAt = T0 - 45_000;
    const activity = activityWith([ev("session.execution.started", "s", startedAt)]);
    const longRun = derive(A, [session("s", { busy: true, status: "busy", updated: T0 - 1000 })], activity, T0);
    assert.equal(longRun.state, "volant");
    assert.match(longRun.reason, /desde hace 45 s/);

    const justBefore = derive(A, [session("s", { busy: true, status: "busy", updated: T0 - 1000 })], activity, T0 - 1);
    assert.equal(justBefore.state, "rampant");

    const normal = derive(A, [session("s", { busy: true, status: "busy", updated: T0 })], ps.createActivityState(), T0);
    assert.equal(normal.state, "rampant");
    assert.equal(normal.reason, "ejecución en curso");

    const runningWinsFlash = derive(A, [
        session("s", { busy: true, status: "busy", updated: T0 }),
        session("ok", { updated: T0 }),
    ], activityWith([ev("session.execution.succeeded", "ok", T0)]), T0);
    assert.equal(runningWinsFlash.state, "rampant");
});

test("estado de vuelo sin evento started usa el fallback estable de updated", () => {
    const sessions = [session("s", { busy: true, status: "busy", updated: T0 - 10_000 })];
    const observed = ps.observeSessions(ps.createActivityState(), sessions, T0);
    const atStart = derive(A, sessions, observed, T0);
    assert.equal(atStart.state, "rampant");
    // 35 s después del updated = 45 s de ejecución; el inicio estimado no se reinicia.
    const atFlight = derive(A, sessions, observed, T0 + 35_000);
    assert.equal(atFlight.state, "volant");
    // Ya no queda umbral de vuelo; el siguiente aviso es el de inactividad (updated + 10 min).
    assert.equal(atFlight.nextChangeAt, T0 - 10_000 + 600_000);
});

test("logro, pausa y fallo caducan con sus umbrales; con varios, decide el más reciente", () => {
    const ok = derive(A, [session("s")], activityWith([ev("session.execution.succeeded", "s", T0)]), T0 + 7_999);
    assert.equal(ok.state, "logro");
    assert.equal(derive(A, [session("s")], activityWith([ev("session.execution.succeeded", "s", T0)]), T0 + 8_000).state, "passant");

    const pause = derive(A, [session("s")], activityWith([ev("session.execution.interrupted", "s", T0)]), T0 + 9_999);
    assert.equal(pause.state, "pausa");
    assert.equal(derive(A, [session("s")], activityWith([ev("session.execution.interrupted", "s", T0)]), T0 + 10_000).state, "passant");

    const failed = activityWith([ev("session.execution.failed", "s", T0)]);
    assert.equal(derive(A, [session("s")], failed, T0 + 29_999).state, "alerta");
    assert.equal(derive(A, [session("s")], failed, T0 + 30_000).state, "passant");

    // Dos sesiones: el flash más reciente gana.
    const newerPause = activityWith([
        ev("session.execution.succeeded", "ok", T0 + 1000),
        ev("session.execution.interrupted", "cut", T0 + 2000),
    ]);
    assert.equal(derive(A, [session("ok"), session("cut")], newerPause, T0 + 3000).state, "pausa");
    const newerOk = activityWith([
        ev("session.execution.succeeded", "ok", T0 + 2000),
        ev("session.execution.interrupted", "cut", T0 + 1000),
    ]);
    assert.equal(derive(A, [session("ok"), session("cut")], newerOk, T0 + 3000).state, "logro");
    // Mismo milisegundo: desempate fijo logro antes que pausa.
    const tie = activityWith([
        ev("session.execution.interrupted", "cut", T0 + 2000),
        ev("session.execution.succeeded", "ok", T0 + 2000),
    ]);
    assert.equal(derive(A, [session("ok"), session("cut")], tie, T0 + 3000).state, "logro");

    // El fallo reciente es atención y gana a un subagente en marcha.
    const overlap = activityWith([
        ev("session.execution.failed", "bad", T0 + 2000),
        ev("session.execution.started", "child", T0 + 1000),
    ]);
    const out = derive(A, [
        session("bad"),
        session("root", { busy: true, status: "busy", updated: T0 + 1000 }),
        session("child", { parentId: "root", busy: true, status: "busy", updated: T0 + 1000 }),
    ], overlap, T0 + 3000);
    assert.equal(out.state, "alerta");
    assert.equal(out.reason, "ejecución fallida");
});

test("cierre: permiso/pregunta resueltos, ejecución terminada y sesión eliminada", () => {
    // Permiso pendiente -> alerta; al resolverse el estado real de la sesión vuelve a reposo.
    let activity = activityWith([ev("permission.asked", "s", T0)]);
    const waiting = [session("s", { status: "waiting-permission", updated: T0 })];
    assert.equal(derive(A, waiting, activity, T0 + 1000).state, "alerta");
    activity = ps.applyActivityEvent(activity, ev("permission.replied", "s", T0 + 2000), T0 + 2000);
    const idle = [session("s", { status: "idle", updated: T0 + 2000 })];
    const closed = derive(A, idle, activity, T0 + 2500);
    assert.equal(closed.state, "passant");
    assert.equal(closed.counts.waitingPermission, 0);

    // Pregunta pendiente -> cancelada.
    let formActivity = activityWith([ev("form.created", "s", T0)]);
    const asking = [session("s", { status: "waiting-question", updated: T0 })];
    assert.equal(derive(A, asking, formActivity, T0 + 1000).state, "alerta");
    formActivity = ps.applyActivityEvent(formActivity, ev("form.cancelled", "s", T0 + 2000), T0 + 2000);
    const afterCancel = derive(A, [session("s", { status: "idle", updated: T0 + 2000 })], formActivity, T0 + 2500);
    assert.equal(afterCancel.state, "passant");

    // Ejecución en curso -> termina con éxito -> logro -> caduca.
    activity = activityWith([ev("session.execution.started", "s", T0)]);
    const running = [session("s", { busy: true, status: "busy", updated: T0 })];
    assert.equal(derive(A, running, activity, T0 + 1000).state, "rampant");
    activity = ps.applyActivityEvent(activity, ev("session.execution.succeeded", "s", T0 + 10_000), T0 + 10_000);
    const done = [session("s", { status: "idle", updated: T0 + 10_000 })];
    assert.equal(derive(A, done, activity, T0 + 11_000).state, "logro");
    assert.equal(derive(A, done, activity, T0 + 18_000).state, "passant");

    // session.deleted borra el runtime: no queda un logro fantasma.
    const deleted = ps.applyActivityEvent(activity, ev("session.deleted", "s", T0 + 11_500), T0 + 11_500);
    assert.equal(deleted.runtime.size, 0);
    assert.equal(derive(A, done, deleted, T0 + 12_000).state, "passant");
    // Aunque la lista aún no se haya actualizado, el runtime eliminado no produce flash.
    assert.equal(derive(A, [session("s", { updated: T0 + 10_000 })], deleted, T0 + 12_000).state, "passant");
});

test("inactividad: 10 minutos sin actividad llevan a dormido; sin marcas no se duerme", () => {
    const sessions = [session("s", { updated: T0 })];
    assert.equal(derive(A, sessions, ps.createActivityState(), T0 + 599_999).state, "passant");
    const asleep = derive(A, sessions, ps.createActivityState(), T0 + 600_000);
    assert.equal(asleep.state, "dormant");
    assert.equal(asleep.spec.caption, "Dormido");

    const unknown = [session("s", { created: undefined, updated: undefined })];
    const noMarks = derive(A, unknown, ps.createActivityState(), T0 + 10_000_000);
    assert.equal(noMarks.state, "passant");
    assert.equal(noMarks.nextChangeAt, null);

    const touched = activityWith([ev("permission.asked", "s", T0 + 100_000)]);
    assert.equal(derive(A, sessions, touched, T0 + 699_999).state, "passant");
    assert.equal(derive(A, sessions, touched, T0 + 700_000).state, "dormant");

    assert.equal(derive(A, [session("s")], ps.createActivityState(), T0 + 700_000, { idleState: "sejant" }).state, "dormant");
    const recent = derive(A, [session("s")], ps.createActivityState(), T0 + 1000, { idleState: "sejant" });
    assert.equal(recent.state, "sejant");
    assert.equal(recent.spec.caption, "Alerta");
});

test("sin proyecto activo o sin sesiones no simula actividad", () => {
    const noProject = derive({ serverId: "", directory: "" }, [session("a", { busy: true, status: "busy" })], ps.createActivityState(), T0);
    assert.equal(noProject.hasProject, false);
    assert.equal(noProject.state, "passant");
    assert.equal(noProject.reason, "sin proyecto activo");
    assert.equal(noProject.summary, "Sin sesión activa");
    assert.equal(noProject.counts.sessions, 0);
    assert.equal(noProject.nextChangeAt, null);

    const empty = derive(A, [session("b", { directory: B.directory, busy: true, status: "busy" })], ps.createActivityState(), T0);
    assert.equal(empty.hasProject, true);
    assert.equal(empty.state, "passant");
    assert.equal(empty.reason, "sin sesiones en el proyecto");
    assert.equal(empty.summary, "Sin sesión activa");
    assert.equal(empty.counts.sessions, 0);
});

test("nextChangeAt solo apunta al siguiente umbral temporal, sin sondeo periódico", () => {
    const activity = activityWith([
        ev("session.execution.succeeded", "ok", T0),
        ev("session.execution.interrupted", "cut", T0),
    ]);
    const sessions = [session("ok"), session("cut")];
    let out = derive(A, sessions, activity, T0 + 1000);
    assert.equal(out.state, "logro");
    assert.equal(out.nextChangeAt, T0 + 8000, "primero caduca el logro (8 s)");
    out = derive(A, sessions, activity, T0 + 8000);
    assert.equal(out.state, "pausa");
    assert.equal(out.nextChangeAt, T0 + 10_000, "después caduca la pausa (10 s)");
    out = derive(A, sessions, activity, T0 + 10_000);
    assert.equal(out.state, "passant");
    assert.equal(out.nextChangeAt, T0 + 600_000, "por último el límite de inactividad");

    assert.equal(derive(A, [session("s")], activityWith([ev("session.execution.failed", "s", T0)]), T0 + 1000).nextChangeAt, T0 + 30_000);

    const running = ps.observeSessions(ps.createActivityState(), [session("s", { busy: true, status: "busy", updated: T0 })], T0);
    assert.equal(derive(A, [session("s", { busy: true, status: "busy", updated: T0 })], running, T0 + 1000).nextChangeAt, T0 + 45_000);
    assert.equal(derive(A, sessions, activity, T0 + 600_000).nextChangeAt, null, "ya dormido no necesita más avisos");
});

test("orden independiente y eventos duplicados idempotentes", () => {
    const sessions = [
        session("s1", { updated: T0 + 1000 }),
        session("s2", { parentId: "s1", updated: T0 + 1000 }),
        session("s3", { updated: T0 + 1000 }),
    ];
    const events = [
        ev("session.execution.started", "s1", T0),
        ev("session.execution.started", "s2", T0 + 100),
        ev("session.execution.succeeded", "s3", T0 + 200),
        ev("session.execution.failed", "s1", T0 + 300),
        ev("permission.asked", "s2", T0 + 400),
        ev("session.execution.interrupted", "s3", T0 + 500),
    ];
    const now = T0 + 600;
    let baseline;
    for (const order of permutations(events)) {
        const activity = ps.applyActivityEvents(ps.createActivityState(), order, now);
        const out = derive(A, sessions, activity, now);
        const snapshot = JSON.stringify({
            state: out.state,
            reason: out.reason,
            summary: out.summary,
            counts: out.counts,
            nextChangeAt: out.nextChangeAt,
        });
        if (baseline === undefined) baseline = snapshot;
        else assert.equal(snapshot, baseline);
    }

    const unique = ps.applyActivityEvents(ps.createActivityState(), events, now);
    const doubled = ps.applyActivityEvents(ps.createActivityState(), [...events, ...events].reverse(), now);
    assert.deepEqual(
        Array.from(doubled.runtime.entries()).sort(),
        Array.from(unique.runtime.entries()).sort(),
    );
    assert.equal(derive(A, sessions, doubled, now).state, derive(A, sessions, unique, now).state);
});

test("mismo id de sesión en servidores distintos no se mezcla", () => {
    const sameId = "ses_compartido";
    const sessionsA = [session(sameId, { updated: T0 })];
    const sessionsC = [session(sameId, { serverId: C.serverId, directory: C.directory, updated: T0 })];
    const events = [
        ev("session.execution.succeeded", sameId, T0, "local"),
        ev("session.execution.failed", sameId, T0 + 100, C.serverId),
    ];
    let baselineA;
    let baselineC;
    for (const order of permutations(events)) {
        const activity = ps.applyActivityEvents(ps.createActivityState(), order, T0 + 200);
        const a = derive(A, sessionsA, activity, T0 + 200);
        const c = derive(C, sessionsC, activity, T0 + 200);
        if (baselineA === undefined) {
            baselineA = JSON.stringify({ state: a.state, counts: a.counts });
            baselineC = JSON.stringify({ state: c.state, counts: c.counts });
        } else {
            assert.equal(JSON.stringify({ state: a.state, counts: a.counts }), baselineA);
            assert.equal(JSON.stringify({ state: c.state, counts: c.counts }), baselineC);
        }
    }
    const both = ps.applyActivityEvents(ps.createActivityState(), events, T0 + 200);
    assert.equal(derive(A, sessionsA, both, T0 + 200).state, "logro");
    assert.equal(derive(C, sessionsC, both, T0 + 200).state, "alerta");
});

test("eventos inválidos o sin servidor no alteran la actividad", () => {
    const state = ps.createActivityState();
    assert.equal(ps.applyActivityEvent(state, { type: "session.execution.started", data: { sessionID: "s" }, at: T0 }, T0), state);
    assert.equal(ps.applyActivityEvent(state, { type: "desconocido", serverId: "local", data: { sessionID: "s" }, at: T0 }, T0), state);
    assert.equal(ps.applyActivityEvent(state, { type: "session.execution.started", serverId: "local", data: {}, at: T0 }, T0), state);
    assert.equal(ps.normalizeOutcome("cancelled"), undefined);
    assert.equal(ps.normalizeOutcome("succeeded"), "succeeded");
});
