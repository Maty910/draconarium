# Emberclaw Baku study (`studies/emberclaw`)

Paquete Blood **independiente** (sin dependencias externas, sin JS/Python) que genera de forma
procedural una única malla orgánica continua **torso + cuello + hombros + brazos** de Emberclaw
(Passant / Bat) mediante campo de distancia suave e isosuperficie indexada de topología
compartida. Pensado para sustituir `torso`, `neck`, `wing_arm_sdf_r` y `wing_arm_sdf_l` en la
integración con Baku.

- Coordenadas idénticas al film: metros, **+Y arriba**, **+Z hacia la cabeza**, diestro.
- `wing_pts` exactos del film (`dragon.blood`): hombros y codos barridos atrás, carpos plantados
  en `WRIST_R = (0.526, 0.066, 0.512)` y `WRIST_L = (-0.454, 0.066, 0.584)`.
- Anatomía aprobada: torso y cuello (hasta `HEAD_PIVOT = (0, 1.091, 0.863)`), clavícula/raíz
  escapular enterrada en el pecho, húmero/antebrazo como un barrido oval continuo
  (`SweepOval`, 16 subpasos por tramo) a lo largo de `arm_ctrl`: sección orientada al pliegue,
  deltoides fundido, vientre asimétrico de antebrazo, taper tendinoso y ensanche carpal. Palma con
  almohadilla plantar, pulgar articulado con **nudillo distal** (`thumb_pts(side)[2]`) y raíz de
  uña (`thumb_pts(side)[3]`). El clavo de marfil (`wrist_hook`) se sigue combinando desde el film.
- Excluidos a propósito: cabeza, membranas alares, dedos/radios de ala, garras, cola, patas
  traseras y placas ventrales (se combinan desde `emberclaw.obj` / `original.obj`).

## Comandos

`blood` 0.0.28 (pinneado en `package.blood`; añade `~/.blood/toolchains/v0.0.28` al `PATH`, o usa `blood toolchain install 0.0.28`).

```sh
cd /home/ma7ito/dev/blood-projects/draconarium/studies/emberclaw
blood check
blood lint
blood test --timeout 240  # 106 tests: geometría, anatomía, pose/topología, compañero, guard
blood build -o /tmp/opencode/emberclaw
```

### Salida para Baku

Por defecto el CLI escribe **`/tmp/opencode/draco-parts/body.obj`** (solo ese archivo; no toca
otros OBJ del directorio):

```sh
blood run --
# equivalent binary:
/tmp/opencode/emberclaw --out /tmp/opencode/draco-parts/body.obj
```

Formato OBJ: un único objeto `o body`, vértices `v`, normales `vn` y caras triangulares
`f a//a b//b c//c` con índices positivos 1-based, Y arriba, +Z hacia la cabeza. En la generación
por defecto: 45 568 vértices, 91 132 triángulos, cerrado (`watertight`, `connected`), volumen
0.69268 m³, bounds anatómicos equivalentes al aprobado (casi idénticos al
`original.obj` del film: X ±0.759, Y 0.006..1.329, Z −0.842..1.055; el extremo +Z queda dentro
del cráneo). El antebrazo usa barrido oval continuo (`SweepOval`) en lugar de la cascada de
28 cápsulas; la profundidad cambia suavemente hacia el pliegue alar y mantiene continuidad.

Opciones (la salida **no depende** de la ruta temporal: `--out`/`--inspired` aceptan cualquier
ruta y crean los directorios padre):

```text
--out PATH        OBJ de salida (defecto /tmp/opencode/draco-parts/body.obj)
--breath F        inspiración 0..1 (defecto 0 = reposo)
--weight F        desplazamiento lateral del torso/cuello en metros, -0.5..0.5 (defecto 0)
--chest F         factor de perímetro torácico, 0.5..1.5 (defecto 1.0 = aprobado)
--inspired PATH   escribe además la pose inspirada completa (breath=1, mismo weight)
--companion PATH  escribe el OBJ compañero de piezas fijas para la inspiración completa
                  (inspired_pose(weight): breath=1, chest=1) leído de --source
--source PATH     OBJ de piezas fijas para --companion / --guard-dir
                  (defecto /tmp/opencode/draco-parts/emberclaw.obj)
--guard-dir DIR   escribe la familia de morphs de actuación en DIR:
                  guard-left.obj / guard-right.obj (cuerpo) y
                  guard-left-parts.obj / guard-right-parts.obj (32 grupos) +
                  guard-flick-parts.obj (solo punta de cola)
--family-dir DIR  familia completa (body, inspired, emberclaw y companions)
                  en DIR; usar --source si emberclaw.obj está en otra ruta
--cell F          celda de muestreo en metros, 0.01..0.12 (defecto 0.024)
--passes N        pasadas Taubin ponderadas, 0..16 (defecto 2)
-h, --help        ayuda, salida 0
```

Códigos: `0` OK/ayuda, `1` fallo de malla/E/S, `2` uso incorrecto. `--cell 0.03` produce una
malla más ligera (~60k triángulos) y `--cell 0.02` una más densa. Ningún archivo del paquete
raíz ni de `bloodshot` se modifica.

### OBJ compañero (`--companion`)

Genera **`/tmp/opencode/draco-parts/emberclaw-inspired.obj`** desde `emberclaw.obj` para la
prueba de morph de Baku (inspiración completa, `weight = 0`), sin sobrescribir `emberclaw.obj`
ni `body.obj`:

```sh
blood run -- --weight 0 \
  --out /tmp/opencode/draco-parts/rest-check.obj \
  --inspired /tmp/opencode/draco-parts/inspired.obj \
  --companion /tmp/opencode/draco-parts/emberclaw-inspired.obj \
  --source /tmp/opencode/draco-parts/emberclaw.obj
```

El compañero se genera siempre con `inspired_pose(weight)` (breath = 1, chest = 1); `--breath`
y `--chest` solo afectan a las mallas del cuerpo. Política de grupos (por nombre de objeto OBJ):

| Política | Grupos | Transformación |
|---|---|---|
| `HeadRigid` | `head`, `jaw`, `teeth_head`, `teeth_jaw`, `horns`, `eyelids`, `head_web`, `sleep_lid_line`, `face*`, `eye_*`, `pupil_*` | traslación rígida común `pose_head_delta(pose) = pose_head_pivot(pose) − HEAD_PIVOT` en cada vértice; normales intactas |
| `TorsoPlates` | `torso_plates`, `neck_plates` | vértice → `pose_torso_point(p, pose)`; normal → `pose_torso_normal(n, pose)` (inversa transpuesta + renormalizado) |
| `Fixed` | resto (`wing_*`, `leg_*`, `leg_claws_*`, `tail_*`, `thigh_scutes`, desconocidos) | copiado byte a byte |

Se conservan línea a línea: cabecera, `o/g/usemtl/s`, `vt`, `f` (índices positivos y winding) y
el orden de vértices; solo se reescriben `v` de los grupos arrastrados y `vn` de las placas. Al
ser traslación + escala positiva, la orientación no cambia y las normales siguen siendo
coherentes (unitarias en placas). Validado sobre el `emberclaw.obj` real: 1 577 304 líneas y
626 168 caras con hash idéntico; 216 548 vértices de cabeza/ojo/mandíbula/dientes/cuernos/
párpados desplazados exactamente 18.636 mm (desviación máx. 2.2e-7 m, normales idénticas);
3 925 vértices de placas con error máx. 1.8e-7 m (normales 1.7e-7, longitud 1.000000);
`torso_plates` 8.2–11.7 mm, `neck_plates` 9.1–18.0 mm; grupos fijos con 0 líneas distintas.
Ojos y soportes relativos (ojo-párpado, dientes-mandíbula, cuernos-cabeza) quedan rígidamente
invariantes.

### Perfil anatómico v4 (brazo y ala)

Las ~7 ondulaciones periódicas del borde del antebrazo cercano en `renders/hito-3/baku/` tenían
una causa geométrica concreta, no de sombreado:

- **Causa**: la cadena de 28 cápsulas del film en `push_capsule_chain` (`arm_ctrl` +
  `LIMB_RADII`, 4 subpasos por tramo) unida con *smooth-union* en cascada. En el antebrazo
  (tramos ctrl2→ctrl7) las estaciones quedan separadas en arco ~6.3–7.1 cm; cada junta de
  cápsulas imprime una ondulación radial de 0.4–0.7 mm (hasta 1.44 mm cerca del codo), con
  periodo igual a la separación de estaciones. El perfil radial analítico del campo ya la
  contiene (12 máximos locales entre s = 0.13 y 0.90 m, espaciado 6.2–8.4 cm).
- **No era la celda 0.024 / Taubin**: variantes con `--passes 0`, `--passes 4` y `--cell 0.018`
  dan el mismo residuo radial (RMS 0.70–0.73 mm): la ondulación está en el SDF, no en el
  muestreo ni en el suavizado (el fade de Taubin por Y solo reduce el suavizado cerca de la
  muñeca, no la crea).
- **No era `wing_leading_web_r`**: la membrana es una malla aparte de `emberclaw.obj`, no está
  en el campo ni en `body.obj`, y `body.obj` ya contiene las ondulaciones por sí solo; además
  el borde de la membrana nace sobre la línea central del brazo, dentro del volumen de la piel.
- **Geometría** (`geometry.blood` + `anatomy.blood`): `SweepOval` con las mismas 113 estaciones
  densas (`LIMB_SWEEP_SUBSTEPS = 16`, paso máximo < 3 cm), mínimo duro interno y una unión suave
  `k = 0.040` con la raíz escapular. Los radios laterales conservan la ley del film; la profundidad
  se perfila de forma independiente y se orienta por `wing_pts.nrm`. Se mantienen exactos los
  `wing_pts`, hombros, codos (estación 32), carpos (estación 112), palmas y pulgares.
- **Silueta**: el arranque ancho se funde con el pecho, el húmero se afina, el vientre proximal
  del antebrazo gana algo de profundidad hacia el pliegue, luego afina a tendón y ensancha al carpo.
  `wing_digit_radius` ofrece nudillo redondeado + taper; `wing_breath_point` da una expansión leve
  alar con fade desde el carpo. La malla de membrana se mantiene como fuente externa y no se
  regenera desde Blood.

### Morphs de actuación `guard-left` / `guard-right` (`--guard-dir`)

Genera en `DIR` (p. ej. `/tmp/opencode/draco-parts`) cinco OBJ en **reposo respiratorio**
(`breath = 0`, `chest = 1`: la respiración sigue siendo el morph `rest ↔ inspired` existente):

```sh
blood run -- \
  --out /tmp/opencode/emberclaw-check/body-scratch.obj \
  --guard-dir /tmp/opencode/draco-parts \
  --source /tmp/opencode/draco-parts/emberclaw.obj
```

- `guard-left.obj` / `guard-right.obj`: cuerpo continuo, misma topología, orden de vértices e
  índices que `body.obj` (config por defecto: 44 564 v, 44 564 vn, 89 124 f, hash de caras
  idéntico; solo cambian posiciones y normales).
- `guard-left-parts.obj` / `guard-right-parts.obj`: 32 grupos de `emberclaw.obj`, mismo orden,
  caras/UV/grupos/materiales con hash idéntico.
- `guard-flick-parts.obj`: target extra de desfase; solo `tail_5` y `tail_6` (punta de cola) se
  mueven; los otros 30 grupos quedan byte a byte.

Convención: `guard-left` desplaza el peso hacia **−X** (lado `wing_l`), `guard-right` hacia
**+X** (lado `wing_r`).

| Campo | `guard-left` | `guard-right` |
|---|---|---|
| Desplazamiento lateral torso/cuello/hombros | −45 mm | +45 mm |
| Asentamiento vertical torso/patas | −12 mm | −12 mm |
| Flexión de codo (carga / descarga) | izquierdo 18 mm, derecho 7 mm | derecho 18 mm, izquierdo 7 mm |
| Cola (compensa al lado opuesto, solo X) | +160 mm en punta (`z ≤ −1.70`) | −160 mm en punta |
| Ala | `wing_l_*` giro rígido −0,012 rad (−0,69°) sobre X por `WRIST_L`; `wing_r_*` fija | todas las alas fijas |
| Cabeza, cara, ojos, pupilas, mandíbula, dientes, cuernos, párpados | 0 (byte-idénticos) | 0 (byte-idénticos) |

Campos y límites (constantes públicas en `guard.blood`):

- **Cuello superior**: el desplazamiento se multiplica por `smoothstep(0.24, 0.46, |p − HEAD_PIVOT|)`;
  es exactamente 0 en la tapa del cuello bajo el cráneo (2 583 vértices del cuerpo a distancia
  < 0.24 m tienen desplazamiento 0.000000 m) y crece suave hasta el desplazamiento completo a
  0.46 m. Así el cráneo fijo encaja sin costura.
- **Muñecas/manos**: `torso_weight` las deja exactamente fijas (1 629 vértices a < 0.20 m de
  `WRIST_R`/`WRIST_L` con desplazamiento 0.000000 m); el codo solo se mueve por el bulto C1
  centrado en el codo (`s` 0.30..0.55, nulo en hombro y muñeca).
- **Patas traseras**: `leg_r/l`, `leg_claws_r/l` y `thigh_scutes` siguen el mismo campo que el
  torso con `smoothstep(0.08, 0.62, y)`; por debajo de y = 0.08 el desplazamiento es exactamente
  0 (11 724 vértices de pies/uñas plantados; `leg_claws_*` completos a 0).
- **Placas**: `torso_plates` se desplaza el vector completo `(±45, −12, 0) mm`; `neck_plates`
  aplica el mismo campo con el desvanecimiento en `HEAD_PIVOT` (0..46.6 mm según altura). Las
  normales se transforman por la inversa transpuesta del campo y se renormalizan.
- **Cola**: `dx = −dir · 0.160 · smoothstep((−0.58 − z)/1.12)`; Y y Z no cambian, por lo que el
  contacto con el suelo es exacto (min y = −0.000973 m, igual que `emberclaw.obj`) y no hay
  recortes ni penetración; raíz en `z = −0.58` con desplazamiento 0. `tail_0` acompaña desde la
  raíz (máx. 49 mm en su extremo), `tail_5` 160 mm, punta `tail_6` 149–160 mm.
- **Ala izquierda en `guard-left`**: rotación rígida común a `wing_l_bones`, `wing_l_membrane`,
  `wing_leading_web_l` y `wing_l_claws` alrededor de `WRIST_L`; desplazamiento máximo 27.4 mm
  (uñas), membranas y uñas conservan distancias exactas (error máx. 3.4e-7 m) y normales unitarias.
- **Flick** (`guard-flick-parts.obj`): solo `tail_5`/`tail_6`; `dx = +0.040·w`, `dy = +0.075·w`
  con `w = smoothstep((x − 0.46)/0.48)`, anclado en x ≤ 0.46; desplazamiento máximo 85 mm en la
  punta, normales unitarias.

### Perfiles anatómicos y generación de familia

`limb_sweep_profiles(side)` comparte las estaciones y centrolinea exactos de `arm_ctrl` /
`wing_pts`; conserva hombro, codo y muñeca, pero cada estación lleva ancho y profundidad
independientes. La profundidad se orienta según `WingPts.nrm` (pliegue alar), estrecha el húmero,
da asimetría proximal al antebrazo y afina a tendón antes del carpo. `wing_digit_radius` define
nudillo redondeado y taper distal; `wing_breath_point` aplica 5 mm con fade C1 desde el carpo. En
`--family-dir`, el mismo campo se aplica a los vértices originales de todos los objetos `wing_*`
antes de derivar cualquier target; orden y caras se conservan, y los grupos ajenos quedan
byte-idénticos. `wing_deform_normal` actualiza normales mediante tangentes locales.

El CLI acepta `--family-dir DIR` para escribir en bloque `body.obj`, `inspired.obj`,
`emberclaw.obj` (base alar modificada), `emberclaw-inspired.obj`, `guard-left.obj`,
`guard-right.obj`, `guard-left-parts.obj`, `guard-right-parts.obj` y `guard-flick-parts.obj`.
`--source PATH` es siempre la fuente original de solo lectura. El modo no es transaccional: si
falla una etapa posterior, los archivos previos pueden quedar en el directorio.

Validación v4-final: 43 974 v / 87 948 f, volumen de reposo 0.67458 m³; body, inspired y ambos
guards comparten el hash de caras `f5a67b61…`. La base se deforma en los 8 grupos `wing_*` (hasta 3 mm);
`f`, `vt`, grupos, materiales y todos los vértices ajenos quedan idénticos. El target inspirado
llega a 5 mm en ala y deja el carpo exacto. Normales unitarias.

### Familia fina independiente (`cell=0.016`)

Para probar la resolución de extracción más fina sin sobrescribir familias previas, usa un
directorio nuevo y pasa explícitamente el OBJ original como fuente de solo lectura:

```sh
cd /home/ma7ito/dev/blood-projects/draconarium/studies/emberclaw
blood run emberclaw.cli.main -- \
  --cell 0.016 \
  --family-dir /tmp/opencode/draco-v4-fine \
  --source /tmp/opencode/draco-parts/emberclaw.obj
```

`--family-dir` produce ahí `body.obj`, `inspired.obj`, `emberclaw.obj`,
`emberclaw-inspired.obj`, los dos guards y sus targets de piezas. No reutilices un directorio
existente: la generación no es transaccional. Con la anatomía actual, `body.obj` y `inspired.obj`
tienen 99 264 vértices y 198 524 caras; body, inspired y ambos guards comparten exactamente las
mismas caras/índices. Los cinco OBJ de piezas conservan las 32 mallas y las caras/índices de la
fuente. `cell=0.014` excede el límite actual de `max_samples=2_000_000`; `0.016` sí genera la
familia completa. El diagnóstico Baku de esa malla se conserva como
`renders/hito-3/baku/copper-v4-fine.png` (960×540, 32 spp).

## API pública (namespace `emberclaw`)

```blood
// geometry.blood
pub struct V3 { pub x: f32, pub y: f32, pub z: f32 }
pub struct Mesh { pub positions: Vec<V3>, pub normals: Vec<V3>, pub indices: Vec<u32> }
pub struct GridConfig { pub cell: f32 = 0.024, pub margin: f32 = 0.08, pub smooth_passes: u64 = 2,
                        pub max_tris: u32 = 400_000, pub max_samples: u32 = 2_000_000 }
pub enum MeshError { BadInput, EmptyField, TooLarge, NonFinite, OpenBoundary, ExceededTris }
pub fn mesh_field(field: Field, config: GridConfig) -> Mesh fails { MeshError }
pub fn field_new() -> Field
pub fn field_push(mut f: Field, prim: Prim, blend_k: f32)
pub fn field_set_clip(mut f: Field, lo: V3, hi: V3, k: f32)
pub fn field_eval(f: Field, p: V3) -> f32
pub enum Prim { Sphere { center, radius }, Capsule { a, b, radius },
                Box { center, half, radius }, Tube { a, b, ax, ay, bx, by },
                Sweep { pts: Vec<V3>, radii: Vec<f32> },
                SweepOval { pts: Vec<V3>, widths: Vec<f32>, depths: Vec<f32>, fold: V3 } }
pub fn to_obj(m: Mesh) -> str
/// Atómico: escribe un temporal exclusivo en el mismo directorio y lo renombra
/// sobre `path` vía `std.sys.Fs.write_atomic` (sin temporales colgados si falla).
pub fn write_obj(path: str, m: Mesh) -> () needs { std.sys.Fs } fails { std.sys.IoError }
pub fn mesh_watertight(m: Mesh) -> bool
pub fn mesh_connected(m: Mesh) -> bool
pub fn mesh_signed_volume(m: Mesh) -> f32
pub fn recompute_normals(mut m: Mesh)
pub fn smooth_taubin(mut m: Mesh, passes: u64)

// anatomy.blood
pub const WRIST_R, WRIST_L, HEAD_PIVOT, TORSO_PIVOT, ROOT_PIVOT, NECK_PIVOT: V3
pub struct WingPts { shoulder, elbow, wrist, fingers: [V3; 4], bows: [V3; 4], body, nrm }
pub fn wing_pts(side: f32) -> WingPts      // exacto al film
pub fn thumb_pts(side: f32) -> [V3; 4]     // raíz, base, nudillo distal, punta de uña
pub fn torso_ctrl(), torso_w(), torso_d(), neck_ctrl(), neck_w(), neck_d()
pub fn arm_ctrl(p: WingPts) -> [V3; 8]
pub const LIMB_RADII: [f32; 8]
pub const LIMB_SWEEP_SUBSTEPS: u64
pub const LIMB_RADIUS_OFFSET: f32
pub fn limb_sweep_stations(side: f32) -> (Vec<V3>, Vec<f32>)
pub const LIMB_DEPTH_SCALE: [f32; 8]
pub fn limb_sweep_profiles(side: f32) -> (Vec<V3>, Vec<f32>, Vec<f32>)
pub fn wing_digit_radius(digit: u64, u: f32) -> f32
pub fn wing_sculpt_point(p: V3, side: f32) -> V3
pub fn wing_breath_point(p: V3, side: f32, amount: f32) -> V3
pub fn wing_deform_normal(n: V3, p: V3, side: f32, breath: f32) -> V3
pub fn wing_breath_normal(n: V3, p: V3, side: f32, breath: f32) -> V3
pub fn emberclaw_field() -> Field          // 64 primitivas + recorte del roscón trasero

// pose.blood
pub struct Pose { pub weight: f32 = 0.0, pub breath: f32 = 0.0, pub chest: f32 = 1.0 }
pub fn rest_pose() -> Pose
pub fn inspired_pose(weight: f32) -> Pose
pub fn pose_torso_scale(pose: Pose) -> V3
pub fn pose_torso_point(p: V3, pose: Pose) -> V3
pub fn pose_torso_normal(n: V3, pose: Pose) -> V3
pub fn pose_head_pivot(pose: Pose) -> V3
pub fn pose_head_delta(pose: Pose) -> V3
pub fn pose_vertex(p: V3, pose: Pose) -> V3
pub fn arm_weight(p: V3, side: f32) -> f32
pub fn torso_weight(p: V3) -> f32
pub fn apply_pose(rest: Mesh, pose: Pose) -> Mesh

// companion.blood
pub enum CompanionKind { HeadRigid, TorsoPlates, Fixed }
pub fn companion_kind(name: str) -> CompanionKind
pub fn companion_bytes(source: [u8], pose: Pose) -> Vec<u8>
pub fn sculpt_wing_bytes(source: [u8]) -> Vec<u8>
pub fn write_companion(source_path: str, out_path: str, pose: Pose)
    -> () needs { std.sys.Fs } fails { std.sys.IoError }

// guard.blood
pub enum GuardSide { Left, Right }
pub enum GuardGroup { HeadFixed, Torso, Legs, WingLeft, WingRight, Tail, TailFlick, Fixed }
pub fn guard_dir(side: GuardSide) -> f32
pub fn guard_envelope(p: V3) -> f32
pub fn guard_torso_point(p: V3, side: GuardSide) -> V3
pub fn guard_body_point(p: V3, side: GuardSide) -> V3
pub fn guard_leg_point(p: V3, side: GuardSide) -> V3
pub fn guard_tail_point(p: V3, side: GuardSide) -> V3
pub fn guard_wing_point(p: V3, side: GuardSide, wing_side: f32) -> V3
pub fn guard_wing_normal(n: V3, side: GuardSide, wing_side: f32) -> V3
pub fn tail_flick_point(p: V3) -> V3
pub fn guard_group_kind(name: str) -> GuardGroup
pub fn guard_group_point(p: V3, kind: GuardGroup, side: GuardSide) -> V3
pub fn guard_group_normal(n: V3, p_rest: V3, kind: GuardGroup, side: GuardSide) -> V3
pub fn apply_guard(rest: Mesh, side: GuardSide) -> Mesh
pub fn build_guard_body(config: GridConfig, side: GuardSide) -> Mesh fails { MeshError }
pub fn guard_companion_bytes(source: [u8], side: GuardSide) -> Vec<u8>
pub fn flick_companion_bytes(source: [u8]) -> Vec<u8>
pub fn write_guard_family(rest: Mesh, source_path: str, out_dir: str)
    -> () needs { std.sys.Fs } fails { std.sys.IoError }

// study.blood
pub struct MeshPair { pub rest: Mesh, pub inspired: Mesh, pub pose: Pose }
pub fn build_rest(config: GridConfig) -> Mesh fails { MeshError }
pub fn build_posed(config: GridConfig, pose: Pose) -> Mesh fails { MeshError }
pub fn build_inspired(config: GridConfig, weight: f32) -> Mesh fails { MeshError }
pub fn sample_pair(config: GridConfig, pose: Pose) -> MeshPair fails { MeshError }
pub fn landmarks(pose: Pose) -> Landmarks
```

Ejemplo de integración:

```blood
let cfg = emberclaw.GridConfig { cell: 0.024 }
let pair = emberclaw.sample_pair(cfg, emberclaw.inspired_pose(0.03))?
let obj_rest = emberclaw.to_obj(pair.rest)
let obj_inspired = emberclaw.to_obj(pair.inspired)   // mismos índices y nº de vértices
let head_pivot = emberclaw.pose_head_pivot(pair.pose) // dónde colocar la cabeza del film
```

`landmarks(pose)` devuelve muñecas/hombros/codos de reposo, pivote de cabeza y la diana de
respiración del primer dedo alar derecho.
`sample_pair` evalúa el campo una sola vez y deriva la malla inspirada con `apply_pose`: ambas
mallas comparten exactamente la misma lista de índices y número de vértices (topología coherente
garantizada, no dependiente de que el muestreo de la isosuperficie coincida).

## Diseño

1. **Campo de distancia suave** (`geometry.blood`): programa secuencial de primitivas
    (`Sphere`, `Capsule`, `Box`, `Tube`, `Sweep`, `SweepOval`) unidas con *smooth minimum* polinómico cúbico C2.
   Incluye culling exacto por AABB (`lb >= acumulado + k` ⇒ la primitiva no influye).
   - Torso: 18 segmentos `Tube` elípticos a lo largo del spline cúbico natural centrípeto de
     `torso_ctrl` con semiejes `torso_w`/`torso_d` (mismos controles y radios que el film);
     recorte suave en Z ≥ −0.835 para reproducir el final aprobado del roscón (bounds ≈ original).
   - Cuello: 12 segmentos `Tube` sobre `neck_ctrl`/`neck_w`/`neck_d`, soldado al pecho con
     `k = 0.06` y cerrado en `HEAD_PIVOT` (la cúpula queda dentro del cráneo del film).
    - Brazos: cadena de raíz escapular del film (4 controles, 3 subpasos), húmero-antebrazo como
      un único `Prim.SweepOval` sobre `arm_ctrl` (8 controles, 16 subpasos por tramo = 113
      estaciones, anchos basados en radios `[0.122, 0.097, 0.082, 0.089, 0.082, 0.069, 0.053, 0.035]` +
      `LIMB_RADIUS_OFFSET = 0.0062`, profundidades orientadas según `wing_pts.nrm`), palma (2 esferas + caja redondeada) y pulgar (2 cápsulas +
      2 esferas, incluyendo el nudillo distal). El `SweepOval` evalúa el mínimo duro de sus
     estaciones dentro de una sola primitiva (sin cascada de *smooth-union*), eliminando las
     ondulaciones periódicas del antebrazo.
2. **Isosuperficie indexada** (`mesh_field`): rejilla uniforme con margen que contiene
   estrictamente el campo (se rechaza `OpenBoundary`), muestreo escalar, y **marching
   tetrahedra** con partición Kuhn de 6 tetraedros por cubo y tabla canónica de 16 casos.
   Cada arista de rejilla se cachea en `Map<u64, u32>` ⇒ un único vértice compartido por arista,
   malla cerrada 2-variedad orientada hacia fuera sin T-junctions ni duplicados.
3. **Postproceso**: 2 pasadas Taubin ponderadas (`smoothstep(0.09, 0.26, y)`: mano, pulgar y
   zona de uña y < 0.09 no se suavizan) y normales por gradiente central del campo (con
   respaldo a normales de triángulo). El orden de vértices no cambia.
4. **Pose de respiración / peso** (`pose.blood`): la inspiración escala el torso respecto a
   `TORSO_PIVOT` con las proporciones del film (`x ×1.016`, `y ×1.024`, `z ×1.017` con
   `chest = 1`), el peso traslada torso/cuello/hombros en X, y el pivote de cabeza se obtiene
   con `pose_head_pivot`. El peso de piel es 1 en torso/cuello y 0 en brazo/mano mediante una
   máscara C1 (parámetro a lo largo de la polilínea hombro→codo→muñeca→punta del pulgar ×
   distancia radial), de modo que **ambas muñecas, palmas, nudillos y pulgares quedan fijos
   exactamente** (desplazamiento 0) en cualquier pose; el hombro mezcla sin costura. Las
   normales se recalculan por área y la topología no cambia.
5. **Compañero de piezas fijas** (`companion.blood`): parser/transformador OBJ por bytes sobre
   `emberclaw.obj`, sin tocar caras, UVs ni índices. Cambia de política en cada línea `o name`;
   `HeadRigid` suma `pose_head_delta` a los vértices (normales verbatim), `TorsoPlates` aplica
   `pose_torso_point`/`pose_torso_normal`, y `Fixed` copia las líneas tal cual. El parser de
   flotantes ASCII propio (signo, decimal, exponente) evita dependencias y asignaciones por
   coordenada; el OBJ completo (68 MB) se genera en ~1 s.
6. **Morphs de actuación** (`guard.blood`): campos C1 de transferencia de peso (45 mm lateral +
   12 mm de asentamiento), flexión de codo por bulto centrado en el codo, patas con fade vertical
   para pies plantados, placas con el mismo campo del torso y fade en `HEAD_PIVOT`, cola con curva
   lateral suave desde la raíz (sin tocar Y/Z), giro rígido del ala izquierda en `guard-left`, y
   flick de punta de cola aislado (`tail_5/6`). El compañero de guard aplica la política por
   grupo (32 grupos) y transforma normales por diferencias finitas del campo (inversa transpuesta).

## Tests

`blood test` ejecuta 28 tests (todos en sangre pura, sin ficheros temporales):

- **geometry_tests.blood**: esfera MT6 cerrada/conectada/orientada, vértices compartidos
  (V ≈ F/2 + 2), unión suave vs dura, cápsula/tubo, rechazo de borde abierto/config inválida,
  spline, formato OBJ (un `o body`, índices positivos, conteos v/vn/f) y escritura con MemFs.
- **anatomy_tests.blood**: `wing_pts`/`thumb_pts`/controles exactos, signos del campo, malla
  cerrada y conexa con normales unitarias orientadas, envolvente (sin cola/cabeza/patas),
  presencia de muñecas, palmas, nudillos, codos, hombros, cuello y roscón; estaciones del
  `SweepOval` en codo/muñeca exactos, perfiles ovales y diana de respiración alar anclada; volumen
  general 0.61–0.70 m³.
- **pose_tests.blood**: topología idéntica reposo↔inspirado, pose reposo identidad,
  muñecas/palmas/nudillos/pulgares/codos fijos con desplazamiento 0, expansión de pecho y
  desplazamiento de peso, pivote de cabeza, control `chest`, cierre tras deformar.
- **companion_tests.blood**: clasificación de grupos; conservación byte a byte de líneas de
  topología, caras, UVs y grupos fijos; traslación rígida común de cabeza/ojos/mandíbula/
  dientes/cuernos/párpados con distancias relativas y ojo invariantes; placas siguiendo
  `pose_torso_point`/`pose_torso_normal` con normales unitarias, winding y alineación de caras;
  identidad numérica en reposo; escritura con MemFs y coordenadas con exponente científico.
- **guard_tests.blood**: clasificación de los 32 grupos; campos de guard (muñecas/pies fijos,
  fade de cuello, bulto de codo cargado/descargado, cola simétrica opuesta, giro de ala, flick);
  cuerpo guard con topología/orden idénticos a reposo, cerrado, manos y tapa del cuello a 0,
  flexión de codo relativa; partes guard con cabeza/ojo byte-idénticos, placas con fade,
  patas/uñas plantadas, cola opuesta sin cambiar Y, ala rígida y normales unitarias; flick solo
  en `tail_5/6`; `write_guard_family` con MemFs deja exactamente los 5 OBJ y ningún temporal.

## Notas

- El paquete anidado es independiente: `studies/emberclaw/package.blood`; `blood check/test`
  desde la raíz de draconarium lo ignora (no se tocó el paquete raíz).
- `blood lint`: 0 hallazgos.
- Tiempo de generación por defecto (cell 0.024, 2 pasadas): ~5–6 s; `--cell 0.06` ~1 s.
- `--companion` exige una ruta distinta de `--out`, `--inspired` y `--source` (no puede
  sobrescribir `emberclaw.obj`); crea los directorios padre de la salida.
- `--guard-dir` exige rutas de salida distintas de `--out`, `--inspired`, `--companion` y
  `--source`; con la configuración por defecto (`cell = 0.024`, 2 pasadas) los cuerpos guard
  tienen exactamente la misma topología y orden que `body.obj`. El morph de guard no incluye
  respiración (`breath = 0`): el ciclo respiratorio se sigue tomando de `rest-check` ↔ `inspired`.
- **Escrituras atómicas**: `write_obj`, `write_companion` y `write_guard_family` usan
  `std.sys.Fs.write_atomic` (temporal exclusivo en el mismo directorio + `rename` atómico;
  cualquier fallo elimina el temporal y deja intacto el archivo previo). Baku puede leer
  `body.obj`, `rest-check.obj`, `inspired.obj`, `guard-left.obj` y `guard-right.obj` en paralelo
  sin ver archivos a medias; los cinco se derivan del mismo `rest` y comparten hash de caras
  `bb6d58ef…` y 44 564 v / 89 124 f. Tras regenerar no quedan temporales en el directorio.
- Límites/amplitudes de guard: desplazamiento lateral 45 mm, asentamiento 12 mm, codo 18/7 mm,
  cola ±160 mm, asentamiento de ala 12 mrad (máx. 27.4 mm), flick +40/+75 mm; pies/uñas y
  muñecas/manos a 0; tapa del cuello a 0 en 0.24 m alrededor de `HEAD_PIVOT`. No se recorta
  geometría: todos los grupos y vértices permanecen.
