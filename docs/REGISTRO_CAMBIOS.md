# Registro de Cambios — Documentación TrackStore

Historial de decisiones de negocio, correcciones y propuestas incorporadas a la especificación. Cada entrada indica su **origen**:

- **Decisión del negocio:** confirmada por el equipo.
- **Corrección:** elimina una contradicción entre documentos existentes o con los `.txt` de origen.
- **Propuesta IA:** mejora técnica sugerida por un agente; requiere aprobación final del equipo.

---

## 2026-11-17 — Consolidación de la especificación

### Decisiones del negocio (Decisiones 5 a 9 de `ANALISIS_PROYECTO.md`)

| # | Decisión | Documentos afectados |
| :-: | :--- | :--- |
| 5 | Se permite la **venta anónima** (cliente opcional). Se elimina `SIN_DOCUMENTO`. | RF (RN-10.4, RF-16), Modelo (`venta`, `cliente`) |
| 6 | El precio del catálogo **incluye IGV**; el impuesto se desglosa del total. | RF (RN-00.2, RN-10.3), Modelo (`producto`, `venta.tasa_impuesto`) |
| 7 | Las ventas se pueden anular **hasta 10 días** después de su emisión. | RF (RN-12.4), Modelo (`venta.fecha_hora_anulacion`) |
| 8 | Moneda única: **soles (PEN)**. | RF (RN-00.1, RN-11.4), RNF-12 |
| 9 | Se permite la **partición** cuando el lote elegido manualmente no alcanza. | RF (RN-08.2) |

### Correcciones

| Cambio | Detalle |
| :--- | :--- |
| Numeración de RF unificada | `ANALISIS_PROYECTO.md` usaba otra numeración (RF-06 = FEFO, RF-08 = Caja). Ahora todos siguen `REQUISITOS_FUNCIONALES.md` (RF-06 = Caja, RF-07 = FEFO, RF-08 = Selección manual). |
| Endpoints en español | La matriz RBAC usaba rutas en inglés (`/products`, `/sales`…), contrario a `AGENTS.md`. Se reescribieron en español y `snake_case`. |
| Sin `DELETE` de usuarios | Se reemplazó `DELETE /users` por `PATCH /usuarios/{id}/estado` (baja lógica). |
| Selección manual de lote | La Decisión 3 mencionaba al almacenero, que no opera el POS. Queda para Cajero y Administrador. |
| Stock consolidado | RN-05.3 mencionaba un "stock consolidado del producto" inexistente en el modelo. Ahora se define como suma calculada (RN-00.5). |
| Lote vendible | Se fija que un lote que vence hoy **no** es vendible (RN-00.4), en línea con RN-03 de `TrackStore_Requisitos_Seguridad.txt` y el semáforo rojo. |
| Unicidad de `codigo_lote` | Pasa a ser única compuesta (`producto_id`, `codigo_lote`). |
| Un turno abierto por caja | Además de por usuario (RN-06.4). |
| Nombres de auditoría | `ANALISIS_PROYECTO.md` usaba `timestamp`, `user_id`, `action`…; ahora coinciden con la entidad `auditoria`. |
| Enlaces rotos | Se reemplazaron rutas `file:///c:/Users/Fanatic/...` por enlaces relativos. |
| Requisitos de origen omitidos | Se incorporaron desde los `.txt`: cierre de sesión a los 15 min (RN-01.3), usuario de BD sin privilegios de administración (RNF-09), arquitectura por capas (RNF-11), margen bruto y productos estancados en el dashboard (RF-15). |
| Gestión de clientes sin RF | El Proceso Transaccional 1 no tenía RF: se crea RF-16 (Administrador, Cajero). |

### Propuestas IA (pendientes de aprobación final)

| Propuesta | Motivo |
| :--- | :--- |
| Motor **PostgreSQL** único (RNF-12) | SQLite no soporta `SELECT ... FOR UPDATE`, exigido por `AGENTS.md`. |
| Atributos `fecha_hora_*` (`TIMESTAMPTZ`) en lugar de pares `fecha_*` + `hora_*` | Simplifica orden, filtros y el cálculo del plazo de 10 días. |
| Entidad `serie_comprobante` | Folios correlativos **sin saltos** (una secuencia del motor deja huecos tras un `ROLLBACK`). |
| `venta.tasa_impuesto` | Congela la tasa del IGV usada en cada venta. |
| FK compuestas en `detalle_venta`, `merma` y `venta` | Impiden inconsistencias en los atributos redundantes `producto_id` y `usuario_id`. |
| `lote.estado_activo` como bloqueo manual | Ya no cambia al agotarse; la disponibilidad se deriva de la regla de lote vendible. |
| Bloqueo por 5 intentos fallidos durante 15 min (RN-01.4) | Protección contra fuerza bruta; agrega `usuario.intentos_fallidos` y `usuario.bloqueado_hasta`. |
| Bloqueo de lotes en orden ascendente de `id` (RN-09.2) | Evita interbloqueos entre ventas concurrentes. |
| Anulación posterior al cierre no modifica el arqueo (RN-12.5) | Preserva el acta de arqueo como documento histórico. |
| RF-17 (categorías) y RF-18 (cajas) | Mantenimiento de entidades que ya eran Propuesta IA en el modelo. |
| `NUMERIC(12,2)` / `Decimal` obligatorio para dinero | Evita errores de redondeo de coma flotante. |

### Preguntas que siguen abiertas
Ver `MODELO_DATOS.md`, sección 6.4: reembolso de anulaciones posteriores al cierre, ubicaciones de almacén y aprobación de los parámetros de bloqueo.

---

## 2026-11-17 — Implementación completa (v1.0)

Se implementaron la base de datos, el backend y el frontend según esta especificación. Las tres preguntas que seguían abiertas se resolvieron **con los valores propuestos**, por indicación del equipo de avanzar sin más consultas:

| Pregunta (MODELO_DATOS §6.4) | Valor aplicado |
| :--- | :--- |
| Dinero de anulaciones posteriores al cierre | Solo se reporta en el dashboard ("Anulaciones posteriores al cierre") para conciliación manual (RN-12.5). |
| Ubicaciones de almacén | Fuera del alcance de la v1.0. |
| Parámetros de bloqueo | 5 intentos fallidos → 15 minutos de bloqueo (configurable por variables de entorno). |

### Cambios técnicos introducidos en la implementación

| Cambio | Origen | Detalle |
| :--- | :--- | :--- |
| Entidad `sesion` | Propuesta IA | Sesiones del lado servidor con hash SHA-256 del token (MODELO_DATOS §2.15). |
| Prefijo `/api` | Propuesta IA | Todas las rutas de la matriz RBAC se publican bajo `/api`; `/` sirve el frontend. |
| Rol de BD `trackstore_app` | RNF-09 | Sin `DELETE`, `TRUNCATE` ni `UPDATE` sobre `auditoria`; creado por `database/permisos.sh`. |
| Búsqueda de clientes por prefijo de documento | Propuesta IA | En el POS basta escribir los primeros dígitos del DNI/RUC. |
| Mensaje de login único | RF-01 | "Credenciales inválidas o cuenta bloqueada temporalmente" para no revelar si la cuenta existe. |
| Restablecer contraseña o cambiar rol cierra sesiones | Propuesta IA | El cambio aplica de inmediato. |
| Multiplicador en el escáner (`3*código`) | Propuesta IA | Agrega varias unidades de una vez desde el teclado. |
| Docker Compose | Propuesta IA | `db` (PostgreSQL 16) + `app` (usuario sin privilegios, 2 procesos); inicialización automática de la BD. |

### Verificación
`backend/tests/prueba_integral.py` (42 comprobaciones) pasó contra la imagen Docker real: FEFO 5+2 entre lotes, partición manual, dos cajas vendiendo a la vez la última unidad (una aceptada y otra rechazada, stock nunca negativo), folios sin saltos aunque una venta falle, IGV incluido (S/ 70.00 = 59.32 + 10.68), pagos mixtos con vuelto, arqueo ciego, anulación con reintegro a los lotes de origen y rechazo pasados 10 días, mermas, RN-02.2, bloqueo por fuerza bruta, 401/403 y auditoría sin contraseñas ni hashes. También se probó el flujo completo del POS en un navegador real.

---

## 2026-11-30 — Publicación en AWS e identidad visual

- **Despliegue en AWS Academy** (`deploy/aws/desplegar.sh`): EC2 Ubuntu 24.04 `t3.small` con IP elástica; ver `docs/DESPLIEGUE_AWS.md`.
- **Dominio y HTTPS** *(Propuesta IA, aprobada)*: `trackstore.duckdns.org` con Caddy y Let's Encrypt (`docker-compose.https.yml`); cookie `Secure` y la IP real del cliente en la auditoría.
- **Rediseño visual** *(Propuesta IA, aprobada)*: identidad "Botella y latón", fuentes Fraunces e IBM Plex incluidas, logo, íconos SVG, login a pantalla dividida y menú agrupado por secciones. No cambia ninguna regla de negocio ni endpoint (ver `docs/DISENO_FRONTEND.md` §6).
- **Escena de acceso y animaciones** *(Propuesta IA, aprobada)*: el login pasa a ser la fachada de la bodega con una cortina metálica que se sube arrastrando, con un clic o con cualquier tecla; fluorescentes que parpadean al encender, panel de vidrio y cierre de cortina al salir. Dentro de la app: indicador de menú deslizante, montos que ruedan, ticket que se imprime y dashboard que cuenta y crece. Sin librerías nuevas y sin cambios en reglas de negocio ni endpoints (ver `docs/DISENO_FRONTEND.md` §7).

## 2026-12-01 — Depuración, versionamiento y entrega final (v1.0)

- **Depuración:** prueba de humo desde una base de datos nueva con los tres roles; se corrigieron DEF-03 (contraseñas por defecto en `docker-compose.yml`, `seed.sql` y la prueba integral), DEF-04 (401 en la consola al abrir la página sin sesión) y DEF-05 (respaldo con socket Unix). Registro completo en `docs/REGISTRO_DEFECTOS.md`.
- **Pruebas:** nueva `backend/tests/prueba_seguridad.py` con siete pruebas de seguridad; mediciones de rendimiento con 100 000 productos y prueba de respaldo y restauración (`docs/PRUEBAS.md`).
- **Documentación:** `docs/API_CONTRATO.md` (44 endpoints), `docs/INFORME_VALIDACION.md` (29 de 30 requisitos cumplidos), README con instalación paso a paso y sección «Uso de la IA en el proyecto», y `AGENTS.md` con las reglas acordadas y los comandos.
- **Versión:** etiqueta `v1.0` en el repositorio.

