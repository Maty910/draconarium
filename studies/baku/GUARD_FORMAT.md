# Guard study — contrato de OBJ de gesto y paleta (f0)

Base congelada: `emberclaw.obj` + `body.obj` en coordenadas mundo f0
(metros, `+Y` arriba, `+Z` hacia la cabeza, mano derecha; sin reescalado ni
recenter). El integrador (`studies/baku/guard.blood`) carga estos targets en
la misma escena nativa de Baku, verifica topología/orden con `read_mesh` y
crea shape keys `GuardLeft` / `GuardRight`. El script tolera que los archivos
falten (modo sin gesto) y falla antes de crear keys si la topología no coincide.

## Archivos de gesto (rutas por defecto en `/tmp/opencode/draco-parts`)

1. `guard-left.obj` y `guard-right.obj` — **cuerpo**.
   - Un solo objeto `o body` (mismo nombre que `body.obj`).
   - Mismos 44 566 vértices, 89 128 triángulos, mismo orden de vértices y
     mismas caras/índices `f` que `body.obj` (mismos `face_offsets`,
     `corner_points`, `triangles`).
   - Contiene solo el cuerpo/gesto de peso (torso + cuello + brazos).
   - **No** contiene cabeza, mandíbula, dientes, cuernos, iris, pupilas ni
     párpados; **no** incluye respiración (el integrador aplica `Inspired` y
     los pivotes de cabeza).
2. `guard-left-parts.obj` y `guard-right-parts.obj` — **compañeros**.
   - Multigrupo con `o <grupo>` (y `g`/`usemtl` opcional) para los grupos no
     cabeza de `emberclaw.obj`, con los mismos nombres, orden de vértices y
     caras/índices que el reposo:
     `torso_plates`, `thigh_scutes`, `neck_plates`,
     `wing_r_bones`, `wing_r_membrane`, `wing_leading_web_r`, `wing_r_claws`,
     `wing_l_bones`, `wing_l_membrane`, `wing_leading_web_l`, `wing_l_claws`,
     `leg_r`, `leg_l`, `leg_claws_r`, `leg_claws_l`, `tail_0` … `tail_6`.
   - Contiene solo peso, cola, patas y ajuste de ala (posiciones en f0).
   - **Excluye** `head`, `jaw`, `teeth_head`, `teeth_jaw`, `horns`,
     `eye_iris_r`, `eye_iris_l`, `pupil_r`, `pupil_l`, `eyelids` y cualquier
     deformación de respiración (las aplica el integrador).
   - Si un grupo no cambia puede repetir exactamente la posición de reposo;
     puede omitirse un grupo (se salta y se cuenta en el log).
   - Contacto en suelo: las garras/patas que tocan `y=0` deben conservar el
     punto de contacto (como en `idle_pose` del film); nada de piezas
     despegadas.

Verificación que aplica `guard.blood`: igualdad de `points`, `faces`,
`corners`, `triangles`, `face_offsets`, `corner_points`, `triangles` y
desplazamiento máximo por vértice `< max_delta` (1,0 m por defecto) antes de
crear la shape key. El integrador aplica encima respiración (`Inspired`) y
rotaciones de cabeza/mandíbula/párpados/ojos con pivotes reales del film.

## Paleta copper independiente (opcional, modo `clay=false`)

La paleta copper vive en el archivo Blood independiente
`studies/baku/copper.blood` (`draconarium.studies.baku.copper`, API
`make_materials(s)` / `dress_object(o, palette)` / `apply(s, objs)`), con
materiales PBR + MatGraph (piel cobre satinada, panza crema, placas, membrana
peach, marfil, iris jade y pupila negra). `guard.blood --arg clay=false`
importa y llama a `draconarium.studies.baku.copper.apply(s, base_objs)` y usa
`palette.studio` para el sweep; no duplica la paleta.

`clay=true` (por defecto en las pruebas de pose) usa arcilla gris claro con
iris jade, pupila negra y cuerno/uña marfil, como `original.png` /
`unified.png`. Ambos modos conservan el iris jade y la pupila negra del film
(Portrait iris 2 jade, pupila 101 ya horneada en las posiciones f0).

## Archivo extra de desfase de cola

`/tmp/opencode/draco-parts/guard-flick-parts.obj` (opcional): mismos grupos que
`guard-right-parts.obj`; solo `tail_5` y `tail_6` tienen delta no nulo. El
integrador crea la shape key `GuardFlick` solo en los grupos con delta
(`guard-flick=2`) y la retrasa ~180 ms respecto al peso.

Nota de implementación: los OBJ reales `guard-left/right-parts.obj` incluyen
los 32 grupos con la cabeza/ojos a delta 0; `guard.blood` ignora la cabeza por
nombre (`skip_head=true`) y solo crea claves en los 16/12 grupos companions con
movimiento real. `guard-left/right.obj` desplazan torso/cuello ±0.045 m en x;
el integrador acompaña la cabeza con el mismo desplazamiento raíz además de
sus pivotes reales para que no se despegue del cuello.
