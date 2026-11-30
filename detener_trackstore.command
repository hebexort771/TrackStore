#!/bin/bash
# TrackStore — detener (los datos se conservan). Doble clic en Finder.
cd "$(dirname "$0")" || exit 1
for p in "$HOME/.docker/bin" /usr/local/bin /opt/homebrew/bin; do [ -d "$p" ] && PATH="$p:$PATH"; done
docker compose stop && echo "TrackStore detenido. Los datos se conservan. Para volver a iniciarlo use iniciar_trackstore.command"
