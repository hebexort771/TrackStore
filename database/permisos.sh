#!/bin/bash
# =============================================================================
# TrackStore — Usuario de base de datos de la aplicación (mínimo privilegio)
# RNF-09: la app se conecta SIN privilegios de administración del motor.
# RNF-10: sin UPDATE/DELETE sobre auditoria. Ninguna tabla admite DELETE.
#
# Docker: se ejecuta solo en /docker-entrypoint-initdb.d (después de schema.sql).
# Manual:  POSTGRES_USER=postgres POSTGRES_DB=trackstore \
#          APP_DB_USER=trackstore_app APP_DB_PASSWORD='***' bash database/permisos.sh
# =============================================================================
set -eo pipefail   # sin -u: Docker lo ejecuta con "source" si no es ejecutable

: "${POSTGRES_USER:=postgres}"
: "${POSTGRES_DB:=trackstore}"
: "${APP_DB_USER:=trackstore_app}"
: "${APP_DB_PASSWORD:?Defina APP_DB_PASSWORD}"

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
     -v app_user="$APP_DB_USER" -v app_password="$APP_DB_PASSWORD" -v db_name="$POSTGRES_DB" <<'EOSQL'
CREATE ROLE :"app_user" LOGIN PASSWORD :'app_password'
    NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;

REVOKE ALL ON DATABASE :"db_name" FROM PUBLIC;
GRANT CONNECT, TEMPORARY ON DATABASE :"db_name" TO :"app_user";
GRANT USAGE ON SCHEMA public TO :"app_user";

-- Lectura, alta y modificación; jamás DELETE ni TRUNCATE (eliminación lógica).
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA public TO :"app_user";
-- Auditoría append-only: solo SELECT e INSERT.
REVOKE UPDATE ON auditoria FROM :"app_user";
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO :"app_user";
EOSQL

echo "Usuario de aplicación '$APP_DB_USER' creado con privilegios mínimos."
