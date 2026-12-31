# Recuperar Baku + Blood tras reiniciar el entorno

Instalación local persistente y aislada; no requiere sudo ni modifica `PATH`,
defaults o toolchains globales. La raíz real es:

```text
~/.local/share/draconarium/baku-dev-145
```

`/tmp/opencode/draco-baku` es un enlace simbólico a esa raíz. Los archivos de
`/tmp` pueden desaparecer al cambiar de sesión; antes de reinstalar, comprueba
primero si la raíz persistente sigue disponible.

## Comprobar una instalación existente

```sh
ROOT="$HOME/.local/share/draconarium/baku-dev-145"
test -x "$ROOT/blood/bin/blood" && "$ROOT/blood/bin/blood" --version
test -x "$ROOT/bin-dev/ba" && "$ROOT/bin-dev/ba" --version
test -d "$ROOT/baku-dev/current/bindings/blood"
test -x "$ROOT/baku-dev/current/bin/ba-daemon"
test -f "$ROOT/baku-dev/current/lib/libba_ffi.so"
test -x "$ROOT/baku-dev/current/lib/cycles/ba-cycles-worker"
```

Las versiones esperadas son Blood `0.0.26 (#9278c48e)` y Baku
`0.0.0-dev-145 (4d2e89e)`.

### Evitar la auto-selección del pin del repositorio

El paquete raíz puede pinnear Blood `0.0.28`. Desde el repositorio, incluso
invocar por ruta absoluta el ejecutable `0.0.26` puede auto-seleccionar ese pin
y reportar `0.0.28`. Para comprobar o usar el compilador del SDK Baku, establece
`BLOOD_TOOLCHAIN=local` **antes** de `--version`/`ba run`, y antepone al `PATH`
el directorio que contiene el ejecutable real. Haz la comprobación inicial desde
fuera del repositorio (por ejemplo, `/tmp/opencode`) con `HOME` aislado:

```sh
ROOT="$HOME/.local/share/draconarium/baku-dev-145"
export BLOOD_TOOLCHAIN=local
export HOME="$ROOT/guard-v5-diagnostic/home"
export PATH="$ROOT/blood/toolchains/v0.0.26:$PATH"
mkdir -p "$HOME"
cd /tmp/opencode
"$ROOT/blood/toolchains/v0.0.26/blood" --version
# Debe incluir: 0.0.26 (#9278c48e)
```

No reinstales Blood ni cambies el pin/default global para resolver esta
selección. Conserva `BLOOD_TOOLCHAIN=local` y el `PATH` aislado en el proceso
que ejecute `ba`; invocar solo una ruta absoluta no basta desde el repositorio.

## Instalar si falta la raíz persistente

No ejecutes este bloque si `ROOT` ya existe: el instalador de Baku rechaza un
prefijo no vacío que no reconozca como instalación suya. Si hay una instalación
parcial, inspecciónala y completa manualmente solo los componentes ausentes.

```sh
set -eu
ROOT="$HOME/.local/share/draconarium/baku-dev-145"
test ! -e "$ROOT" && test ! -L "$ROOT" || {
  echo "La raíz ya existe; inspeccionarla antes de instalar: $ROOT" >&2
  exit 1
}
mkdir -p "$ROOT"

# Instalador oficial Blood; instala solo dentro de ROOT/blood.
curl -fsSL https://raw.githubusercontent.com/anomalyco/blood/HEAD/tools/install/install.sh \
  -o "$ROOT/blood-install.sh"
sh "$ROOT/blood-install.sh" --version 0.0.26 --root "$ROOT/blood"

# Instalador oficial Baku; el prefijo se separa porque ROOT también contiene
# Blood y el instalador requiere que su propio prefijo no sea ajeno/no vacío.
curl -fsSL https://anoma.ly/release/baku/cli/stable/install \
  -o "$ROOT/baku-install.sh"
BAKU_CHANNEL=dev \
BAKU_PREFIX="$ROOT/baku-dev" \
BAKU_INSTALL="$ROOT/bin-dev" \
  sh "$ROOT/baku-install.sh"
```

El instalador de Baku verifica la firma del manifiesto del release. No instales
el canal stable para este estudio: no aporta la ruta `ba run` con bindings
Blood requerida aquí.

## Recrear el enlace temporal

Solo si la ruta temporal no existe. No reemplazar archivos, directorios ni
enlaces preexistentes:

```sh
ROOT="$HOME/.local/share/draconarium/baku-dev-145"
test -d "$ROOT"
test ! -e /tmp/opencode/draco-baku && test ! -L /tmp/opencode/draco-baku || {
  echo "La ruta temporal ya existe; no se reemplaza" >&2
  exit 1
}
mkdir -p /tmp/opencode
ln -s "$ROOT" /tmp/opencode/draco-baku
```

## Ejecutar aislado y probar CPU

Usa estas variables por proceso; no las añadas a perfiles de shell ni a
configuración global. `HOME` propio mantiene también la caché de esta prueba
fuera del home normal.

```sh
ROOT="$HOME/.local/share/draconarium/baku-dev-145"
export HOME="$ROOT/home"
export BAKU_PREFIX="$ROOT/baku-dev"
export BAKU_RUNTIME_DIR="$ROOT/runtime-dev"
export BAKU_CACHE_DIR="$ROOT/cache"
export BLOOD="$ROOT/blood/bin/blood"
export PATH="$ROOT/bin-dev:$ROOT/blood/bin:$PATH"
mkdir -p "$HOME" "$BAKU_RUNTIME_DIR" "$BAKU_CACHE_DIR" "$ROOT/smoke-run"

blood --version
ba --version
test -d "$BAKU_PREFIX/current/bindings/blood"
```

Crear `"$ROOT/smoke-run/scene.blood"` con este fixture:

```blood
namespace smoke
pub fn run(s: baku.Scene) needs { baku.Baku } fails { baku.BaError } {
    s.box("Smoke", 0.2, 0.2, 0.2)?
    s.add_camera("SmokeCam", baku.camera(50.0).at(0.0,-1.0,0.5).look_at(0.0,0.0,0.0))?
    let film = baku.Film { width: 96, height: 64, samples: 1, device: "CPU" }
    s.render(film, "/tmp/opencode/draco-baku/smoke.png", 0)?
}
```

Y ejecutarlo desde su propio directorio para evitar que el escaneo de módulos
incluya simultáneamente `baku-dev/current` y `baku-dev/versions`:

```sh
cd "$ROOT/smoke-run"
ba run scene.blood --root . --device CPU --size 96x64 --spp 1
```

El resultado satisfactorio informa `ok: true`, `engine: "ba-daemon"` y una
cámara en QA. Si falla el arranque, revisa `BAKU_PREFIX`, `BLOOD` y que `--root`
sea el directorio del fixture, no la raíz de instalación.
