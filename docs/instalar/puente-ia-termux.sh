#!/usr/bin/env bash
# Puente Científico: tu propio servidor de IA (FreeLLMAPI) en el teléfono, con Termux.
#   curl -fsSL https://humanx123.github.io/puente-cientifico/instalar/puente-ia-termux.sh | bash
# Instala Node y FreeLLMAPI (ya empaquetado, ~4 MB) en ~/.puente-ia y el comando «puente-ia».
# Con «-s -- --botones» además deja que la app Puente Científico abra este servidor con sus botones (ajuste
# allow-external-apps de Termux; Android pide permiso aparte para cada app).
# Código: https://github.com/humanx123/puente-cientifico/tree/feat/app/servidor
SHA256=df47c24828f754020413674b73264ed49dc1b7aff6ea26a7e0fc464856d663f0
SITE="${PUENTE_IA_SITE:-https://humanx123.github.io/puente-cientifico/instalar}"

say() { printf '\033[1;36m▸\033[0m %s\n' "$1"; }
die() { printf '\033[1;31m✖ %s\033[0m\n' "$1" >&2; exit 1; }
node_ok() { command -v node >/dev/null 2>&1 && node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)' 2>/dev/null; }
apt_get() { DEBIAN_FRONTEND=noninteractive apt-get -y -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold "$@" </dev/null; }

main() {
  set -eu
  local base="$HOME/.puente-ia" termux='' bindir wizard=1 was='' buttons='' a
  for a in "$@"; do case "$a" in --sin-asistente) wizard='' ;; --botones) buttons=1 ;; esac; done
  case "${PREFIX:-}" in *com.termux*) termux=1 ;; esac

  if [ -n "$termux" ]; then
    bindir="$PREFIX/bin"
    if [ -n "$buttons" ]; then
      local props="$HOME/.termux/termux.properties"
      mkdir -p "$HOME/.termux"
      touch "$props"
      if ! grep -Eq '^[[:space:]]*allow-external-apps[[:space:]]*=[[:space:]]*true' "$props"; then
        sed -i -E '/^[[:space:]]*allow-external-apps[[:space:]]*=/d' "$props"
        printf '\nallow-external-apps = true\n' >> "$props"
        command -v termux-reload-settings >/dev/null 2>&1 && termux-reload-settings || true
        say "Los botones de Puente Científico ya pueden abrir este servidor."
      fi
    fi
    if ! node_ok; then
      say "Instalando Node (puede tardar unos minutos)…"
      apt_get update || die "Termux no pudo leer sus repositorios. Si lo instalaste de Google Play, usa el de F-Droid. Si no, ejecuta «termux-change-repo» y repite."
      # Un Termux recién instalado debe actualizarse primero: Node nuevo con bibliotecas viejas no arranca.
      apt_get full-upgrade || die "No se pudieron actualizar los paquetes de Termux."
      apt_get install nodejs-lts curl tar coreutils || apt_get install nodejs curl tar coreutils || die "No se pudo instalar Node."
      node_ok || { say "Ese Node es antiguo; instalo el actual…"; apt_get install nodejs || true; }
    fi
  else
    bindir="$HOME/.local/bin"
  fi
  node_ok || die "Hace falta Node 22.13 o más nuevo."

  TMP_PI="$(mktemp -d)"
  trap 'rm -rf "$TMP_PI"' EXIT
  say "Descargando el servidor…"
  curl -fsSL --retry 3 "$SITE/servidor.tgz" -o "$TMP_PI/s.tgz" </dev/null || die "No se pudo descargar. Revisa tu conexión."
  echo "$SHA256  $TMP_PI/s.tgz" | sha256sum -c - >/dev/null 2>&1 || die "La descarga no coincide con su huella. Vuelve a intentarlo en unos minutos."
  mkdir -p "$TMP_PI/app" "$bindir" "$base"
  chmod 700 "$base"
  tar -xzf "$TMP_PI/s.tgz" -C "$TMP_PI/app"

  if [ -f "$base/app/puente-ia.mjs" ] && [ -f "$base/servidor.pid" ]; then
    was=1
    node "$base/app/puente-ia.mjs" detener </dev/null || true
  fi
  rm -rf "$base/app"
  mv "$TMP_PI/app" "$base/app"
  printf '#!%s\nexec node "%s/app/puente-ia.mjs" "$@"\n' "$(command -v sh)" "$base" > "$bindir/puente-ia"
  chmod 755 "$bindir/puente-ia"
  say "Instalado. Comando: puente-ia"

  if [ -z "$wizard" ]; then
    [ -z "$was" ] || "$bindir/puente-ia" iniciar </dev/null
  elif (: </dev/tty) 2>/dev/null; then
    "$bindir/puente-ia" asistente </dev/tty
  else
    "$bindir/puente-ia" iniciar </dev/null
    say "Agrega tus claves con: puente-ia claves"
  fi
}
main "$@"
