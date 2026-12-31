# guard-assets

CLI local en Blood 0.0.28 para validar y sincronizar el render terminado de Guardia.
No instala ni publica remotamente y no se ejecuta automáticamente.

```sh
~/.blood/toolchains/v0.0.28/blood check tools/guard-assets
~/.blood/toolchains/v0.0.28/blood test tools/guard-assets --show-output
~/.blood/toolchains/v0.0.28/blood lint tools/guard-assets

# Check solo vídeo, no modifica destinos:
~/.blood/toolchains/v0.0.28/blood run tools/guard-assets/guard_assets.blood -- \
  --check --root /ruta/al/draconarium

# Check de vídeo + póster aprobado:
~/.blood/toolchains/v0.0.28/blood run tools/guard-assets/guard_assets.blood -- \
  --check --root /ruta/al/draconarium \
  --poster renders/hito-3/baku/copper-v4-fine.png

# Publicación local explícita:
~/.blood/toolchains/v0.0.28/blood run tools/guard-assets/guard_assets.blood -- \
  --publish --root /ruta/al/draconarium \
  --source renders/hito-3/baku/guardia-v4-silent.mp4 \
  --poster renders/hito-3/baku/copper-v4-fine.png
```

El MP4 se inspecciona con `ffprobe`: H.264, 12 segundos, 30 fps, 360 frames y sin
audio. La fuente se lee y valida antes de reemplazar. Cada destino se reemplaza
atómicamente con un temporal en su propio directorio. Los directorios destino deben
existir. Cada rename es atómico individualmente; la publicación de varios recursos
no es una transacción conjunta entre directorios.

## Póster aprobado

`--poster` solo acepta el PNG `renders/hito-3/baku/copper-v4-fine.png` cuyo SHA-256
es `6add155440d7b39bc6fd8993a523a9a19d9014b211d115dc017f375eb65bf475`, el valor
fijado en `opencode-plugin/draco-familiar/gui-experimental/verify.mjs`. Cualquier
otro PNG se rechaza antes de modificar destinos. El plugin recibe una copia exacta
como `assets/poster.png`; para web se genera `assets/img/wyvern-poster.webp`
en la ruta usada por `blood-web/examples/draconarium/main.blood`. FFmpeg `libwebp`
codifica el WebP a calidad 90 (compresión 6). No se modifica `verify.mjs`.

`--check --poster ...` valida la huella aprobada, regenera un WebP temporal bajo
`/tmp/opencode` y compara bytes con ambos destinos. No escribe en los destinos; sí
usa ese temporal local y necesita FFmpeg con encoder `libwebp`. Si el WebP web
existente fue codificado por otro método y difiere, el check falla sin sustituirlo.
No ejecutar `--publish` para ese caso mientras se esté validando el método anterior
en `blood-web`.

Al cambiar de método de conversión, el WebP puede cambiar de hash aunque conserve
el mismo diseño y dimensiones. La publicación solo debe hacerse tras revisar la
imagen y su tamaño/calidad. El PNG plugin no se vuelve a escribir si ya es idéntico.

`--check` sin `--poster` comprueba únicamente que los dos MP4 coincidan byte a byte.
`--publish` siempre exige `--source`; el póster es opcional. Si se indica, se valida
y convierte antes de escribir ningún destino.
