# Render reanudable de la guardia V5

    ./render.sh [START END]     # defecto 1 360; relanzar = reanudar (salta PNG validos 960x540)

Variables: `FAMILY_DIR` (body.obj, emberclaw.obj, emberclaw-half.obj, emberclaw-close.obj; def. `~/.local/share/draconarium/emberclaw-v5-release/family`),
`CHANNELS_DIR` (def. `.../channels`), `CHUNK` (def. 360 cuadros por proceso ba).
Ejemplo otra familia (usar un dir de PNG nuevo o borrar `frames/png`, o se reutilizan los cuadros viejos):

    FAMILY_DIR=/ruta/family CHANNELS_DIR=/ruta/channels ./render.sh

- Progreso: `progreso.txt` (hora, etapa SETUP/RENDER, cuadros hechos/360, s/cuadro, ETA; actualiza cada 20 s). Logs por tramo en `logs/`.
- Lock: `.render.lock/` (pid); si el proceso murio se limpia solo.
- Escena: `scene/guard_v5_render.blood` = guard_v5 con `skip_verify=true` y render por cuadro `frame-NNNN.png`; `scene/*.blood` son copias de los modulos hermanos de studies/baku (ba exige modulos hermanos en la misma carpeta). Si cambia studies/baku, recopiar.
- Costo: el setup (~21 min medidos) se paga por tramo, y no hay cuadros hasta que termina; CHUNK pequeno es caro. Si se interrumpe a mitad de un proceso, se pierden los cuadros del tramo en curso que no se hayan escrito (los escritos se conservan).
- Al completar 1-360: ffmpeg -> guardia-v5-copper.mp4 (H.264 yuv420p, +faststart, sin audio), poster.png (f145), lamina.png, SHA256SUMS.
- Entorno privado (chmod 700): `~/.local/share/draconarium/baku-dev-next/guard-v5-final/`.
