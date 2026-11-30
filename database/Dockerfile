# TrackStore — PostgreSQL 16 con los scripts de inicialización incorporados.
# Se ejecutan solo la PRIMERA vez (volumen de datos vacío), en orden alfabético.
FROM postgres:16
ENV TZ=America/Lima PGTZ=America/Lima
COPY --chmod=0644 schema.sql  /docker-entrypoint-initdb.d/01_schema.sql
COPY --chmod=0755 permisos.sh /docker-entrypoint-initdb.d/02_permisos.sh
COPY --chmod=0644 seed.sql    /docker-entrypoint-initdb.d/03_seed.sql
