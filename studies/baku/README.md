# Draconarium — Emberclaw en Baku + Cycles (estudio Blood)

Estudio aislado de la prueba de concepto Baku + Blender con **Blood 0.0.28**
como único lenguaje de autoría. Renderiza Emberclaw en arcilla gris claro mate
con iris jade, pupilas negras brillantes, cuernos/uñas marfil, fondo oscuro y
suelo con sombras, con cámara y luces de estudio equivalentes a
`bloodshot/src/examples/flagship/draconarium/main.blood` y encuadre hero de
`renders/hito-3/polish/f0.png`.

## Entorno aislado validado

Instalación persistente en `~/.local/share/draconarium/baku-dev-next`; sin sudo
ni configuración global. Instalación, comprobación y variables de ejecución:
[`RESTORE.md`](RESTORE.md).

| Componente | Versión | Ruta |
|---|---|---|
| Compilador Blood | `0.0.28 (#de7e0ab5)` | `~/.blood/toolchains/v0.0.28/blood` |
| CLI Baku (dev) | `0.0.0-dev-151 (35e8fd6 2026-12-31)` | `~/.local/share/draconarium/baku-dev-next/bin/ba` |
| Daemon Baku | `0.0.0-dev-151` | `.../baku-dev/current/bin/ba-daemon` |
| Worker Cycles | incluido | `.../baku-dev/current/lib/cycles/ba-cycles-worker` |
| SDK Blood de Baku | paquete `baku 0.1.0` (Blood 0.0.28) | `.../baku-dev/current/bindings/blood/` |

Context7 no tiene documentación indexada de Baku/Blood; se usó el checkout
oficial de Baku, su `bindings/blood/` y `ba guide`/`ba describe`. El canal
**stable 0.7.5** de Baku solo trae autoría Psychoscript/JS (sin `ba run` ni SDK
Blood): este estudio usa el canal **dev**, que sí compila/ejecuta Blood.

Baku dev-145 exigía Blood 0.0.26; dev-151 acepta 0.0.28 y fue verificado con las
escenas de Guardia (cuadro f145, 480×270, 4 spp, byte a byte idéntico). Las
rutas `/tmp/opencode/draco-baku/...` y Blood 0.0.26 que aparecen más abajo en
ejemplos de comandos son **históricas** (dev-145); para ejecutar hoy usa las
variables de `RESTORE.md`.

### Variables de ejecución

```sh
ROOT="$HOME/.local/share/draconarium/baku-dev-next"
BLOOD_DIR="$HOME/.blood/toolchains/v0.0.28"
export HOME="$ROOT/home"
export BAKU_PREFIX="$ROOT/baku-dev"
export BAKU_RUNTIME_DIR="$ROOT/runtime"
export BAKU_CACHE_DIR="$ROOT/cache"
export BLOOD_TOOLCHAIN=local
export BLOOD="$BLOOD_DIR/blood"
export PATH="$ROOT/bin:$BLOOD_DIR:$PATH"
export LD_LIBRARY_PATH="$BAKU_PREFIX/current/lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
```

Instalación (firmada/verificada por el instalador oficial; ver `RESTORE.md`):

```sh
BAKU_CHANNEL=dev BAKU_PREFIX="$ROOT/baku-dev" BAKU_INSTALL="$ROOT/bin" \
  sh ./baku-install.sh
```

## Vía mínima de alimentación OBJ a `ba run` (investigada y validada)

- **No hace falta preprocesar el OBJ real**: un plugin Blood de `ba run` no
  tiene IO de ficheros propio, pero `s.import_asset("...obj")` ejecuta el
  importador nativo de Baku en el motor (`ba_scene_import_asset`), con IO
  resuelta por el daemon (`--root` resuelve rutas relativas; también valen
  absolutas).
- El importador nativo lee OBJ **Y arriba** y lo convierte a Z arriba de Baku
  con `(x, y, z)_obj -> (x, -z, y)_baku`: `+Y` pasa a `+Z` (arriba) y `+Z`
  (hacia la cabeza) pasa a `-Y`.
- `o <nombre>` crea un objeto/parte independiente; `usemtl` crea slots de
  material conservados por cara; `mtllib` se lee si está junto al OBJ.
  `g <nombre>` por sí solo no parte el objeto en el importador nativo de
  `dev-145`: si un OBJ usa solo `g` sin `o`, normalízalo antes con la
  herramienta Blood `tools/obj_groups.blood` (convierte cada `g` en `o` y deja
  vértices/caras/mtl intactos). El OBJ real `emberclaw.obj` ya trae ambos
  (`o` y `g`), así que se importa directo.

Compilación de la herramienta Blood de normalización (opcional):

```sh
cd studies/baku/tools
blood build draconarium.studies.baku.tools.obj_groups.main \
  -o /tmp/opencode/draco-baku/bin/obj-groups
# uso: obj-groups entrada.obj salida_normalizada.obj
```

## Contrato de datos reales (f0, congelado)

- `/tmp/opencode/draco-parts/emberclaw.obj`: 32 grupos `o`/`g` + `usemtl`
  (piezas fijas: placas, cabeza/mandíbula/dientes/cuernos, iris/pupilas,
  párpados, dedos/membranas/webs/garfios de alas, patas, cola). Omite torso,
  cuello y brazos SDF.
- `/tmp/opencode/draco-parts/original.obj`: cuerpo original (torso, cuello,
  `wing_arm_sdf_r/l`) → línea base f0.
- `/tmp/opencode/draco-parts/body.obj`: cuerpo de sustitución unificado
  validado por el otro agente (objeto `body`, 44566 v/vn, 89128 triángulos).
- Coordenadas: metros, `+Y` arriba, `+Z` hacia la cabeza, mismo frame mundo f0
  que Bloodshot. **No se reescala ni se recentra** en el render real
  (`fit=false` por defecto); el modelo ya encaja en el volumen de estudio f0.
- Materiales por nombre de objeto/slot (sin distinguir mayúsculas por
  palabras clave): `pupil` → negro brillante; `iris`/`eye` (salvo `eyelid`) →
  jade; `horn`/`nail`/`claw`/`talon/tooth/teeth/tusk/spike/spine/hoof` →
  marfil; resto → arcilla. `torso_plates`/`neck_plates` permanecen arcilla.

## Cámara, luces y estudio (equivalencia Bloodshot Y-up → Baku Z-up)

Conversión aplicada a todas las posiciones/direcciones: `(x, y, z) -> (x, -z, y)`.

- Cámara (de `main.blood`): ojo `(4.10, 0.87, 2.08)` → `(4.10, -2.08, 0.87)`;
  aim `(0, 0.758, -0.325)` → `(0, 0.325, 0.758)`; punto de foco
  `(0.18, 0.66, 0.25)` → `(0.18, -0.25, 0.66)`. Lente 45 mm, sensor vertical
  24 mm (`CameraEx { sensor_fit: 2, sensor_y_mm: 24 }` = FOV vertical 29.86°,
  equivalente a `focal 0.045 / sensor 0.024`), f/6.3, foco axial calculado
  (~4.31 m).
- Luces de área (energía = máximo del flux Bloodshot; color = flux normalizado;
  tamaño = raíz cuadrada del área rectangular):
  - Key cálida: `(2.7, -2.4, 3.9) → (0.05, -0.05, 0.76)`, flux `(228,193,157)`, lado 1.35.
  - Fill fría: `(-1.2, -4.0, 1.7) → (0, 0, 0.72)`, flux `(103,132,167)`, lado 3.1.
  - Rim frío: `(2.3, 3.3, 2.3) → (0, 0.45, 0.86)`, flux `(340,415,570)`, lado 1.64.
  - Kicker cálido: `(-2.9, 2.6, 1.5) → (0, 0.4, 0.55)`, flux `(90,64,40)`, lado 1.41.
  - El wash de pared original se omitió: en Baku deja un parche rectangular
    visible con estas luces de área; el fondo oscuro se mantiene uniforme.
- Estudio: sweep continuo generado en Blood (`s.mesh`) con suelo `y=-8..3.5`,
  cove de 1.5 m y pared vertical `y=5`, `z` hasta 200, ancho `x ±500` para que
  la cámara oblicua nunca vea el borde; material pizarra oscuro mate
  (`baku.srgb(8/255,11/255,16/255)`, roughness 0.92). Mundo `s.sky(0.008,0.012,0.020)`.
- Render: Cycles CPU, 960×540, 32 spp, denoise, AgX, exposición 0.0, sin
  reescalado de imagen. `glare` suave umbral 1.45/intensidad 0.045.
- Materiales: arcilla `baku.srgb(0.67,0.66,0.64)` roughness 0.82; jade
  `baku.srgb(115/255,202/255,159/255)` con emissive 0.17 y coat 0.24; pupila
  `[0.006,0.005,0.005]` roughness 0.06 coat 1.0; marfil
  `baku.srgb(228/255,214/255,182/255)` roughness 0.42 coat 0.26.

## Comandos reproducibles

Render original f0 (línea base, salida ya entregada en
`renders/hito-3/baku/original.png`):

```sh
cd /home/ma7ito/dev/blood-projects/draconarium
ba run studies/baku/emberclaw.blood --root . \
  --arg hero=/tmp/opencode/draco-parts/emberclaw.obj \
  --arg body=/tmp/opencode/draco-parts/original.obj \
  --arg out=renders/hito-3/baku/original.png
```

Render unificado con `body.obj` (salida ya entregada en
`renders/hito-3/baku/unified.png`):

```sh
ba run studies/baku/emberclaw.blood --root . \
  --arg hero=/tmp/opencode/draco-parts/emberclaw.obj \
  --arg body=/tmp/opencode/draco-parts/body.obj \
  --arg out=renders/hito-3/baku/unified.png
```

Prueba rápida con malla pequeña (fixture de cajas semánticas, sin datos reales):

```sh
ba run studies/baku/emberclaw.blood --root . \
  --arg hero=/tmp/opencode/draco-baku/poc-obj/emberclaw_sample.obj \
  --arg body=/tmp/opencode/draco-baku/poc-obj/body_sample.obj \
  --arg out=/tmp/opencode/draco-baku/renders/sample-hero.png \
  --arg width=480 --arg height=270 --arg spp=16 --arg fit=true --arg height_m=1.35
```

Argumentos opcionales: `hero`, `body` (vacío `""` lo omite; por defecto
`original.obj`), `out`, `width`, `height`, `spp`, `device` (`CPU`|`GPU`),
`save` (ruta `.blend`), `fit` (`true` para reescalar/centrar arbitrarios),
`height_m` (altura objetivo si `fit=true`, por defecto 1.70 m).

## Respiración opcional por morph (Blood 0.0.28)

`studies/baku/breath.blood` añade una vía opcional de respiración por shape keys
(`Inspired`) sobre la base unificada (`emberclaw.obj` + `body.obj`) usando como
targets `inspired.obj` y `emberclaw-inspired.obj`. No modifica
`emberclaw.blood` ni los renders `original.png`/`unified.png`.

- Verificación previa a las shape keys (en Blood, con `Obj.read_mesh()` dentro
  del motor nativo): cada pareja base/target debe conservar el mismo número de
  puntos, caras, esquinas y triángulos, y exactamente los mismos
  `face_offsets`, `corner_points` y `triangles`; además el desplazamiento
  máximo por vértice debe ser finito y menor que `max_delta` (0,5 m por
  defecto). Si algo no cuadra, falla antes de crear ninguna shape key.
- Resultado real verificado (`pairs=33 missing=0 verts=361567
  max_delta=0.02292836`): 32 grupos de `emberclaw.obj` + `body` emparejados
  1:1 con `emberclaw-inspired.obj` + `inspired.obj`; caras e índices idénticos
  (los `vn` pueden variar y no se usan para el morph). El importador nativo de
  Baku conserva el orden de vértices y antepone `.001` a los objetos target
  duplicados, por lo que la verificación se hace contra `<nombre>.001` en la
  misma escena nativa. La vía `baku.Scene.new()` (escena legacy) NO sirve:
  renombra a `Asset.N.Mesh.M`, por eso no se usó.
- Claves del loop (24 fps, 96 frames = 4,0 s): pesos `0` en frame 1, `1` en
  frame 49 y `0` en frame 96, interpolación Bezier por objeto.
- Render entregado: **`renders/hito-3/baku/respiracion.mp4`** — 480×270,
  24 fps, 96 frames, 4,0 s, H.264/yuv420p con pista AAC silenciosa, Cycles CPU
  8 spp + denoise, misma cámara/luces/suelo. Revisado extrayendo frames de
  inicio/medio/fin: arranque en reposo, inspiración visible a mitad (panza,
  placas, cuello y mandíbula acompañan) y vuelta al reposo; el loop cierra en
  peso 0.

```sh
cd /home/ma7ito/dev/blood-projects/draconarium
# Solo verificar topología y crear shape keys (sin render)
ba run studies/baku/breath.blood --root . --arg dry=true
# Loop completo
ba run studies/baku/breath.blood --root .
# Salida explícita al proyecto
ba run studies/baku/breath.blood --root . \
  --arg out=renders/hito-3/baku/respiracion.mp4
```

Argumentos: `base_fixed`, `base_body`, `inspired_fixed`, `inspired_body`,
`out`, `width`, `height`, `spp`, `device`, `frames`, `fps`, `dry`, `save`,
`max_delta`. Si `emberclaw-inspired.obj` faltara, el script hace morph solo de
`body` (`pairs=1 missing=32`) y lo reporta; `inspired_fixed=` vacío desactiva
ese target. Limitación conocida: es morph de posiciones de malla completa (sin
rig esquelético ni deformación independiente de placas/mandíbula más allá de
las posiciones inspiradas); a 480×270/8 spp la diferencia es sutil pero
medible y el encode H.264 introduce diferencias de compresión entre frames
extremos aunque el peso sea 0 en ambos.

## Estudio de guardia 12 s (`guard.blood`) — poses de prueba clay

`studies/baku/guard.blood` es la siguiente versión (sin tocar `breath.blood`
ni sus entregables). Reutiliza la base unificada `emberclaw.obj` + `body.obj`,
la respiración `Inspired`, los pivotes reales del film convertidos a Baku Z-up
(`HEAD_PIVOT`, `NECK_PIVOT`, `JAW_PIVOT`, `eye_center`, `lid_axis`) y añade:

- **Transform de cabeza rígido** (matriz `head_pose * head_f0^-1`, el scale no
  uniforme 1.55/0.986575 se cancela) aplicado a `head`, `jaw`, `teeth_head`,
  `teeth_jaw`, `horns`, `eye_iris_r/l`, `pupil_r/l`, `eyelids`; con
  `euler XYZ` y traslación exacta sobre el pivote f0.
- **Shape keys exactas conjugadas** por `head_f0 * about * head_f0^-1`
  (incluye el scale no uniforme del film): `JawOpen` (mandíbula + dientes),
  `Blink` (párpados, cierre 1.72 rad), `GazeA`/`GazeB` (iris jade + pupila
  negra por ojo, convergencia `-side*0.027` del film conservada).
- **Timeline 12 s / 30 fps** (modo `mode=animate`, 360 frames): 3 respiraciones
  asimétricas periódicas (`breath_phase = 3*p + modulación suave`, rango
  observado 0.147–0.882), con inclinación respiratoria de cabeza retrasada
  220 ms y contrapeso lateral sutil. Focos desiguales en 0.90, 4.55 y 9.25 s;
  la tercera mirada es más breve. Ojos anticipan yaw 5 frames; pitch y roll
  entran después (roll después del yaw). El peso es una curva periódica propia,
  cola +320 ms y punta +400 ms; la mandíbula se mantiene cerrada. Las claves
  de ojos/cabeza/parpadeo se muestrean cada frame y las curvas de cuerpo/cola
  cada 4 frames.
- **Morphs de peso/cola** del otro agente ya integrados:
  `guard-left/right.obj` + `guard-left/right-parts.obj` + `guard-flick-parts.obj`.
  Verificación de topología con `read_mesh` antes de crear keys:
  `breath_fixed=12 breath_body=1 guardL_body=1 guardL_parts=16 guardR_body=1
  guardR_parts=12 guard_flick=2` (solo se crean keys en grupos con delta real;
  la cabeza de los parts se ignora por `skip_head`). El peso lateral ±0.045 m
  del cuerpo se acompaña en la cabeza con el mismo desplazamiento raíz para no
  despegar el cuello; la cola compensa ±0.16 m y `GuardFlick` retrasa la punta
  ~180 ms.
- **Modo clay** (`clay=true`, por defecto) con arcilla gris claro, iris jade,
  pupila negra y marfil; **modo copper** (`clay=false`) engancha la paleta
  independiente `studies/baku/copper.blood` (`copper.apply`) y llama a
  `draconarium.studies.baku.copper.add_eye_lights(s)` para los catchlights
  oculares light-linked a `pupil_r`/`pupil_l` (sin cambiar luz corporal).
- **Costura de loop (seam)**: `verify_loop_seam` compara los 11 canales en
  `t=0` y `t=12 s`, y contrasta derivadas unilaterales; no fuerza una pose de
  reposo. La compuerta `mode=timing` mide tres picos de respiración y el
  porcentaje de samples con al menos cuatro sistemas móviles distintos.
- **Dientes en boca cerrada**: shape key `TeethTuck` (peso 1) en `teeth_head` y
  `teeth_jaw`, desplazados 5 mm hacia el interior bucal (dirección local -Z del
  film rotada por `head_aff0`); `verify_teeth_tuck` lee la malla evaluada y
  asserta el desplazamiento medio (`teeth_tuck_applied=0.0049999924`) en
  `dry=true`. Evita que asomen bajo las narinas en clay y copper; las claves
  animadas se neutralizan a 0 tras crearlas (Baku las crea con `curval=1`).
- Contrato de archivos para el otro agente: `studies/baku/GUARD_FORMAT.md`.

Comando de las poses entregadas:

```sh
cd /home/ma7ito/dev/blood-projects/draconarium
ba run studies/baku/guard.blood --root . --arg mode=poses \
  --arg width=480 --arg height=270 --arg spp=16 --arg clay=true \
  --arg out_dir=renders/hito-3/baku/guard
# Contacto 2x2 nativo Baku (tiles 480x270, sin escalado)
ba render.contact_sheet --json '{"images":["renders/hito-3/baku/guard/gaze_left.png","renders/hito-3/baku/guard/gaze_right.png","renders/hito-3/baku/guard/tilt.png","renders/hito-3/baku/guard/blink_closed.png"],"path":"renders/hito-3/baku/guard/contact.png","cols":2,"tile_width":480,"tile_height":270,"labels":["gaze_left","gaze_right","tilt","blink_closed"],"label_position":"above","gutter":6}'
# Verificación ejecutable del timeline 12 s sin render:
ba run studies/baku/guard.blood --root . --arg mode=animate --arg dry=true
```

### Cierre visual copper y vídeo de guardia

- `renders/hito-3/baku/guard/contact-copper.png` — contacto 2×2 copper
  (480×270 por tile) con las 4 poses en `guard/copper/{gaze_left,gaze_right,tilt,blink_closed}.png`,
  verificado con `read`: antebrazo liso (OBJ alisado 44 564 v), catchlights
  vivos en ambos ojos en las miradas/tilt, `blink_closed` con párpados cerrados
  bloqueando por completo el catchlight (sin fugas) y sin dientes asomando.
- `renders/hito-3/baku/guardia.mp4` — bucle completo de guardia **12.000 s /
  288 frames / 24 fps**, 640×360, Cycles CPU + denoise, **12 spp**
  (~2.24 s/frame medidos < 2.5 s, no hizo falta bajar a 10), H.264
  yuv420p + AAC silenciosa, 196 554 bytes. Render real: 650.7 s de render +
  79.7 s de keying = 730.5 s (12 m 10.7 s). Log de seam:
  `guard loop seam OK: channels=11 neutral_err=0.0 max_end_derivative=0.0
  t_last=11.958333s cycle=12.0s frames=288 fps=24`.

```sh
cd /home/ma7ito/dev/blood-projects/draconarium
ba run studies/baku/guard.blood --root . --arg mode=poses --arg clay=false \
  --arg width=480 --arg height=270 --arg spp=16 \
  --arg out_dir=renders/hito-3/baku/guard/copper
ba run studies/baku/guard.blood --root . --arg mode=animate --arg clay=false \
  --arg width=640 --arg height=360 --arg spp=12 --arg device=CPU \
  --arg out=renders/hito-3/baku/guardia.mp4
```

Fotogramas reales extraídos del MP4 para revisión con `read` (f0 en `t=0`,
parpadeo cerrado `i=22`, mirada 1 `i=48`, mirada 2/cambio de peso `i=187`,
último frame `i=287`): loop continuo (inicio y fin en la misma pose neutra,
apoyos de garras fijos), parpadeo completo sin fuga de catchlight ni dientes,
y sin sesiones/procesos Baku residuales.

### Familia v4 final — guardia 12 s / 30 fps

La familia final se carga exclusivamente desde `/tmp/opencode/draco-v4-final`
mediante `family=v4` y `v4_root`. En este modo son obligatorios los nueve OBJ:
base fija/cuerpo, ambos Inspired, peso izquierdo/derecho de cuerpo y piezas, y
flick de cola. Se comprueban grupos y topología antes de crear claves; Inspired
se keyea dinámicamente en todos los objetos base que tengan esa clave, incluidos
grupos alares. El dry también verifica la evaluación combinada del cuerpo con
`Inspired`, `GuardLeft` y `GuardRight` en los frames 49, 157 y 289.

Dry de validación (sin render):

```sh
cd /home/ma7ito/dev/blood-projects/draconarium
export HOME=/tmp/opencode/draco-baku/home
export BAKU_RUNTIME_DIR=/tmp/opencode/draco-baku/runtime-dev
export BAKU_CACHE_DIR=/tmp/opencode/draco-baku/cache
export BLOOD=/tmp/opencode/draco-baku/blood/bin/blood
export PATH=/tmp/opencode/draco-baku/bin-dev:/tmp/opencode/draco-baku/blood/bin:$PATH
ba run studies/baku/guard.blood --root . --arg mode=animate \
  --arg family=v4 --arg v4_root=/tmp/opencode/draco-v4-final \
  --arg clay=false --arg dry=true --arg frames=360 --arg fps=30 \
  --arg width=640 --arg height=360 --arg spp=12 --arg device=CPU
```

Render final copper con catchlights (sin audio musical; salida distinta del
histórico `guardia.mp4`):

```sh
ba run studies/baku/guard.blood --root . --arg mode=animate \
  --arg family=v4 --arg v4_root=/tmp/opencode/draco-v4-final \
  --arg clay=false --arg width=640 --arg height=360 --arg spp=12 \
  --arg device=CPU --arg frames=360 --arg fps=30 \
  --arg out=renders/hito-3/baku/guardia-v4.mp4
# Copia de distribución sin audio: stream-copy de vídeo y faststart.
ffmpeg -i renders/hito-3/baku/guardia-v4.mp4 -map 0:v:0 -c:v copy -an \
  -movflags +faststart renders/hito-3/baku/guardia-v4-silent.mp4
# Confirmar duración y número real de cuadros.
ffprobe -v error -select_streams v:0 -count_frames \
  -show_entries stream=codec_name,width,height,avg_frame_rate,nb_read_frames,duration \
  -of default=noprint_wrappers=1 renders/hito-3/baku/guardia-v4-silent.mp4
```

Revisión posterior al render: fotogramas reales 0, 22 (parpadeo), 48, 148,
278 y 359 en `renders/hito-3/baku/review-v4/`; hoja 3×2 en
`renders/hito-3/baku/guardia-v4.png`.

Resultado verificado: `guardia-v4.mp4` es H.264, 640×360, 30/1 fps,
360 cuadros, 12.000 s; el render informó `worker_render_ms=839904.6`.
Se extrajeron y revisaron los seis cuadros indicados; f0/f359 cierran sin salto
visible, los apoyos permanecen en suelo y se aprecian parpadeo, miradas,
respiración y arrastre de cola. `guardia-v4-silent.mp4` se creó por stream-copy
con `-map 0:v:0 -c:v copy -an -movflags +faststart`; ffprobe confirma los
mismos 360 cuadros/12.000 s y cero streams de audio. `moov` precede `mdat`.
La copia silent y sus dos destinos autorizados (Web y GUI experimental) tienen
SHA-256 idéntico: `4f82faf32c5b78ae3dff01a251c53a244b4dc8fdafff4d581ba71c493bd20929`.

## Resultados entregados

- `renders/hito-3/baku/original.png` — `emberclaw.obj` + `original.obj`,
  960×540, 843 044 triángulos / 37 mallas de criatura, 32 spp CPU. Verificado
  con `read`: cabeza a la izquierda, cola a la derecha, pupilas negras, iris
  jade, cuernos/garras marfil, alas, patas y cola completas.
- `renders/hito-3/baku/unified.png` — `emberclaw.obj` + `body.obj` final
  validado, misma cámara/luces/encuadre, 960×540, 715 324 triángulos / 34
  mallas de criatura (el cuerpo unificado sustituye torso/cuello/brazos).
- `renders/hito-3/baku/shoulders.png` — comparativa de hombros **sin
  escalado**: recortes 1:1 de 480×310 px de `original.png` y `unified.png`
  (región x=220..699, y=145..454) lado a lado con etiquetas; se ve la diferencia
  de continuidad del hombro/brazo y la panza segmentada vs unificada.
- `renders/hito-3/baku/respiracion.mp4` — loop de respiración 4 s / 24 fps /
  96 frames, 480×270, Cycles CPU 8 spp, morph de 33 objetos (`emberclaw.obj` +
  `body.obj` contra `emberclaw-inspired.obj` + `inspired.obj`).
- `renders/hito-3/baku/guard/contact.png` — contacto 2×2 clay de 4 poses
  reales (`gaze_left`, `gaze_right`, `tilt`, `blink_closed`), con los PNG
  individuales 480×270 en la misma carpeta; verificado con `read`: miradas
  izquierda/derecha con peso lateral, inclinación de cabeza, párpados cerrados
  en `blink_closed`, iris jade, pupilas negras y sin piezas despegadas.
- `renders/hito-3/baku/guard/contact-copper.png` + `guard/copper/*.png` —
  mismas 4 poses en copper v3 con catchlights oculares; verificado con `read`.
- `renders/hito-3/baku/guardia.mp4` — vídeo final de guardia 12 s / 24 fps /
  288 frames, 640×360, 12 spp CPU, H.264 yuv420p; revisado con 5 fotogramas
  reales extraídos del MP4 (inicio, parpadeo, mirada 1, mirada 2, último).

## Anidamiento de paquetes y compilador raíz

- `studies/baku/package.blood` (`draconarium.studies.baku`, `toolchain: "0.0.28"`)
  y `studies/baku/tools/package.blood` (`draconarium.studies.baku.tools`) son
  paquetes anidados independientes; todos los paquetes del repositorio
  pinnean Blood 0.0.28. `studies/baku/tools` pasa `blood check` con 0.0.28;
  los módulos de escena (`baku.*`) solo se validan con `ba run`, porque el SDK
  `baku` lo aporta Baku y no `blood check` a secas.
- El script principal se compila con el plugin Blood de `ba run` (el SDK `baku`
  lo aporta Baku); no se añadió ningún asset grande ni dependencia externa al
  repositorio. Los OBJ reales permanecen intactos en `/tmp/opencode/draco-parts`.

Hashes sha256 de los entregables:

- `original.png`: `e64463426d23b4e5d2f612657288d5b1a7d22dcfe129eba3a9b346d3161d43b3` (sin cambios)
- `unified.png`: `e52e3b41fd9071e728284d549da59400329fc754a7022013555f3d45b174607f` (sin cambios)
- `shoulders.png`: `bebc1e4a4e6585b4fe4c94aade766a430520b4a50b22d1d106f15e713d489a48` (sin cambios)
- `respiracion.mp4`: `6bee56fb9bb27c38317d8ed1deb35c78738ddc1adb59d1945065431bac275437`
- `guard/contact-copper.png`: `b4417050d0d70cae760b828bc910fe2eeab05da2fdd62e806145b9aea9b5f9b1`
- `guardia.mp4`: `427928c515ccc25f7a2985bb79f0a3bd1bdb6243575d02fe883c29785665d6f2`

## Guardia V5 — preview copper silenciosa

`guard_v5.blood` arma una sola escena con `body.obj` + `emberclaw.obj`,
valida e instala una vez las cinco familias independientes de morphs, comprueba
la malla evaluada (cuerpo/ojos), crea una vez las shape keys faciales de mirada
y blink con los pivotes V4 ajustados al H ocular, verifica el giro de cabeza y el seguimiento retardado
de nuca, el envelope de apoyo de las garras de patas,
la inmovilidad de carpos/claws durante el canal `load` y el cierre evaluado
frame 1/frame 361. Para el peso negativo usa un target inverso generado en
memoria, no un OBJ combinado ni archivos de salida intermedios. El render
reutiliza esa escena y aplica la paleta/materiales copper, catchlights, luces,
cámara hero y cove oscura. Los OBJ son solo lectura y V4 permanece intacto.
Este Baku agrega una pista AAC silenciosa aunque no se suministren `AudioTrack`;
para un archivo literalmente sin pista de audio, quitarla por stream-copy con
`ffmpeg -an`.

El target de blink es opcional. Si `blink_target` está vacío, se crean las dos
shape keys procedurales de párpados con los pivotes H. Con el `blink_target`
existente solamente, se conserva el flujo anterior: importa el OBJ cerrado de
**piezas solamente** y anima el único key `V5BlinkExternal` directamente con
`blink(t)`. Para la transición en tres estados, se pasan ambos argumentos:
`blink_half` (target intermedio) y `blink_target` (target cerrado). Se crean
`V5BlinkHalf` y `V5BlinkExternal` y se ponderan sobre la misma base:
`half = 1 - abs(2*b - 1)` y `close = max(0, 2*b - 1)`, con `b = blink(t)`.
Así, reposo usa (0,0), medio (1,0) y cerrado (0,1); los keys de ambos targets
se insertan en cada frame muestreado y también en el frame 361 de cierre del
ciclo de 360 frames. `blink_half` requiere `blink_target`.

Cada OBJ target debe tener los mismos 32 grupos, orden, topología e índices que
el `emberclaw.obj` de reposo; todos los grupos salvo `eyelids` deben conservar
posiciones (tolerancia 1 µm). Se valida y aplica el delta sólo sobre `eyelids`;
cada OBJ externo se lee y se retira de la escena sin escribirse.

Ejemplo de prueba con targets de mitad y cierre:

```sh
ba run studies/baku/guard_v5.blood --root . --arg mode=preview --arg dry=false \
  --arg body=/ruta/body.obj --arg parts=/ruta/emberclaw.obj \
  --arg channels_dir=/ruta/channels \
  --arg blink_half=/ruta/emberclaw-half.obj \
  --arg blink_target=/ruta/emberclaw-close.obj \
  --arg frames=360 --arg fps=30 --arg start_frame=10 --arg end_frame=49 \
  --arg width=640 --arg height=360 --arg spp=4 --arg device=CPU \
  --arg out=/ruta/guard-v5-blink-preview.mp4
```

CLI del render final del loop (no ejecutar como validación rápida; 360 frames):

```sh
ROOT="$HOME/.local/share/draconarium/baku-dev-next"
BLOOD_DIR="$HOME/.blood/toolchains/v0.0.28"
ASSETS="$HOME/.local/share/draconarium/lid-study-i-20261230/emberclaw-luna"
export HOME="$ROOT/home"
export BAKU_PREFIX="$ROOT/baku-dev"
export BAKU_RUNTIME_DIR="$ROOT/runtime"
export BAKU_CACHE_DIR="$ROOT/cache"
export BLOOD="$BLOOD_DIR/blood"
export BLOOD_TOOLCHAIN=local
export PATH="$ROOT/bin:$BLOOD_DIR:$PATH"
ba run studies/baku/guard_v5.blood --root . --arg mode=render --arg dry=false \
  --arg body=/home/ma7ito/.local/share/draconarium/assembly-pre-eyes-20261230/family/body.obj \
  --arg parts="$ASSETS/emberclaw.obj" \
  --arg channels_dir="$ROOT/scratch/lid-study-i-20261230-channels" \
  --arg blink_half="$ASSETS/emberclaw-half.obj" \
  --arg blink_target="$ASSETS/emberclaw-close.obj" \
  --arg frames=360 --arg fps=30 --arg start_frame=1 --arg end_frame=360 \
  --arg width=640 --arg height=360 --arg spp=12 --arg device=CPU \
  --arg out=renders/hito-3/baku/guardia-v5-baku.mp4
```

Variables de entorno con el SDK persistente de `RESTORE.md`:

```sh
ROOT="$HOME/.local/share/draconarium/baku-dev-next"
BLOOD_DIR="$HOME/.blood/toolchains/v0.0.28"
export HOME="$ROOT/home"
export BAKU_PREFIX="$ROOT/baku-dev"
export BAKU_RUNTIME_DIR="$ROOT/runtime"
export BAKU_CACHE_DIR="$ROOT/cache"
export BLOOD_TOOLCHAIN=local
export BLOOD="$BLOOD_DIR/blood"
export PATH="$ROOT/bin:$BLOOD_DIR:$PATH"
mkdir -p "$HOME" "$BAKU_RUNTIME_DIR" "$BAKU_CACHE_DIR"
```

Validaciones asset-free de timing/H pivots y del evaluador Baku de pesos:

```sh
ba run guard_v5.blood --root . --arg mode=timing --arg frames=360 --arg fps=30
ba run guard_v5.blood --root . --arg mode=probe
```

El timing mantiene 3 respiraciones/12 s con segundo armónico y fase modulada,
transferencia asimétrica de apoyo, plegado alado +320 ms y contrapeso de cola
+450 ms. La mirada inicia antes del giro de cabeza; la curva de cuello se
construye con base/medio/nuca retardados. Irval aporta sólo una referencia
estática de postura alada y reposo, no evidencia de movimiento. Las cotas
nominales verificadas en V5 son costillas ±12 mm, codo hasta 9 mm, cabeza hasta
22 mm y cola hasta 120 mm. Timing/probe no miden legibilidad en píxeles; esa
valoración queda pendiente de un preview puntual a 640×360 con la familia y
los codos finales.

Smoke preview de **dos frames** en scratch (pareja compacta y targets revisados):

```sh
ba run studies/baku/guard_v5.blood --root . --arg mode=preview --arg dry=false \
  --arg body=/tmp/opencode/draco-v5-compact/body.obj \
  --arg parts=/tmp/opencode/draco-v5-compact/emberclaw.obj \
  --arg channels_dir=/tmp/opencode/draco-v5-seam-validation \
  --arg frames=360 --arg fps=30 --arg start_frame=49 --arg end_frame=50 \
  --arg width=480 --arg height=270 --arg spp=4 --arg device=CPU \
  --arg out=/tmp/opencode/draco-baku/scratch/guard-v5-smoke-baku.mp4
ffmpeg -i /tmp/opencode/draco-baku/scratch/guard-v5-smoke-baku.mp4 \
  -map 0:v:0 -c:v copy -an -movflags +faststart \
  /tmp/opencode/draco-baku/scratch/guard-v5-smoke-silent.mp4
```

Preview puntual con el OBJ de cierre opcional (640×360; no es el render largo):

```sh
BLINK_TARGET=/ruta/absoluta/emberclaw-eyelids-closed.obj
ba run guard_v5.blood --root . --arg mode=preview --arg dry=false \
  --arg body=/tmp/opencode/draco-v5-compact/body.obj \
  --arg parts=/tmp/opencode/draco-v5-compact/emberclaw.obj \
  --arg channels_dir=/tmp/opencode/draco-v5-seam-validation \
  --arg blink_target="$BLINK_TARGET" \
  --arg frames=360 --arg fps=30 --arg start_frame=10 --arg end_frame=49 \
  --arg width=640 --arg height=360 --arg spp=4 --arg device=CPU \
  --arg out=/tmp/opencode/draco-baku/scratch/guard-v5-final-family-preview.mp4
```

La lámina técnica de gestos (ojo abierto, blink cerrado y giro de cabeza) se
genera desde el tramo corto frames 10–49, sin hacer el render largo:
`renders/hito-3/baku/v5/gestos-prueba.png`.

Render de preview del loop completo, **12 s / 360 frames / 30 fps** (ejecutar
solo cuando se autorice el render):

```sh
ba run studies/baku/guard_v5.blood --root . --arg mode=render --arg dry=false \
  --arg body=/tmp/opencode/draco-v5-compact/body.obj \
  --arg parts=/tmp/opencode/draco-v5-compact/emberclaw.obj \
  --arg channels_dir=/tmp/opencode/draco-v5-seam-validation \
  --arg frames=360 --arg fps=30 --arg start_frame=1 --arg end_frame=360 \
  --arg width=640 --arg height=360 --arg spp=12 --arg device=CPU \
  --arg out=renders/hito-3/baku/guardia-v5-baku.mp4
ffmpeg -i renders/hito-3/baku/guardia-v5-baku.mp4 \
  -map 0:v:0 -c:v copy -an -movflags +faststart \
  renders/hito-3/baku/guardia-v5-silent.mp4
```
