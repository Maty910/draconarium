# Draco Familiar — GUI experimental aislada

Integración local para OpenCode Desktop, confinada a esta carpeta. No se instala,
activa ni cambia configuración global; no se abre la app como parte de las pruebas.
El plugin TUI y los estudios quedan fuera de alcance.

## Archivos y autoría

- `bridge.blood` es la fuente Blood de la política de presentación y ambos artefactos
  generados (`init.js` y `presentation-policy.js`). Generar desde la raíz:

  ```sh
  /home/ma7ito/.blood/toolchains/v0.0.26/blood run opencode-plugin/draco-familiar/gui-experimental/bridge.blood
  ```

- Comprobar sin escribir que ambos JS siguen sincronizados con Blood:

  ```sh
  /home/ma7ito/.blood/toolchains/v0.0.26/blood run opencode-plugin/draco-familiar/gui-experimental/bridge.blood -- --check
  ```

  La salida con `--check` es no-cero si falta o difiere cualquier artefacto.
- `init.js` es generado: solo reexporta `runtime.js`.
- `presentation-policy.js` es generado por Blood; decide vídeo/póster por `reducedMotion`
  y `Images.VideoFailed`, y declara rutas y propiedades de reproducción.
- `runtime.js` sigue siendo JS: consume la política generada y usa el contrato GUI 1.23
  para montar UI, eventos, recursos y señales de estado.
- `project-state.js` conserva la lógica pura de agregación y reglas; sus pruebas
  siguen en `project-state.test.mjs`.
- `verify.mjs` simula el host y verifica el contrato del adaptador y los fallbacks.
- `assets/poster.png` es la imagen aprobada de reemplazo.
- `assets/guardia.mp4` es el recurso que debe copiarse aquí cuando termine el render
  externo. No se presupone presente para verificar el contrato.

## Comportamiento

Se conservan el aislamiento por servidor/directorio, la selección y deduplicación de
sesiones, inclusión de trabajo en segundo plano y subagentes, prioridades/umbrales,
eventos reales y un único timer no periódico. La tarjeta presenta el estado agregado,
motivo, resumen y póster.

El modo normal consume `assets/guardia.mp4` como vídeo local de plugin, silencioso,
en loop, sin controles. `Images.VideoFailed(src)` se lee en cada render y forma parte
de la versión de `view.Memo`; al fallar, el runtime monta el póster como fallback. Con
`view.reducedMotion`, no carga ni monta el vídeo y queda el póster; el indicador de
estado tampoco anima.

### Límite de visibilidad

El contrato local no ofrece una señal de sidebar visible/activa al render de
`sidebar.footer`: `SidebarSlotProps` solo tiene `server` y `directory`; `View` solo
expone `reducedMotion` y otras preferencias, no visibilidad. En el host local, la
sidebar cerrada conserva `contents_region` montado (aunque el árbol se oculte), y los
handles inline de vídeo se indexan por plugin/fuente. Por eso no hay señal real para
pausar al cerrar ni garantía de que dejar de llamar al render libere el handle. El
plugin sí limpia al recibir `ctx.Disposing`, que es el ciclo de vida del plugin, no
el de visibilidad de la sidebar.

No inventé props ni añadí sondeo. Hasta que el contrato exponga visibilidad o el host
garantice pausa por culling/unmount, el requisito de no reproducir mientras la sidebar
está oculta no se puede certificar. En caso de requerir esa garantía ahora, hay que
mantener solo póster (desactivar autoplay) o ampliar el contrato del host; no elegí
silenciosamente una de esas alternativas.

Sigue en JS la agregación completa de sesiones, el registro de slot/eventos, el
renderizado y su manejo de lifecycle. La política Blood cubre exclusivamente la
selección declarativa de recurso y opciones; no migra la lógica restante.

## Póster

`assets/poster.png` es copia exacta de `renders/hito-3/baku/copper-v4-fine.png`
(960×540 RGBA), SHA-256:

```text
6add155440d7b39bc6fd8993a523a9a19d9014b211d115dc017f375eb65bf475
```

Se carga con `Images.Load("assets/poster.png", { maxSize: 480 })`, ruta relativa
confinada a la carpeta del plugin. Si no está disponible, se muestra el fallback
textual existente.

## Evidencia del contrato local 1.23

Contrastado en `/home/ma7ito/dev/opencode` (tipos y runtime locales):

- `plugins/opencode.d.ts`: `UiVideoProps` admite `src`, `playing`, `muted`, `loop`,
  `controls`, `poster`; `ImagesService.VideoFailed(src)` existe.
- `plugins/opencode.d.ts`: `SidebarSlotProps` solo declara `server` y `directory`;
  no hay un flag `visible` ni un servicio de visibilidad de sidebar.
- `apps/desktop/src/shell/view/sidebar.rs`: si `shows_sidebar()` es falso se omite
  `contents_region`; si solo está cerrada, el comentario del host dice que la región
  permanece montada para preservar estado.
- `crates/opencode-plugin-runtime/src/video/mod.rs`: `ui.video({src})` reutiliza el
  handle inline por `(plugin, src)`; `release` pausa, pero no existe API JS de release
  del handle por desmontaje de nodo.
- `apps/desktop/src/plugin_host/services/video.rs`: resuelve archivos relativos
  dentro del directorio del plugin y carga el `poster` mientras el vídeo carga o falla.
- `apps/desktop/src/plugin_host/services/images.rs`: `VideoFailed` registra una
  dependencia reactiva para redibujar al fallar.

El tipo permite y la implementación local resuelve `assets/guardia.mp4`; no se
verificó reproducción/códec en Desktop. No se buscó ni leyó ningún vídeo de render.

## Verificación

Desde la raíz del repo:

```sh
/home/ma7ito/.blood/toolchains/v0.0.26/blood check opencode-plugin/draco-familiar/gui-experimental/bridge.blood
/home/ma7ito/.blood/toolchains/v0.0.26/blood test opencode-plugin/draco-familiar/gui-experimental/bridge.blood
/home/ma7ito/.blood/toolchains/v0.0.26/blood lint opencode-plugin/draco-familiar/gui-experimental/bridge.blood
/home/ma7ito/.blood/toolchains/v0.0.26/blood run opencode-plugin/draco-familiar/gui-experimental/bridge.blood -- --check
node --check opencode-plugin/draco-familiar/gui-experimental/init.js
node --check opencode-plugin/draco-familiar/gui-experimental/runtime.js
node --test opencode-plugin/draco-familiar/gui-experimental/project-state.test.mjs
node opencode-plugin/draco-familiar/gui-experimental/verify.mjs
/home/ma7ito/dev/opencode/node_modules/.bin/tsc -p opencode-plugin/draco-familiar/gui-experimental/tsconfig.json
```

Los tests Blood cubren las rutas/opciones declaradas y los mocks ejecutan la política
generada, prueban vídeo, mute, loop, ausencia de controles, fallback al póster,
reduced motion, agregación e interfaz. La verificación `--check` detecta JS obsoleto.
Esto no sustituye una prueba visual/de reproducción real en Desktop, que no se ejecutó.
