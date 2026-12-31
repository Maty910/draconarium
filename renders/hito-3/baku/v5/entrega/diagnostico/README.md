# Diagnóstico visual Guard V5 — copper

Preview corto de la escena `guard_v5` con la familia `emberclaw-v5-release`.
La validación `mode=scene --arg dry=true` pasó antes del preview; el preview
también ejecuta sus verificaciones de escena antes de renderizar.

- Timing de escena: 360 cuadros / 30 fps / 12 s, sin retiming.
- Render diagnóstico: 9 stills dispersos, 480×270, Cycles CPU, 4 spp.
- Lámina: [`lamina.png`](lamina.png), nueve celdas en 3×3.
- Cuadros: reposo 1, parpadeo 19/21/22/25/28, giro 49, carga 145 y cierre 360.
- Tiempo de cuadro según el timeline de 30 fps: `(frame - 1) / 30`.
- Validación dry: `ok=true`, 33 meshes, 779591 triángulos, 763.8 s.
- Preview: `ok=true`, 34 meshes, 779619 triángulos, 9 stills; 6.6 s de render
  reportados (804.3 s de script, incluidas las verificaciones de escena).

`reproducir.sh` contiene el comando completo con el entorno aislado. El source
`guard_v5_sparse_diag.blood` es una copia scratch: cambia solo la selección de
cuadros, no la curva ni el timing de V5.
