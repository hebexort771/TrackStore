# AGENTS.md — Directrices para Agentes de IA (Vibe Coding)

Este documento establece las instrucciones, restricciones y estándares operativos para cualquier agente de Inteligencia Artificial que participe en el análisis, diseño e implementación del proyecto **TrackStore**.

---

## 1. Contexto del Proyecto

**TrackStore** es una aplicación web local cliente-servidor orientada a la gestión de inventarios con trazabilidad por lotes, despacho bajo criterio **FEFO (First Expired, First Out)**, control de punto de venta (POS) y arqueo de turnos de caja.

- **Documentos de referencia obligatoria:** Todos los agentes deben consultar y respetar las especificaciones contenidas en la carpeta `docs/`:
  - `docs/ANALISIS_PROYECTO.md`
  - `docs/REQUISITOS_FUNCIONALES.md`
  - `docs/REQUISITOS_NO_FUNCIONALES.md`
  - `docs/MODELO_DATOS.md`
  - `docs/REGISTRO_CAMBIOS.md` (historial de decisiones y cambios de diseño)
  - `docs/API_CONTRATO.md` (contrato de los endpoints), `docs/PRUEBAS.md` (tablas de pruebas), `docs/REGISTRO_DEFECTOS.md` e `docs/INFORME_VALIDACION.md`
- **Numeración oficial de requisitos:** `docs/REQUISITOS_FUNCIONALES.md` es la fuente única de los códigos `RF-xx` y `RN-xx.y`; `docs/REQUISITOS_NO_FUNCIONALES.md` lo es de los `RNF-xx`.

---

## 2. Reglas de Oro de Arquitectura y Desarrollo

1. **Consulta antes de asumir:**  
   Nunca asumas reglas de negocio críticas, flujos operacionales no especificados o cambios de alcance sin consultar explícitamente al usuario.
2. **Convenciones de Nombres:**  
   - Base de datos y endpoints: Español, minúsculas y `snake_case` (ej. `producto_id`, `fecha_vencimiento`, `detalle_venta`).
   - Código Python: PEP 8 estricto (`snake_case` para variables y funciones, `PascalCase` para clases).
   - Las rutas de la API son las definidas en la matriz RBAC de `docs/REQUISITOS_NO_FUNCIONALES.md` (sección 6). No se crean rutas `DELETE` para entidades de negocio.
   - Excepciones aceptadas por ser términos técnicos estándar: `password_hash`, `username`, `email`.
3. **Seguridad y Credenciales:**  
   - Las contraseñas **jamás** se almacenan en texto plano ni con algoritmos obsoletos (MD5, SHA1).
   - Siempre debe utilizarse `password_hash` derivado mediante `bcrypt` (factor >= 12) o `Argon2id`.
   - Se prohíbe taxativamente escribir contraseñas, hashes, claves de acceso o datos confidenciales en logs o en la tabla de auditoría.
4. **Autorización Estricta en Backend (RBAC):**  
   - La seguridad no depende del frontend. Cada endpoint debe validar el rol (`Administrador`, `Almacenero`, `Cajero`) en el servidor antes de ejecutar cualquier lectura o escritura.
5. **Integridad Transaccional y Lógica FEFO:**  
   - El inventario no admite stock negativo bajo ninguna circunstancia (`stock_actual >= 0`).
   - Las ventas concurrentes deben operar bajo transacciones atómicas (ACID) con bloqueo pesimista a nivel de fila (`SELECT ... FOR UPDATE` o equivalente ORM) para evitar sobreventas.
   - La venta debe precargar por defecto el lote con caducidad más próxima disponible y con fecha vigente (FEFO), admitiendo cambio manual si el usuario lo requiere.
   - Un lote es vendible solo si `estado_activo = true`, `stock_actual > 0` y `fecha_vencimiento` es **posterior** a hoy (RN-00.4).
   - Los lotes se bloquean en orden ascendente de `id` para evitar interbloqueos (RN-09.2).
   - Motor de base de datos: **PostgreSQL** exclusivamente (RNF-12); SQLite no soporta bloqueo pesimista por fila.
6. **Eliminación Lógica:**  
   - Para no vulnerar la integridad referencial histórica de auditoría y ventas pasadas, las entidades clave (`usuario`, `producto`, `categoria`, `cliente`, `caja`) no se eliminan físicamente (`DELETE`); se deshabilitan mediante `estado_activo = false`.
   - Ventas, pagos, mermas, turnos y auditoría tampoco se eliminan: las ventas se anulan (`estado = 'anulada'`) y la auditoría es append-only.
7. **Dinero, Impuestos y Tiempo:**  
   - Moneda única: soles (PEN). Importes con `NUMERIC(12,2)` en base de datos y `decimal.Decimal` en Python; **prohibido** usar `float` para dinero.
   - Los precios del catálogo **incluyen IGV**; el impuesto se desglosa del total con la tasa congelada en la venta (RN-10.3).
   - Marcas de tiempo `TIMESTAMPTZ` generadas en el servidor con zona `America/Lima`.

---

## 3. Estructura de Trabajo por Capas

| Carpeta | Rol y Responsabilidad del Agente |
| :--- | :--- |
| `docs/` | Documentación técnica y especificaciones. Mantener sincronizada con cualquier cambio arquitectónico. |
| `database/` | Modelos relacionales DDL (`schema.sql`) y semillas (`seed.sql`). Solo código estandarizado y reproducible. |
| `backend/` | API REST FastAPI por capas: `rutas/` (presentación), `servicios/` (negocio), `modelos.py` (persistencia). Toda regla de negocio vive en `servicios/` (RNF-11). |
| `mock-api/` | Simulación y validación rápida de contratos de API antes de codificar la persistencia definitiva. |
| `frontend/` | Vistas web responsivas diseñadas ergonómicamente para teclado y lector de código de barras USB HID (tiempo de búsqueda < 200 ms). |

---

## 4. Flujo de Trabajo en Vibe Coding

- **Iterativo y Verificable:** Cada incremento de código debe estar respaldado por un requisito (`RF-xx` o `RNF-xx`).
- **Sin código innecesario:** No agregar librerías externas o dependencias superfluas sin justificación técnica documentada.
- **Transparencia en Propuestas:** Si el agente propone una mejora o entidad no contemplada originalmente, debe marcarla claramente como **"Propuesta IA"** y solicitar confirmación.
- **Trazabilidad de cambios:** Todo cambio en reglas de negocio, modelo de datos o endpoints debe registrarse en `docs/REGISTRO_CAMBIOS.md` y reflejarse en todos los documentos afectados en el mismo incremento.

---

## 5. Reglas acordadas durante el desarrollo

- **Decisiones de negocio del equipo:** se permite la venta anónima (el cliente es opcional); los precios del catálogo incluyen IGV; una venta se puede anular solo hasta 10 días después de emitida y solo por el Administrador; la única moneda es el sol (PEN); el cajero puede elegir manualmente un lote y el saldo se reparte automáticamente en orden FEFO.
- **Secretos:** ninguna contraseña, clave o token se escribe en el código ni en `docker-compose.yml`; se leen de `.env` (que nunca se versiona) o de variables de entorno. Las pruebas leen la contraseña de demostración de `TS_CLAVE_DEMO`.
- **Pruebas obligatorias:** todo cambio en backend debe mantener en verde `backend/tests/prueba_integral.py` y `backend/tests/prueba_seguridad.py`; un requisito nuevo se entrega con su prueba.
- **Defectos:** toda falla se registra en `docs/REGISTRO_DEFECTOS.md` (ID `DEF-xx`, severidad, corrección y estado) antes de corregirla.
- **Contrato de API:** un endpoint nuevo o modificado se refleja en `docs/API_CONTRATO.md` y en la matriz RBAC del mismo incremento.
- **Commits:** mensajes descriptivos con prefijo (`feat:`, `fix:`, `docs:`, `test:`); la versión entregada se marca con una etiqueta (`v1.0`).

## 6. Comandos del proyecto

| Tarea | Comando |
| :--- | :--- |
| Levantar todo con Docker | `docker compose up -d --build` (requiere `.env` copiado de `.env.example`) |
| Crear la base de datos sin Docker | `psql -f database/schema.sql`, `bash database/permisos.sh`, `psql -f database/seed.sql` (pasos completos en el README) |
| Backend + frontend sin Docker | `cd backend && uvicorn app.main:app --port 8000` y abrir http://localhost:8000 |
| Pruebas | `cd backend && python tests/prueba_integral.py && python tests/prueba_seguridad.py` |
| Auditoría de dependencias | `pip-audit -r backend/requirements.txt` |
| Desplegar en AWS | `curl -fsSL https://raw.githubusercontent.com/hebexort771/TrackStore/main/deploy/aws/desplegar.sh \| bash` |

