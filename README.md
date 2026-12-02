# TrackStore — Sistema Integral de Gestión de Inventario, Trazabilidad por Lotes y Punto de Venta (POS)

Sistema web transaccional desarrollado para resolver la gestión desestructurada de inventarios, optimizar la rotación de mercadería mediante el criterio **FEFO (First Expired, First Out)**, evitar sobreventas concurrentes y asegurar la trazabilidad y auditoría completa de operaciones comerciales y de almacén.

---

## 📌 Descripción del Proyecto

TrackStore nace para sustituir el control manual en hojas de cálculo compartidas por una solución robusta con base de datos relacional y soporte transaccional (ACID). El sistema centraliza la recepción de artículos por lote con fecha de caducidad, automatiza la selección del lote más próximo a vencer al momento de la venta en el punto de cobro (POS), emite comprobantes tipo ticket y gestiona el arqueo de caja y mermas.

### Módulos Principales
- **Gestión de Accesos y Seguridad (RBAC):** Roles predefinidos (`Administrador`, `Almacenero`, `Cajero`) con validación obligatoria en servidor, contraseñas hasheadas (`bcrypt`/`Argon2id`), cierre de sesión por inactividad y bloqueo ante fuerza bruta.
- **Catálogo Maestro de Productos:** Código de barras escaneable (USB HID), SKU único, categorización, precios en soles con IGV incluido y umbrales de stock mínimo.
- **Clientes:** Registro opcional (DNI, RUC, CE, pasaporte); se permite la venta anónima.
- **Recepción y Control de Lotes (Entradas):** Registro de partidas con código de lote, costo de adquisición, cantidad física y fecha de vencimiento.
- **Punto de Venta (POS) y Despacho FEFO:** Sugerencia automática de lote más próximo a caducar con opción de cambio manual (con partición automática), validación de stock y cobro rápido.
- **Anulación de Ventas:** Exclusiva del Administrador, hasta 10 días después de la emisión, con reintegro del stock a sus lotes originales.
- **Control de Caja y Turnos (Arqueo):** Apertura de turno con fondo inicial, registro de cobros multimodales y cierre con arqueo ciego y cálculo de diferencias.
- **Mermas y Ajustes:** Baja documentada de artículos deteriorados o expirados con imputación contable a pérdidas (exclusivo Administrador).
- **Auditoría Forense Inmutable:** Registro automático append-only de eventos críticos del sistema (sin almacenar secretos).

---

## ⚡ Puesta en marcha rápida (Docker)

**En Mac, con doble clic:** `iniciar_trackstore.command` enciende Docker Desktop, crea `.env` con contraseñas aleatorias de base de datos (solo la primera vez), levanta los contenedores y abre el navegador; `detener_trackstore.command` lo detiene conservando los datos. El progreso queda en `_inicio.log`.

**En AWS (AWS Academy Learner Lab):** con el lab iniciado, en su terminal:
`curl -fsSL https://raw.githubusercontent.com/hebexort771/TrackStore/main/deploy/aws/desplegar.sh | bash` — guía completa (incluye dominio gratuito y HTTPS con `docker-compose.https.yml`) en [`docs/DESPLIEGUE_AWS.md`](docs/DESPLIEGUE_AWS.md).

**Manual (cualquier sistema):**

Requisito: **Docker Desktop** (macOS/Windows) o Docker Engine + Compose (Linux).

```bash
cd TrackStore
cp .env.example .env            # cambie las contraseñas
docker compose up -d --build    # la primera vez tarda unos minutos
```

Abra **http://localhost:8000** (desde otra PC o tablet de la red: `http://IP-DEL-SERVIDOR:8000`).

**Usuarios de prueba por rol** (creados por `database/seed.sql`):

| Usuario | Rol | Qué puede hacer |
| :--- | :--- | :--- |
| `admin` | Administrador | Todo: usuarios, anulaciones, mermas, auditoría, dashboard y respaldos |
| `almacen1` | Almacenero | Catálogo, categorías y recepción de lotes |
| `cajero1`, `cajero2` | Cajero | Turnos de caja, punto de venta, cobros y clientes |

> La contraseña de demostración de la base local es `TrackStore2026!`: no es una contraseña real y solo existe en `seed.sql` (guardada como hash bcrypt). En el servidor de AWS las contraseñas se generan al azar durante el despliegue y no se publican. Cámbielas en **Mi perfil** antes de usar el sistema en un negocio. Detalles de red, respaldos, ejecución sin Docker y seguridad: [`docs/INFRAESTRUCTURA.md`](docs/INFRAESTRUCTURA.md).

### Instalación paso a paso sin Docker

**Requisitos previos:** Git, Python 3.12, PostgreSQL 16 (con `psql`) y un navegador moderno (Chrome, Edge o Firefox).

1. **Obtener el código**
   ```bash
   git clone https://github.com/hebexort771/TrackStore.git
   cd TrackStore
   ```
2. **Crear la base de datos** (como superusuario de PostgreSQL; en Windows, desde *SQL Shell* o Git Bash)
   ```bash
   createdb -U postgres trackstore
   psql -U postgres -d trackstore -f database/schema.sql
   POSTGRES_USER=postgres POSTGRES_DB=trackstore APP_DB_PASSWORD='<elija una clave>' bash database/permisos.sh
   psql -U postgres -d trackstore -f database/seed.sql
   ```
   `permisos.sh` crea el usuario `trackstore_app` con mínimo privilegio (sin DELETE); la aplicación siempre se conecta con él.
3. **Ejecutar el backend**
   ```bash
   cd backend
   python -m venv .venv && source .venv/bin/activate     # Windows: .venv\Scripts\activate
   pip install -r requirements.txt
   export DATABASE_URL='postgresql+psycopg://trackstore_app:<la clave del paso 2>@localhost:5432/trackstore'
   uvicorn app.main:app --host 0.0.0.0 --port 8000
   ```
4. **Abrir el frontend:** el mismo backend sirve la carpeta `frontend/`; abra **http://localhost:8000**. La API queda en `/api` y su documentación interactiva en `/api/docs`.
5. **Ejecutar las pruebas** (con el backend en marcha y la base recién sembrada, en otra terminal dentro de `backend/`)
   ```bash
   export TS_CLAVE_DEMO='TrackStore2026!'
   python tests/prueba_integral.py      # 39 verificaciones funcionales
   python tests/prueba_seguridad.py     # 7 pruebas de seguridad
   pip-audit -r requirements.txt        # vulnerabilidades de dependencias
   ```
   Resultados y tablas de pruebas en [`docs/PRUEBAS.md`](docs/PRUEBAS.md); validación final en [`docs/INFORME_VALIDACION.md`](docs/INFORME_VALIDACION.md).

**Venta rápida en el POS:** abrir turno → escanear (`Enter`) → `F2` cobrar → `Enter` → ticket. Atajos completos en [`docs/DISENO_FRONTEND.md`](docs/DISENO_FRONTEND.md).

---

## 📁 Estructura del Repositorio

```text
TrackStore/
├── docs/                               # Especificaciones y documentos de diseño
│   ├── ANALISIS_PROYECTO.md            # Problemática, actores, procesos y decisiones
│   ├── REQUISITOS_FUNCIONALES.md       # RF-01..RF-18 con reglas de negocio (RN)
│   ├── REQUISITOS_NO_FUNCIONALES.md    # RNF-01..RNF-12 y matriz RBAC de endpoints
│   ├── MODELO_DATOS.md                 # Modelo conceptual/lógico, diccionario y 3FN
│   ├── REGISTRO_CAMBIOS.md             # Historial de decisiones y cambios de diseño
│   ├── INFRAESTRUCTURA.md              # Despliegue, red local, respaldos y seguridad
│   ├── DISENO_FRONTEND.md              # Arquitectura de interfaz, vistas y atajos POS
│   ├── DESPLIEGUE_AWS.md               # Despliegue en AWS Academy (EC2 + Docker)
│   ├── API_CONTRATO.md                 # Contrato de los 44 endpoints de la API
│   ├── PRUEBAS.md                      # Tablas de pruebas funcionales, de seguridad y no funcionales
│   ├── REGISTRO_DEFECTOS.md            # Defectos encontrados y su corrección
│   └── INFORME_VALIDACION.md           # Validación final de requisitos
├── database/
│   ├── schema.sql                      # DDL PostgreSQL: tablas, restricciones, índices, triggers
│   ├── permisos.sh                     # Rol de la app con mínimo privilegio (sin DELETE)
│   └── seed.sql                        # Roles, usuarios demo, cajas, catálogo y lotes de ejemplo
├── backend/                            # API REST en Python (FastAPI + SQLAlchemy 2)
│   ├── app/
│   │   ├── main.py                     # Aplicación, cabeceras de seguridad, manejo de errores
│   │   ├── config.py · db.py           # Configuración por entorno y conexión
│   │   ├── modelos.py                  # ORM (capa de persistencia)
│   │   ├── esquemas.py                 # Validación de entradas (Pydantic)
│   │   ├── seguridad.py                # bcrypt, sesiones, bloqueo, RBAC
│   │   ├── auditoria.py                # Bitácora append-only sin secretos
│   │   ├── servicios/                  # Lógica de negocio: ventas FEFO, caja, inventario…
│   │   └── rutas/endpoints.py          # Endpoints /api (capa de presentación)
│   ├── tests/prueba_integral.py        # Prueba de punta a punta (FEFO, concurrencia, RBAC…)
│   ├── tests/prueba_seguridad.py       # Siete pruebas de seguridad
│   ├── requirements.txt
│   └── Dockerfile
├── frontend/                           # SPA sin dependencias (HTML, CSS, JS)
│   ├── index.html
│   ├── css/estilos.css
│   └── js/ (nucleo, pos, inventario, administracion, app)
├── mock-api/pruebas.http               # Peticiones de ejemplo para REST Client (API real)
├── deploy/aws/desplegar.sh             # Despliegue automático en AWS Academy
├── docker-compose.yml                  # Servicios db (PostgreSQL 16) + app
├── .env.example                        # Variables de entorno a copiar como .env
├── TrackStore_Documento_Proyecto.txt   # Documento original de definición y alcance
├── TrackStore_Requisitos_Seguridad.txt # Documento original de requisitos y seguridad
├── AGENTS.md                           # Directrices y reglas para agentes de IA (Vibe Coding)
└── README.md
```

---

## 🛠️ Pila Tecnológica

- **Backend:** Python 3.12, FastAPI, SQLAlchemy 2 (ORM, consultas parametrizadas), psycopg 3, Uvicorn.
- **Base de datos:** PostgreSQL 16 (ACID, `SELECT ... FOR UPDATE`, índices únicos parciales, FK compuestas, disparadores). SQLite descartado (RNF-12).
- **Frontend:** HTML5, CSS3 y JavaScript sin frameworks ni CDN (funciona sin internet en la LAN).
- **Seguridad:** `bcrypt` coste 12, sesiones del lado servidor con cookie `HttpOnly`/`SameSite=Strict`, CSP estricta, RBAC en cada endpoint.
- **Moneda y zona horaria:** Soles (PEN) con `NUMERIC(12,2)` y `Decimal`; `TIMESTAMPTZ` en `America/Lima`.
- **Periféricos:** Lectores de código de barras USB HID e impresoras térmicas de 80 mm.
- **Despliegue:** Docker Compose (servidor único en la red local) y en la nube en AWS EC2 con Caddy y HTTPS: https://trackstore.duckdns.org (con el lab de AWS Academy encendido).

---

## 🚀 Estado de Avance

- [x] Análisis del problema y especificación de procesos transaccionales.
- [x] Especificación formal de Requisitos Funcionales y No Funcionales.
- [x] Diseño del Modelo de Datos Conceptual y Lógico (14 entidades + `sesion`, 3FN, Mermaid).
- [x] Resolución de preguntas de negocio (venta anónima, IGV incluido, anulación ≤ 10 días, soles, partición manual de lotes).
- [x] Implementación de la capa física de base de datos (`schema.sql`, `permisos.sh`, `seed.sql`).
- [x] API REST backend con validación RBAC en servidor (RF-01 a RF-18).
- [x] Interfaz web: POS operable con teclado y escáner, y vistas administrativas.
- [x] Prueba integral automatizada: FEFO, partición manual, venta concurrente de la última unidad, folios sin saltos, arqueo ciego, anulación ≤ 10 días, mermas, bloqueo por fuerza bruta y auditoría sin secretos.
- [x] Pruebas de carga con 100 000 productos (RNF-01) y siete pruebas de seguridad automatizadas (RNF-09).
- [x] Depuración final, informe de validación y versión `v1.0`.
- [ ] Verificación en Windows, Edge y Firefox (RNF-06) e impresión en una térmica física (RF-10).

---

## 🤖 Uso de la IA en el proyecto

TrackStore se desarrolló con asistencia de IA siguiendo `AGENTS.md`. El equipo definió el problema y las reglas de negocio (venta anónima, precios con IGV incluido, anulación hasta 10 días, solo soles y partición manual de lotes), aprobó las propuestas marcadas como *Propuesta IA* y revisó y probó el resultado.

**¿En qué tareas la IA fue más útil y en cuáles cometió más errores?**
Fue más útil para convertir los requisitos en el esquema SQL con sus restricciones, generar la API por capas y el frontend, escribir las pruebas automatizadas y preparar el despliegue con Docker, AWS y HTTPS. Cometió más errores en detalles finos de las librerías y del entorno: el bloqueo `FOR UPDATE` con las relaciones de SQLAlchemy (DEF-01), validaciones de Pydantic (DEF-07), consultas con joins (DEF-06), el nombre de la imagen de Ubuntu en AWS (DEF-02) y valores por defecto inseguros, como contraseñas de ejemplo en `docker-compose.yml` (DEF-03).

**¿Qué documentos o reglas de AGENTS.md mejoraron más el código generado?**
Las reglas de integridad transaccional (bloqueo pesimista en orden ascendente de `id`, stock nunca negativo, lote vendible solo con fecha posterior a hoy), la prohibición de usar `float` para dinero, la validación del rol en el servidor y la eliminación lógica. Los códigos RF y RN de `REQUISITOS_FUNCIONALES.md` permitieron que cada prueba citara la regla que verifica, y la etiqueta *Propuesta IA* obligó a pedir aprobación antes de agregar entidades nuevas (categorías, cajas y el motor PostgreSQL).

**¿Qué defecto importante detectó el equipo en el código generado por la IA?**
DEF-01: el código generado hacía fallar cualquier venta con error 500, porque PostgreSQL no permite `FOR UPDATE` sobre un `LEFT JOIN` que SQLAlchemy creaba solo. Lo detectó la prueba integral antes de llegar a la interfaz y se corrigió bloqueando explícitamente la tabla de lotes. En la depuración final también se encontraron contraseñas por defecto escritas en la configuración (DEF-03).

**¿Qué haría distinto en un próximo proyecto desarrollado con IA?**
Escribir el contrato de API y las pruebas de seguridad desde la primera etapa y pedir a la IA que las ejecute después de cada cambio; revisar con criterio de seguridad cada valor por defecto que proponga; hacer commits pequeños desde el primer día; y probar en Windows y en varios navegadores desde el inicio, no al final.

