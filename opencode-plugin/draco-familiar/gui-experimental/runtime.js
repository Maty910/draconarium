// runtime.js — implementación JS de la ventana GUI generada/arrancada por init.js.
// Contrato GUI 1.23 (Psychoscript/CommonJS). Reacción POR PROYECTO (servidor + directorio de la
// sidebar): agrega todas las sesiones y subagentes del ámbito, sin duplicar. No es el plugin TUI.

const plugin = require("@opencode/plugin");
const ui = require("@opencode/ui");
const {
    applyActivityEvent,
    createActivityState,
    deriveProjectState,
    observeSessions,
    selectProjectSessions,
} = require("./project-state.js");
const presentationPolicy = require("./presentation-policy.js");

/** El host reduce la imagen sin bloquear el hilo de UI. */
const IMAGE_MAX_SIZE = 480;

const POSTER_ALT = "Dragón familiar emberclaw, póster de vista previa en la barra lateral";

/** Tokens semánticos del host para los acentos de la tabla de estados del TUI. */
const ACCENT_TOKEN = Object.freeze({
    muted: "text-faint",
    primary: "accent",
    info: "status-info",
    success: "status-success",
    warning: "status-warning",
    error: "status-danger",
});

const ACTIVE_STATES = new Set(["alerta", "rampant", "volant"]);

/**
 * @param {unknown} value
 * @returns {string}
 */
function asText(value) {
    return typeof value === "string" && value.length > 0 ? value : "";
}

module.exports = plugin.defineWindow((ctx) => {
    const Images = ctx.GetService("Images");
    const Sessions = ctx.GetService("Sessions");
    const Server = ctx.GetService("Server");
    const Servers = ctx.GetService("Servers");
    const System = ctx.GetService("System");

    const changed = ctx.CreateSignal();
    const idleState = ctx.options && ctx.options.idleState === "sejant" ? "sejant" : "passant";

    /** Runtime de eventos observados (por servidor+sesión), separado de la lógica pura. */
    let activity = createActivityState();
    let disposed = false;
    /** @type {TaskHandle | null} */
    let wakeHandle = null;
    /** @type {number | null} */
    let wakeTarget = null;
    let wakeToken = 0;
    /** @type {Connection[]} */
    const connections = [];

    function cancelWake() {
        if (wakeHandle) {
            try {
                wakeHandle.cancel();
            } catch (_error) {
                /* el host ya pudo cancelar la tarea */
            }
            wakeHandle = null;
        }
        wakeTarget = null;
    }

    /**
     * Programa un único aviso para el próximo umbral temporal (fin de flash, umbral de vuelo o
     * inactividad). No hay sondeo periódico: si no hay próximo umbral, no queda ninguna tarea.
     *
     * @param {number | null} nextAt
     * @param {number} now
     */
    function armWake(nextAt, now) {
        wakeToken += 1;
        const token = wakeToken;
        task.defer(() => {
            if (disposed || token !== wakeToken) return;
            if (nextAt === null || nextAt === undefined) {
                cancelWake();
                return;
            }
            if (wakeHandle && wakeTarget === nextAt) return;
            cancelWake();
            wakeTarget = nextAt;
            const delaySeconds = Math.max(0, (nextAt - System.Now()) / 1000);
            wakeHandle = task.delay(delaySeconds, () => {
                if (disposed) return;
                wakeHandle = null;
                wakeTarget = null;
                changed.Fire();
            });
        });
    }

    /**
     * @param {ServerEvent} event
     */
    function onServerEvent(event) {
        if (disposed) return;
        const next = applyActivityEvent(activity, event, System.Now());
        if (next !== activity) {
            activity = next;
            changed.Fire();
        }
    }

    // Un único oyente por familia de eventos reales, para todos los servidores conectados.
    // Los cambios de sesión (estado, permiso, pregunta, listado) llegan por `Sessions.List` leído
    // en el render; no se duplica esa fuente ni se sondea.
    for (const prefix of ["session.execution.", "permission.", "form.", "session.deleted"]) {
        try {
            connections.push(Server.OnEvent(prefix, { server: "*" }).Connect(onServerEvent));
        } catch (error) {
            console.error(`[draco-familiar-gui] no se pudo suscribir a ${prefix}`, error);
        }
    }

    ctx.Disposing.Connect(() => {
        disposed = true;
        wakeToken += 1;
        cancelWake();
        for (const connection of connections.splice(0)) {
            try {
                connection.Disconnect();
            } catch (_error) {
                /* ya desconectada por el host */
            }
        }
    });

    ctx.AddSlot({
        id: "familiar-footer",
        at: "sidebar.footer",
        order: 0,
        render: (view, props) => {
            const now = System.Now();
            const reduced = view.reducedMotion;

            // Ámbito exacto que muestra la sidebar: su servidor y su proyecto/directorio.
            const serverId = asText(props && props.server) || asText(Servers.Current());
            const directory = asText(props && props.directory);
            const scope = { serverId, directory };

            /** @type {Session[]} */
            let listed = [];
            if (serverId && directory) {
                // Todas las sesiones conocidas del servidor en ese directorio, también las que no
                // están abiertas/enrutadas y los subagentes. La lógica pura filtra y deduplica.
                listed = Sessions.List({ server: serverId, directory });
                if (!Array.isArray(listed)) listed = [];
            }
            const scoped = selectProjectSessions(scope, listed);
            activity = observeSessions(activity, scoped.sessions, now);
            const derived = deriveProjectState({ scope, sessions: listed, activity, now, idleState });

            // Un solo aviso al siguiente umbral; el host despierta este slot al vencer.
            armWake(derived.nextChangeAt, now);

            // Leer la señal dentro del render registra la dependencia de redibujo.
            const signalVersion = changed.Version();

            const poster = Images.Load(presentationPolicy.POSTER_PATH, { maxSize: IMAGE_MAX_SIZE });
            const posterStatus = Images.State(poster).status;
            const videoFailed = reduced ? false : Images.VideoFailed(presentationPolicy.VIDEO_PATH);
            const presentation = presentationPolicy.selectPresentation({ reducedMotion: reduced, videoFailed });

            const accent = ACCENT_TOKEN[derived.spec.accent] || "text-muted";
            const pulse = !reduced && ACTIVE_STATES.has(derived.state);
            const loop = pulse ? (derived.state === "alerta" ? "blink:1.6:0.4" : "blink:2.4:0.55") : undefined;

            const version = [
                signalVersion,
                reduced ? "reduce" : "motion",
                presentation.kind,
                presentation.src,
                derived.state,
                derived.reason,
                derived.summary,
                derived.scopeKey,
                derived.nextChangeAt === null ? "none" : derived.nextChangeAt,
                posterStatus,
                videoFailed ? "video-failed" : "video-ok",
            ].join("|");

            return view.Memo("draco-familiar-footer", version, () => {
                const missing = ui.col({
                    key: "poster-missing",
                    w: "full",
                    h: "full",
                    center: true,
                    gap: 4,
                    fill: "bg-weak",
                    pad: 10,
                }, [
                    ui.text("Imagen local no disponible", { size: 11, weight: "medium", color: "text-weak", wrap: true }),
                    ui.text(presentationPolicy.POSTER_PATH, { size: 10, color: "text-muted", mono: true, wrap: true }),
                ]);

                const posterNode = ui.image({
                    key: "familiar-poster",
                    image: poster,
                    w: "full",
                    h: "full",
                    fit: "cover",
                    radius: 6,
                    label: POSTER_ALT,
                }, missing);

                /** @type {UiNode} */
                let media = posterNode;
                if (presentation.kind === "video") {
                    // Poster explícito de fondo y `poster` nativo durante carga/error del vídeo.
                    // La política se genera desde Blood y VideoFailed se incluye en Memo.version.
                    media = ui.video({
                        key: "familiar-loop-video",
                        src: presentation.src,
                        poster: presentation.poster,
                        w: "full",
                        h: "full",
                        fit: "cover",
                        radius: 6,
                        playing: presentation.playing,
                        muted: presentation.muted,
                        loop: presentation.loop,
                        controls: presentation.controls,
                        label: POSTER_ALT,
                    });
                }

                return ui.col({
                    key: "draco-familiar-footer",
                    w: "full",
                    gap: 5,
                    pad: 8,
                    fill: "surface-1",
                    border: "border-weak",
                    borderWidth: 0.5,
                    radius: 8,
                    role: "group",
                    label: "Dragón familiar",
                }, [
                    ui.box({
                        key: "draco-familiar-media",
                        w: "full",
                        aspect: 16 / 9,
                        radius: 6,
                        clip: 6,
                        fill: "bg-weak",
                        border: "border-weak",
                        borderWidth: 0.5,
                    }, [media]),
                    ui.row({ key: "draco-familiar-status", w: "full", gap: 6, align: "center" }, [
                        ui.box({
                            key: "draco-familiar-status-dot",
                            w: 6,
                            h: 6,
                            radius: 3,
                            shrink: false,
                            fill: accent,
                            // Movimiento nativo del host solo en estados activos y sin reducción.
                            loop,
                        }),
                        ui.text(derived.spec.caption, {
                            size: 12,
                            weight: "medium",
                            color: accent,
                            truncate: true,
                            shrink: true,
                            minW: 0,
                        }),
                        ui.spacer(),
                        ui.text("emberclaw", { size: 11, color: "text-muted", noWrap: true }),
                    ]),
                    ui.text(derived.reason, {
                        size: 11,
                        lineHeight: 14,
                        color: "text-muted",
                        truncate: true,
                        help: derived.reason,
                    }),
                    ui.text(derived.summary, {
                        size: 10,
                        lineHeight: 13,
                        color: "text-faint",
                        truncate: true,
                        help: derived.summary,
                    }),
                ]);
            });
        },
    });
});
