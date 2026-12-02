#!/bin/bash
# TrackStore — arranque en un clic (macOS). Doble clic en Finder para iniciar.
cd "$(dirname "$0")" || exit 1
for p in "$HOME/.docker/bin" /usr/local/bin /opt/homebrew/bin /Applications/Docker.app/Contents/Resources/bin; do [ -d "$p" ] && PATH="$p:$PATH"; done
export PATH
LOG="_inicio.log"
exec > >(tee "$LOG") 2>&1
echo "=== TrackStore: inicio $(date) ==="

# 1) Archivo .env con contraseñas aleatorias (solo la primera vez)
if [ ! -f .env ]; then
  cp .env.example .env
  sed -i '' "s/^DB_ADMIN_PASSWORD=.*/DB_ADMIN_PASSWORD=$(openssl rand -hex 16)/" .env
  sed -i '' "s/^APP_DB_PASSWORD=.*/APP_DB_PASSWORD=$(openssl rand -hex 16)/" .env
  chmod 600 .env
  echo "[ok] .env creado con contraseñas aleatorias de base de datos"
else
  echo "[ok] .env ya existe"
fi

# 2) Encender Docker Desktop y esperar al motor
if ! docker info >/dev/null 2>&1; then
  echo "[..] Encendiendo Docker Desktop…"
  open -a Docker
  for i in $(seq 1 90); do docker info >/dev/null 2>&1 && break; sleep 2; done
fi
if ! docker info >/dev/null 2>&1; then
  echo "[ERROR] Docker no respondió en 3 minutos. Abra Docker Desktop, acepte sus avisos y vuelva a ejecutar este archivo."
  echo "=== FIN CON ERROR ==="; exit 1
fi
echo "[ok] Docker activo: $(docker info --format '{{.ServerVersion}}')"

# 3) Construir y levantar
echo "[..] Construyendo e iniciando contenedores (la primera vez tarda unos minutos)…"
if ! docker compose up -d --build; then
  echo "[ERROR] docker compose falló"; docker compose logs --tail=60; echo "=== FIN CON ERROR ==="; exit 1
fi

# 4) Esperar a que la aplicación responda
echo "[..] Esperando a que TrackStore responda…"
for i in $(seq 1 90); do
  curl -fsS http://localhost:${PUERTO:-8000}/api/salud >/dev/null 2>&1 && break; sleep 2
done
if curl -fsS http://localhost:8000/api/salud >/dev/null 2>&1; then
  docker compose ps
  IP=$(ipconfig getifaddr en0 2>/dev/null)
  echo ""
  echo "[LISTO] TrackStore funcionando:"
  echo "        En esta Mac:        http://localhost:8000"
  [ -n "$IP" ] && echo "        Desde otra PC/tablet: http://$IP:8000"
  echo "        Usuarios: admin / cajero1 / almacen1 — contraseña de demostración: ver README"
  open "http://localhost:8000"
  echo "=== FIN OK ==="
else
  echo "[ERROR] La aplicación no respondió."; docker compose ps; docker compose logs --tail=80
  echo "=== FIN CON ERROR ==="; exit 1
fi
