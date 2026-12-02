# REGISTRO_DEFECTOS — Defectos encontrados en TrackStore

Severidad: **Crítica** (detiene el sistema o pierde datos), **Alta** (un proceso principal no funciona), **Media** (funciona con error o riesgo), **Baja** (detalle sin impacto en los datos).

| ID | Descripción del defecto | Severidad | Corrección aplicada | Estado |
| --- | --- | --- | --- | --- |
| DEF-01 | Registrar una venta devolvía error 500: PostgreSQL no permite `FOR UPDATE` sobre el lado opcional de un `LEFT JOIN` que generaba la carga automática de relaciones. | Alta | Relaciones con `innerjoin=True`, bloqueo explícito `with_for_update(of=Lote)` y `populate_existing` para releer el lote bloqueado. Cubierto por F-11 y F-19. | Corregido |
| DEF-02 | El script de despliegue en AWS no encontraba la imagen de Ubuntu 24.04 (la búsqueda por nombre devolvía 0 resultados) y no creaba la instancia. | Alta | Se obtiene la AMI desde el parámetro público de SSM de Canonical. | Corregido |
| DEF-03 | `docker-compose.yml` tenía contraseñas de base de datos por defecto escritas en el código, y la contraseña de demostración aparecía en `seed.sql`, la prueba integral, `mock-api/pruebas.http` e `iniciar_trackstore.command`. | Media | Las variables se exigen desde `.env` (`${VAR:?}`); `seed.sql` solo guarda hashes; las pruebas y `pruebas.http` leen `TS_CLAVE_DEMO`. | Corregido |
| DEF-04 | Al abrir la página sin sesión, la consulta `GET /api/sesion/yo` respondía 401 y el navegador lo mostraba como error en la consola. | Baja | Cookie de marca `trackstore_activa` (sin datos sensibles): sin ella el frontend muestra el inicio de sesión sin consultar al servidor. | Corregido |
| DEF-05 | El respaldo fallaba cuando `DATABASE_URL` usaba un socket Unix (`?host=/ruta`), porque `pg_dump` intentaba `localhost:5432`. | Baja | `pg_dump` toma el host y el puerto también de los parámetros de la URL. | Corregido |
| DEF-06 | La lista de cajas salía vacía cuando ninguna tenía turno abierto (carga de relaciones con `INNER JOIN` dentro de un `LEFT JOIN`). | Media | Consulta separada para los turnos abiertos. | Corregido |
| DEF-07 | Algunas validaciones de entrada lanzaban error 500 en lugar de 422 (`model_post_init` de Pydantic). | Media | Reemplazado por `model_validator(mode="after")`. | Corregido |
| DEF-08 | La búsqueda de clientes exigía el número de documento completo. | Baja | Búsqueda por prefijo del documento. | Corregido |
| DEF-09 | La auditoría borraba el dato «se restableció la contraseña» porque el filtro de secretos eliminaba toda clave que contenía «contrasena». | Baja | La clave se renombró a `credencial_restablecida`. | Corregido |
| DEF-10 | Los avisos de una sesión seguían visibles en la pantalla de inicio de sesión de la siguiente. | Baja | Se limpian al mostrar el inicio de sesión. | Corregido |

**Defectos abiertos:** ninguno crítico, alto, medio ni bajo.
