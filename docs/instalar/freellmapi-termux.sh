#!/data/data/com.termux/files/usr/bin/bash
# Instala FreeLLMAPI dentro de Termux (Android) para usarlo desde Puente Científico.
# Sigue la guía oficial «Android (Termux) installation» de FreeLLMAPI:
#   https://github.com/tashfeenahmed/freellmapi/blob/main/docs/en/install/02-android-termux.md
# Uso (en Termux):
#   curl -fsSLo ~/i.sh https://humanx123.github.io/puente-cientifico/instalar/freellmapi-termux.sh && bash ~/i.sh
# El servidor escucha solo en este teléfono (127.0.0.1:3001). No guarda ni pide claves:
# la cuenta del panel y las claves de los proveedores se configuran desde la app.
set -euo pipefail

DIR="$HOME/freellmapi"
PUERTO=3001
REPO="https://github.com/tashfeenahmed/freellmapi.git"

paso() { printf '\n\033[1;31m==>\033[0m \033[1m%s\033[0m\n' "$1"; }

if [ ! -d /data/data/com.termux/files ]; then
  echo "Este instalador se ejecuta dentro de Termux (Android)."; exit 1
fi

paso "1/5 Actualizando Termux (puede tardar unos minutos)"
export DEBIAN_FRONTEND=noninteractive
OPC=(-y -o Dpkg::Options::=--force-confnew)
pkg update "${OPC[@]}" || { termux-change-repo || true; pkg update "${OPC[@]}"; }
pkg upgrade "${OPC[@]}"

paso "2/5 Instalando Node.js y git"
pkg install "${OPC[@]}" nodejs-lts git
if ! node -e 'require("node:sqlite")' 2>/dev/null; then
  echo "Node $(node --version) no incluye node:sqlite (hace falta 22.13 o superior)."
  echo "Prueba: pkg upgrade -y && pkg install -y nodejs-lts"; exit 1
fi
echo "Node $(node --version)"

paso "3/5 Descargando FreeLLMAPI"
if [ -d "$DIR/.git" ]; then
  git -C "$DIR" pull --ff-only
else
  git clone --depth 1 "$REPO" "$DIR"
fi

paso "4/5 Instalando dependencias (npm)"
cd "$DIR"
npm install --no-audit --no-fund || npm install --no-audit --no-fund

paso "5/5 Preparando el arranque"
# Puente Científico inicia y detiene el servidor con el permiso RUN_COMMAND de Termux.
mkdir -p "$HOME/.termux"
PROP="$HOME/.termux/termux.properties"
touch "$PROP"
if grep -q '^[[:space:]]*allow-external-apps' "$PROP"; then
  sed -i 's/^[[:space:]]*allow-external-apps.*/allow-external-apps = true/' "$PROP"
else
  echo 'allow-external-apps = true' >> "$PROP"
fi
termux-reload-settings 2>/dev/null || true

cat > "$HOME/freellmapi-iniciar.sh" <<EOF
#!/data/data/com.termux/files/usr/bin/bash
# Inicia FreeLLMAPI en segundo plano (solo accesible desde este teléfono).
if curl -s -m 2 -o /dev/null http://127.0.0.1:$PUERTO/api/auth/status; then echo "FreeLLMAPI ya está en marcha."; exit 0; fi
export PATH="/data/data/com.termux/files/usr/bin:\$PATH"
termux-wake-lock 2>/dev/null || true
cd "$DIR/server"
TSX="$DIR/node_modules/tsx/dist/cli.mjs"
[ -f "\$TSX" ] || TSX="$DIR/server/node_modules/tsx/dist/cli.mjs"
HOST=127.0.0.1 PORT=$PUERTO nohup node "\$TSX" src/index.ts > "\$HOME/freellmapi.log" 2>&1 < /dev/null &
echo \$! > "\$HOME/.freellmapi.pid"
for i in \$(seq 1 90); do
  if curl -s -m 2 -o /dev/null http://127.0.0.1:$PUERTO/api/auth/status; then echo "FreeLLMAPI listo en http://127.0.0.1:$PUERTO"; exit 0; fi
  sleep 2
done
echo "FreeLLMAPI no respondió. Registro: ~/freellmapi.log"; tail -n 30 "\$HOME/freellmapi.log"; exit 1
EOF

cat > "$HOME/freellmapi-detener.sh" <<'EOF'
#!/data/data/com.termux/files/usr/bin/bash
export PATH="/data/data/com.termux/files/usr/bin:$PATH"
# Detiene FreeLLMAPI y libera el bloqueo de suspensión.
if [ -f "$HOME/.freellmapi.pid" ]; then kill "$(cat "$HOME/.freellmapi.pid")" 2>/dev/null || true; rm -f "$HOME/.freellmapi.pid"; fi
pkill -f 'src/index.ts' 2>/dev/null || true
termux-wake-unlock 2>/dev/null || true
echo "FreeLLMAPI detenido."
EOF
chmod +x "$HOME/freellmapi-iniciar.sh" "$HOME/freellmapi-detener.sh"

"$HOME/freellmapi-iniciar.sh"

printf '\n\033[1;32mListo.\033[0m Vuelve a Puente Científico → Ajustes → Motor de IA → «En este teléfono» para crear la cuenta y obtener la clave.\n'
printf 'Para que no se detenga con la pantalla apagada, quita la optimización de batería de Termux.\n'
