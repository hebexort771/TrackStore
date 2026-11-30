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

| Usuario | Rol | Contraseña inicial |
| :--- | :--- | :--- |
| `admin` | Administrador | `TrackStore2026!` |
| `almacen1` | Almacenero | `TrackStore2026!` |
| `cajero1`, `cajero2` | Cajero | `TrackStore2026!` |

> Cambie las contraseñas en **Mi perfil** antes de usarlo en el negocio. Detalles de red, respaldos, ejecución sin Docker y seguridad: [`docs/INFRAESTRUCTURA.md`](docs/INFRAESTRUCTURA.md).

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
│   └── DESPLIEGUE_AWS.md               # Despliegue en AWS Academy (EC2 + Docker)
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
- **Despliegue:** Docker Compose (servidor único en la red local).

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
- [ ] Pruebas de carga con 100 000 productos (RNF-01) y prueba DAST automatizada (RNF-09).
