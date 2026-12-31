# Recuperar Baku + Blood tras reiniciar el entorno

Instalación local persistente y aislada; no requiere sudo ni modifica `PATH`,
defaults o toolchains globales. La raíz real es:

```text
~/.local/share/draconarium/baku-dev-next
```

Versiones esperadas (verificadas el 2026-12-31):

| Componente | Versión |
|---|---|
| Baku (`ba`, canal dev) | `0.0.0-dev-151 (35e8fd6 2026-12-31)` |
| Blood | `0.0.28 (#de7e0ab5)` en `~/.blood/toolchains/v0.0.28` |

Baku dev-145 (`~/.local/share/draconarium/baku-dev-145`, Blood 0.0.26) exigía
exactamente Blood 0.0.26 y rechazaba 0.0.28; dev-151 compila con 0.0.28 y
queda como instalación **histórica**, solo se conserva hasta que esta
migración esté integrada. Un cuadro de Guardia (f145, 480×270, 4 spp) salió
byte a byte idéntico en dev-145 + Blood 0.0.26 y en dev-151 + Blood 0.0.28.

`/tmp/opencode/draco-baku` fue un enlace simbólico a la raíz antigua; ya no es
necesario. Los archivos de `/tmp` pueden desaparecer al cambiar de sesión;
antes de reinstalar, comprueba primero si la raíz persistente sigue disponible.

## Comprobar una instalación existente

```sh
ROOT="$HOME/.local/share/draconarium/baku-dev-next"
test -x "$ROOT/bin/ba" && "$ROOT/bin/ba" --version
test -d "$ROOT/baku-dev/current/bindings/blood"
test -x "$ROOT/baku-dev/current/bin/ba-daemon"
test -f "$ROOT/baku-dev/current/lib/libba_ffi.so"
test -x "$ROOT/baku-dev/current/lib/cycles/ba-cycles-worker"
test -x "$HOME/.blood/toolchains/v0.0.28/blood" &&
  "$HOME/.blood/toolchains/v0.0.28/blood" --version
```

`ba` busca el compilador en `$BLOOD`, `$BA_BLOOD_BIN` y `PATH`, y comprueba que
sea Blood 0.0.28 (dev-151). Si falta Blood 0.0.28 en `~/.blood`, instálalo con
`blood toolchain install 0.0.28` o con el instalador oficial de Blood en una
raíz propia (`sh blood-install.sh --version 0.0.28 --root "$ROOT/blood"`) y
apunta `BLOOD_DIR` a `"$ROOT/blood/toolchains/v0.0.28"`.

### Evitar la auto-selección del pin del repositorio

Los paquetes del repositorio pinnean Blood `0.0.28`. Con `HOME` privado el
árbol `~/.blood` no es visible, así que usa `BLOOD_TOOLCHAIN=local` y antepone
al `PATH` el directorio con el ejecutable real; `ba` y `blood` deben ser los
que esperas (`--version`) antes de renderizar:

```sh
ROOT="$HOME/.local/share/draconarium/baku-dev-next"
BLOOD_DIR="$HOME/.blood/toolchains/v0.0.28"
export BLOOD_TOOLCHAIN=local
export BLOOD="$BLOOD_DIR/blood"
export PATH="$ROOT/bin:$BLOOD_DIR:$PATH"
```

Los scripts `render.sh` y `reproducir.sh` de `renders/hito-3/baku/v5/entrega/`
hacen esto solos: aceptan `BAKU_ROOT` (por defecto la raíz de arriba) y
`BLOOD_DIR` (por defecto `~/.blood/toolchains/v0.0.28`).

## Instalar si falta la raíz persistente

No ejecutes este bloque si `ROOT` ya existe: el instalador de Baku rechaza un
prefijo no vacío que no reconozca como instalación suya. Si hay una instalación
parcial, inspecciónala y completa manualmente solo los componentes ausentes.

```sh
set -eu
ROOT="$HOME/.local/share/draconarium/baku-dev-next"
test ! -e "$ROOT" && test ! -L "$ROOT" || {
  echo "La raíz ya existe; inspeccionarla antes de instalar: $ROOT" >&2
  exit 1
}
mkdir -p "$ROOT/dl" "$ROOT/home"
chmod 700 "$ROOT"

# Instalador oficial Baku, guardado en un directorio propio y leído antes de
# ejecutarlo. HOME/XDG privados para que no toque ~/.baku ni ~/.config.
curl -fsSL https://anoma.ly/release/baku/cli/stable/install \
  -o "$ROOT/dl/baku-install.sh"
less "$ROOT/dl/baku-install.sh"
HOME="$ROOT/home" XDG_CONFIG_HOME="$ROOT/home/.config" \
XDG_STATE_HOME="$ROOT/home/.local/state" XDG_DATA_HOME="$ROOT/home/.local/share" \
BAKU_CHANNEL=dev \
BAKU_PREFIX="$ROOT/baku-dev" \
BAKU_INSTALL="$ROOT/bin" \
  sh "$ROOT/dl/baku-install.sh"
"$ROOT/bin/ba" --version
```

El instalador de Baku verifica la firma ed25519 del manifiesto del release y el
SHA-256 del archivo. No instales el canal stable para este estudio: no aporta
la ruta `ba run` con bindings Blood requerida aquí. El canal dev sigue
moviéndose: una build posterior podría exigir otra versión de Blood. `ba guide
run` indica cuál exige la instalada (dev-151: 0.0.28); compruébalo antes de
migrar y no pises la raíz existente.

## Ejecutar aislado y probar CPU

Usa estas variables por proceso; no las añadas a perfiles de shell ni a
configuración global. `HOME` propio mantiene también la caché de esta prueba
fuera del home normal. Si ejecutas `ba` sobre un repositorio distinto, usa un
`BLOOD_DB` y `BAKU_RUNTIME_DIR` nuevos por paquete (Blood rechaza reutilizar
un `BLOOD_DB` ligado a otro espacio de trabajo).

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
    s.render(film, "/RUTA/ABSOLUTA/smoke.png", 0)?
}
```

(Sustituye `/RUTA/ABSOLUTA` por un directorio privado, por ejemplo
`ROOT/smoke-run`: el fixture es Blood, no shell.) Y ejecutarlo desde su propio directorio para evitar que el
escaneo de módulos incluya simultáneamente `baku-dev/current` y
`baku-dev/versions`:

```sh
cd "$ROOT/smoke-run"
ba run scene.blood --root . --device CPU --size 96x64 --spp 1
```

El resultado satisfactorio informa `ok: true`, `engine: "ba-daemon"` y una
cámara en QA. Si falla el arranque, revisa `BAKU_PREFIX`, `BLOOD` y que `--root`
sea el directorio del fixture, no la raíz de instalación.
