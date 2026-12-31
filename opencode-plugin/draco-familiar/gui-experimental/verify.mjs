// verify.mjs — verificación local sin abrir la app ni instalar el plugin.
// Carga runtime.js en un sandbox de Node con el contrato GUI simulado (no es el runtime real de
// Rune/Psychoscript) y comprueba registro, fuentes de datos, ámbito, estados, reducción de
// movimiento, recursos y el único aviso temporal. El tipado contra el contrato real se verifica
// aparte con `tsc -p tsconfig.json`.

import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import projectState from "./project-state.js";
import presentationPolicy from "./presentation-policy.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const entrySource = fs.readFileSync(path.join(here, "init.js"), "utf8");
const source = fs.readFileSync(path.join(here, "runtime.js"), "utf8");
const manifest = fs.readFileSync(path.join(here, "plugin.toml"), "utf8");
const T0 = 1_700_000_000_000;
const A = { serverId: "local", directory: "/proyectos/alfa" };
const B = { serverId: "local", directory: "/proyectos/beta" };
const C = { serverId: "remoto:otro", directory: "/proyectos/alfa" };

// SHA-256 de renders/hito-3/baku/copper-v4-fine.png.
const EXPECTED_POSTER_SHA256 = "6add155440d7b39bc6fd8993a523a9a19d9014b211d115dc017f375eb65bf475";

function sha256(file) {
    return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

// --- Manifiesto: comprobaciones mínimas; el esquema completo se valida con plugin.schema.json.
assert.match(manifest, /^id = "draco-familiar-gui"$/m);
assert.match(manifest, /^contract = "1\.23"$/m);
assert.match(manifest, /^entry = "init\.js"$/m);
assert.equal(entrySource, 'module.exports = require("./runtime.js");\n', "init.js debe ser el puente generado por Blood");

// --- Póster local: mismo PNG que el render temporal aprobado para la prueba.
const posterPath = path.join(here, "assets", "poster.png");
assert.ok(fs.existsSync(posterPath), "falta assets/poster.png");
assert.equal(sha256(posterPath), EXPECTED_POSTER_SHA256);
assert.equal(fs.readFileSync(posterPath).subarray(1, 4).toString("ascii"), "PNG");

// --- Sin timers JS de sondeo; solo el aviso único `task.delay` y `task.defer` para el próximo umbral.
assert.doesNotMatch(source, /\b(setTimeout|setInterval|clearTimeout|clearInterval|requestAnimationFrame|setImmediate)\b/);
assert.doesNotMatch(source, /\btask\.(wait|spawn)\b/);
assert.doesNotMatch(source, /Sessions\.(Open|Routed|Get)\b/);
assert.match(source, /at:\s*"sidebar\.footer"/);

function node(kind, props, children) {
    return { kind, props: props || {}, children: children || [] };
}

const uiStub = {
    box: (props, children) => node("box", props, children),
    row: (props, children) => node("row", props, children),
    col: (props, children) => node("col", props, children),
    spacer: () => node("spacer"),
    text: (content, props) => ({ kind: "text", content, props: props || {}, children: [] }),
    image: (props, fallback) => ({ kind: "image", props: props || {}, children: [], fallback }),
    video: (props) => node("video", props),
};

function makeSignal() {
    let version = 0;
    const listeners = new Set();
    return {
        Version: () => version,
        Fire() {
            version += 1;
            for (const listener of [...listeners]) listener();
        },
        Connect(listener) {
            listeners.add(listener);
            return {
                Connected: true,
                Disconnect() {
                    listeners.delete(listener);
                },
            };
        },
        fireValue(value) {
            for (const listener of [...listeners]) listener(value);
        },
    };
}

function session(id, overrides = {}) {
    return {
        id,
        serverId: A.serverId,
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

/**
 * Sandbox mínimo de `init.js` con contrato y servicios simulados.
 * No ejecuta ninguna app ni escribe archivos.
 */
function createHarness({ currentServer = "local", now = T0, sourceText = source } = {}) {
    const state = {
        now,
        sessions: [],
        listCalls: [],
        subscriptions: [],
        timers: [],
        deferred: [],
        loads: [],
        imageStates: new Map(),
        videoFailed: false,
        connections: [],
        options: {},
    };
    let setup = null;
    const pluginStub = {
        defineWindow(fn) {
            setup = fn;
            return { __testHalf: "window" };
        },
    };
    const taskStub = {
        defer(callback) {
            state.deferred.push(callback);
        },
        delay(seconds, callback) {
            const timer = { delaySeconds: seconds, callback, cancelled: false, fired: false };
            state.timers.push(timer);
            return {
                cancel() {
                    timer.cancelled = true;
                },
            };
        },
    };
    const sandbox = {
        module: { exports: {} },
        exports: {},
        console,
        task: taskStub,
        require(id) {
            if (id === "@opencode/plugin") return pluginStub;
            if (id === "@opencode/ui") return uiStub;
            if (id === "./project-state.js") return projectState;
            if (id === "./presentation-policy.js") return presentationPolicy;
            throw new Error(`require inesperado: ${id}`);
        },
    };
    vm.runInNewContext(sourceText, sandbox, { filename: "init.js" });
    assert.equal(typeof setup, "function", "defineWindow no registró setup");

    const disposing = makeSignal();
    const changed = [];
    const images = {
        Load(src, opts) {
            state.loads.push({ src, opts });
            const id = `image:${src}`;
            if (!state.imageStates.has(id)) state.imageStates.set(id, { status: "loaded", width: 960, height: 540 });
            return id;
        },
        State(id) {
            return state.imageStates.get(id) || { status: "failed", error: "missing" };
        },
        VideoFailed() {
            return state.videoFailed;
        },
    };
    const sessions = {
        List(options) {
            state.listCalls.push({
                server: options && options.server,
                directory: options && options.directory,
            });
            return state.sessions;
        },
        // A propósito no existen Open/Routed/Get: si el adaptador los usara, el test fallaría.
    };
    const server = {
        OnEvent(prefix, options) {
            const signal = {
                Connect(handler) {
                    const entry = {
                        prefix,
                        options: { server: options && options.server, allServers: options && options.allServers },
                        handler,
                        connected: true,
                    };
                    state.subscriptions.push(entry);
                    return {
                        Connected: true,
                        Disconnect() {
                            entry.connected = false;
                        },
                    };
                },
            };
            return signal;
        },
    };
    const servers = { Current: () => currentServer };
    const system = { Now: () => state.now };
    const ctx = {
        options: state.options,
        GetService(name) {
            if (name === "Images") return images;
            if (name === "Sessions") return sessions;
            if (name === "Server") return server;
            if (name === "Servers") return servers;
            if (name === "System") return system;
            throw new Error(`servicio inesperado: ${name}`);
        },
        CreateSignal() {
            const signal = makeSignal();
            changed.push(signal);
            return signal;
        },
        Disposing: {
            Connect(handler) {
                return disposing.Connect(handler);
            },
        },
        AddSlot(spec) {
            state.connections.push(spec);
            return { Withdraw() {} };
        },
    };
    setup(ctx);
    assert.equal(state.connections.length, 1);

    function flushDeferred() {
        let guard = 0;
        while (state.deferred.length > 0) {
            const queue = state.deferred.splice(0);
            for (const callback of queue) callback();
            if (++guard > 10) throw new Error("task.defer no converge");
        }
    }

    function activeTimers() {
        return state.timers.filter((timer) => !timer.cancelled && !timer.fired);
    }

    function render({ props = { server: "local", directory: A.directory }, reducedMotion = false } = {}) {
        state.loads.length = 0;
        const memos = [];
        const view = {
            reducedMotion,
            Memo(key, version, build) {
                memos.push({ key, version });
                return build();
            },
        };
        const tree = state.connections[0].render(view, props);
        flushDeferred();
        const texts = [];
        const nodes = [];
        walk(tree, (n) => {
            nodes.push(n);
            if (n.kind === "text") texts.push(String(n.content));
        });
        return { tree, texts, nodes, memos, loads: state.loads.slice(), activeTimers: activeTimers() };
    }

    function emit(event) {
        for (const sub of state.subscriptions) {
            if (sub.connected && event.type.startsWith(sub.prefix)) sub.handler(event);
        }
    }

    function fireNextTimer() {
        const timer = activeTimers()[0];
        assert.ok(timer, "no hay timer activo que disparar");
        timer.fired = true;
        timer.callback();
        flushDeferred();
        return timer;
    }

    return {
        state,
        render,
        emit,
        fireNextTimer,
        activeTimers,
        dispose() {
            disposing.fireValue("quit");
        },
        setNow(value) {
            state.now = value;
        },
        setSessions(list) {
            state.sessions = list;
        },
    };
}

function walk(tree, visit) {
    if (!tree || typeof tree !== "object") return;
    visit(tree);
    for (const child of tree.children || []) walk(child, visit);
    if (tree.fallback) walk(tree.fallback, visit);
}

function textOf(node) {
    if (!node) return "";
    if (node.kind === "text") return String(node.content);
    for (const child of node.children || []) {
        if (child.kind === "text") return String(child.content);
    }
    return "";
}

function cardOf(result) {
    const card = result.nodes.find((n) => n.props && n.props.key === "draco-familiar-footer");
    assert.ok(card, "falta la tarjeta draco-familiar-footer");
    return card;
}

function statusParts(result) {
    const card = cardOf(result);
    const row = card.children[1];
    const dot = row.children[0];
    const caption = row.children[1];
    const reason = card.children[2];
    const summary = card.children[3];
    return { dot, caption, reason, summary };
}

function event(type, sessionID, serverId = "local", data = {}) {
    if (type === "form.created") {
        return { type, serverId, data: { form: { sessionID, ...data } } };
    }
    return { type, serverId, data: { sessionID, ...data } };
}

// ---------------------------------------------------------------------------
// 1. Registro, suscripciones y fuentes reales; estado sin proyecto
// ---------------------------------------------------------------------------
const h = createHarness();
const slot = h.state.connections[0];
assert.equal(slot.id, "familiar-footer");
assert.equal(slot.at, "sidebar.footer");
assert.equal(slot.order, 0);
assert.deepEqual(
    h.state.subscriptions.map((s) => s.prefix).sort(),
    ["form.", "permission.", "session.deleted", "session.execution."].sort(),
);
assert.equal(h.state.subscriptions.every((s) => s.connected), true);
assert.equal(h.state.subscriptions.every((s) => s.options.server === "*" && s.options.allServers === undefined), true);

let out = h.render({ props: { server: "", directory: "" } });
assert.equal(h.state.listCalls.length, 0, "sin proyecto no debe listar todas las sesiones");
let parts = statusParts(out);
assert.equal(textOf(parts.caption), "De guardia");
assert.equal(textOf(parts.reason), "sin proyecto activo");
assert.equal(textOf(parts.summary), "Sin sesión activa");
assert.equal(parts.dot.props.loop, undefined);
assert.ok(out.nodes.some((n) => n.kind === "video" && n.props.src === "assets/guardia.mp4"));
assert.equal(out.activeTimers.length, 0);

// ---------------------------------------------------------------------------
// 2. Ámbito por proyecto y servidor, sin duplicados, con fondo trabajando
// ---------------------------------------------------------------------------
const projectSessions = [
    session("a-bg", { busy: true, status: "busy", version: 2, updated: T0 }),
    session("a-bg", { busy: false, status: "idle", version: 1, updated: T0 - 1000 }),
    session("a-child", { parentId: "a-bg", busy: true, status: "busy", version: 1, updated: T0 }),
    session("a-idle", { version: 1, updated: T0 - 120_000 }),
    session("b-run", { directory: B.directory, busy: true, status: "busy", updated: T0 }),
    session("a-bg", { serverId: C.serverId, directory: C.directory, busy: true, status: "busy", updated: T0 }),
];
h.setSessions(projectSessions);
out = h.render({ props: { server: A.serverId, directory: A.directory } });
assert.deepEqual(h.state.listCalls.at(-1), { server: A.serverId, directory: A.directory });
parts = statusParts(out);
assert.equal(textOf(parts.caption), "En vuelo");
assert.equal(textOf(parts.reason), "subagente en marcha");
assert.equal(textOf(parts.summary), "3 sesiones · 2 en marcha · 1 subagente");
assert.equal(parts.dot.props.fill, "status-info");
assert.equal(parts.dot.props.loop, "blink:2.4:0.55");
assert.ok(!out.texts.includes("Sin sesión activa"));

// Proyecto B y servidor C quedan aislados con sus propias listas.
h.setSessions([session("b-run", { directory: B.directory, busy: true, status: "busy", updated: T0 })]);
out = h.render({ props: { server: B.serverId, directory: B.directory } });
assert.deepEqual(h.state.listCalls.at(-1), { server: B.serverId, directory: B.directory });
assert.equal(textOf(statusParts(out).caption), "Cazando");
assert.equal(textOf(statusParts(out).summary), "1 sesión · 1 en marcha");

h.setSessions([session("a-bg", { serverId: C.serverId, directory: C.directory, busy: true, status: "busy", updated: T0 })]);
out = h.render({ props: { server: C.serverId, directory: C.directory } });
assert.equal(textOf(statusParts(out).caption), "Cazando");

// Eventos del mismo id en otro servidor no contaminan el ámbito local.
h.setSessions(projectSessions);
h.emit(event("session.execution.succeeded", "a-bg", "local"));
out = h.render({ props: { server: C.serverId, directory: C.directory } });
assert.equal(textOf(statusParts(out).caption), "Cazando", "un éxito local no cambia el estado de C");
h.emit(event("session.execution.failed", "a-bg", C.serverId));
out = h.render({ props: { server: A.serverId, directory: A.directory } });
assert.equal(textOf(statusParts(out).caption), "En vuelo", "un fallo de C no cambia el estado de A");
out = h.render({ props: { server: C.serverId, directory: C.directory } });
assert.equal(textOf(statusParts(out).caption), "¡Alerta!");
assert.equal(textOf(statusParts(out).reason), "ejecución fallida");

// ---------------------------------------------------------------------------
// 3. Cambios visibles desde eventos reales y aviso único al siguiente umbral
// ---------------------------------------------------------------------------
const h2 = createHarness({ now: T0 });
h2.setSessions([session("fondo", { busy: false, status: "idle", updated: T0 })]);
out = h2.render();
assert.equal(textOf(statusParts(out).caption), "De guardia");
assert.equal(out.activeTimers.length, 1, "solo el aviso de inactividad (10 min)");
assert.equal(out.activeTimers[0].delaySeconds, 600);

h2.setNow(T0 + 1000);
h2.setSessions([session("fondo", { busy: true, status: "busy", updated: T0 + 1000 })]);
h2.emit(event("session.execution.started", "fondo"));
out = h2.render();
assert.equal(textOf(statusParts(out).caption), "Cazando", "una sesión de fondo en marcha cambia el estado");
assert.equal(textOf(statusParts(out).summary), "1 sesión · 1 en marcha");
assert.equal(out.activeTimers.length, 1);
assert.equal(out.activeTimers[0].delaySeconds, 45, "próximo umbral: 45 s desde el inicio, no sondeo");

h2.setNow(T0 + 2000);
h2.setSessions([session("fondo", { busy: false, status: "idle", updated: T0 + 2000 })]);
h2.emit(event("session.execution.failed", "fondo"));
out = h2.render();
assert.equal(textOf(statusParts(out).caption), "¡Alerta!");
assert.equal(textOf(statusParts(out).reason), "ejecución fallida");
assert.equal(out.activeTimers.length, 1);
assert.equal(out.activeTimers[0].delaySeconds, 30, "caduca a los 30 s del fallo");

// Un render intermedio sin cambios no multiplica timers.
const timersBefore = h2.state.timers.length;
h2.setNow(T0 + 3000);
out = h2.render();
assert.equal(out.activeTimers.length, 1);
assert.equal(h2.state.timers.length, timersBefore, "no reprograma el mismo umbral");

// El fallo caduca, el timer dispara la señal y el render refleja el nuevo estado.
h2.setNow(T0 + 32_000);
h2.fireNextTimer();
out = h2.render();
assert.equal(textOf(statusParts(out).caption), "De guardia");
assert.equal(out.activeTimers.length, 1, "queda el aviso de inactividad");
assert.equal(out.activeTimers[0].delaySeconds, 570);

// ---------------------------------------------------------------------------
// 4. Movimiento reducido y modo póster
// ---------------------------------------------------------------------------
h.setSessions(projectSessions);
out = h.render({ reducedMotion: true, props: { server: A.serverId, directory: A.directory } });
parts = statusParts(out);
assert.equal(textOf(parts.caption), "En vuelo");
assert.equal(parts.dot.props.loop, undefined, "movimiento reducido: sin pulso");
assert.equal(out.loads.some((l) => l.src.includes("familiar-loop")), false);
assert.equal(out.nodes.some((n) => n.kind === "video"), false);

h.setSessions([session("wait", { status: "waiting-permission", updated: T0 })]);
out = h.render({ props: { server: A.serverId, directory: A.directory } });
assert.equal(textOf(statusParts(out).caption), "¡Alerta!");
assert.equal(statusParts(out).dot.props.loop, "blink:1.6:0.4");
assert.equal(statusParts(out).dot.props.fill, "status-danger");

// ---------------------------------------------------------------------------
// 5. Cierre: sesión eliminada y liberación al desechar el plugin
// ---------------------------------------------------------------------------
h.setSessions([session("fondo", { busy: false, status: "idle", updated: T0 })]);
h.emit(event("session.execution.succeeded", "fondo"));
out = h.render({ props: { server: A.serverId, directory: A.directory } });
assert.equal(textOf(statusParts(out).caption), "¡Logro!");
assert.equal(out.activeTimers.length, 1);
h.emit(event("session.deleted", "fondo"));
h.setSessions([]);
out = h.render({ props: { server: A.serverId, directory: A.directory } });
assert.equal(textOf(statusParts(out).summary), "Sin sesión activa");
assert.equal(textOf(statusParts(out).reason), "sin sesiones en el proyecto");
assert.equal(out.activeTimers.length, 0, "sin sesiones no debe quedar ningún timer");

h.setSessions([session("fondo", { busy: true, status: "busy", updated: T0 })]);
out = h.render({ props: { server: A.serverId, directory: A.directory } });
assert.equal(out.activeTimers.length, 1);
h.dispose();
assert.equal(h.activeTimers().length, 0, "Disposing cancela el aviso pendiente");
assert.equal(h.state.subscriptions.every((s) => !s.connected), true, "Disposing desconecta las señales");

// ---------------------------------------------------------------------------
// 6. Política generada desde Blood: rutas, opciones y fallbacks.
// ---------------------------------------------------------------------------
assert.equal(presentationPolicy.POSTER_PATH, "assets/poster.png");
assert.equal(presentationPolicy.VIDEO_PATH, "assets/guardia.mp4");
assert.deepEqual(
    { ...presentationPolicy.selectPresentation({}) },
    {
        kind: "video",
        src: "assets/guardia.mp4",
        poster: "assets/poster.png",
        playing: true,
        muted: true,
        loop: true,
        controls: false,
    },
);
assert.deepEqual(
    { ...presentationPolicy.selectPresentation({ reducedMotion: true }) },
    { kind: "poster", src: "assets/poster.png" },
);
assert.deepEqual(
    { ...presentationPolicy.selectPresentation({ videoFailed: true }) },
    { kind: "poster", src: "assets/poster.png" },
);

const videoHarness = createHarness();
videoHarness.setSessions([session("s")]);
out = videoHarness.render();
let mediaNode = cardOf(out).children[0].children[0];
assert.equal(mediaNode.kind, "video");
assert.equal(mediaNode.props.src, "assets/guardia.mp4");
assert.equal(mediaNode.props.poster, "assets/poster.png");
assert.equal(mediaNode.props.loop, true);
assert.equal(mediaNode.props.muted, true);
assert.equal(mediaNode.props.playing, true);
assert.equal(mediaNode.props.controls, false);
videoHarness.state.videoFailed = true;
out = videoHarness.render();
mediaNode = cardOf(out).children[0].children[0];
assert.equal(mediaNode.kind, "image", "al fallar el vídeo vuelve al póster local");
assert.equal(mediaNode.props.image, "image:assets/poster.png");
out = videoHarness.render({ reducedMotion: true });
mediaNode = cardOf(out).children[0].children[0];
assert.equal(mediaNode.kind, "image");
assert.equal(mediaNode.props.image, "image:assets/poster.png");
assert.equal(out.nodes.some((n) => n.kind === "video"), false, "reducido no monta vídeo");

console.log("verify.mjs: OK (sidebar.footer, proyectos/servidores, fondo, eventos, reducido, cierre, un solo timer)");
