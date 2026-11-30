# Especificación de Infraestructura y Despliegue — TrackStore

**Documentos de referencia:** [REQUISITOS_NO_FUNCIONALES.md](REQUISITOS_NO_FUNCIONALES.md) (RNF-03, RNF-04, RNF-06, RNF-09, RNF-12) | [MODELO_DATOS.md](MODELO_DATOS.md)

---

## 1. Arquitectura de despliegue (Decisión 2: aplicación web local cliente-servidor)

```
   Red local del negocio (LAN / Wi-Fi)
 ┌──────────────────────────────────────────────────────────────────┐
 │  PC caja 1 ─┐                                                    │
 │  PC caja 2 ─┼── navegador ──► http://IP-SERVIDOR:8000            │
 │  Tablet alm.┘                     │                              │
 │                     ┌─────────────▼──────────────────────────┐   │
 │                     │ Servidor TrackStore (Docker)           │   │
 │                     │  ┌──────────────┐   ┌────────────────┐ │   │
 │                     │  │ app          │──►│ db             │ │   │
 │                     │  │ FastAPI +    │   │ PostgreSQL 16  │ │   │
 │                     │  │ frontend     │   │ volumen        │ │   │
 │                     │  │ (uvicorn x2) │   │ datos_postgres │ │   │
 │                     │  └──────────────┘   └────────────────┘ │   │
 │                     └────────────────────────────────────────┘   │
 └──────────────────────────────────────────────────────────────────┘
```

| Componente | Tecnología | Detalle |
| :--- | :--- | :--- |
| `db` | PostgreSQL 16 (imagen oficial) | No se publica fuera de Docker. Zona horaria `America/Lima`. |
| `app` | Python 3.12 + FastAPI + SQLAlchemy 2 + psycopg 3 | Sirve la API (`/api/...`) y el frontend estático (`/`). Corre como usuario sin privilegios (uid 1001). |
| Clientes | Chrome, Edge o Firefox actuales | Sin plugins (RNF-06). Lector de código de barras USB HID. |

## 2. Requisitos del servidor

- Windows 10/11, macOS (Intel o Apple Silicon) o Linux (Ubuntu Server 22.04+), con **Docker Desktop** o Docker Engine + Compose v2.
- Mínimo 2 núcleos, 4 GB de RAM y 10 GB libres. Con SSD se cumple holgadamente RNF-01 (< 200 ms).
- IP fija en la red local (reservada en el router) para que las cajas siempre encuentren el servidor.

## 3. Puesta en marcha

```bash
cd TrackStore
cp .env.example .env          # editar y CAMBIAR todas las contraseñas
docker compose up -d --build  # primera vez: crea la BD, el usuario de mínimo privilegio y los datos iniciales
docker compose ps             # ambos servicios deben figurar como "healthy"
```

- En el servidor: `http://localhost:8000`.
- Desde otra PC o tablet: `http://IP-DEL-SERVIDOR:8000` (en macOS la IP se ve en *Ajustes del Sistema → Red*; en Windows con `ipconfig`).
- Si el firewall lo pregunta, permita conexiones entrantes al puerto 8000 **solo en redes privadas**.
- Documentación interactiva de la API: `http://localhost:8000/api/docs`.

### Inicialización de la base de datos
El servicio `db` se construye desde `database/Dockerfile` (PostgreSQL 16 con los scripts incorporados, para no depender de los permisos de archivos del equipo anfitrión). Al crearse el volumen `datos_postgres` por primera vez, PostgreSQL ejecuta en orden:

1. `database/schema.sql` — tablas, restricciones, índices y disparadores de auditoría inmutable.
2. `database/permisos.sh` — crea el rol `trackstore_app` **sin** privilegios de administración y **sin** `DELETE` en ninguna tabla (RNF-09, RNF-10).
3. `database/seed.sql` — roles, usuarios de demostración, serie `TCK`, cajas, categorías, productos y lotes de ejemplo.

> Para reiniciar desde cero (¡borra todos los datos!): `docker compose down -v && docker compose up -d`.

### Usuarios de demostración
Contraseña de todos: `TrackStore2026!` — cámbiela en **Mi perfil** antes de operar.

| Usuario | Rol |
| :--- | :--- |
| `admin` | Administrador |
| `almacen1` | Almacenero |
| `cajero1`, `cajero2` | Cajero |

## 4. Variables de entorno (`.env`)

| Variable | Uso | Valor por defecto |
| :--- | :--- | :--- |
| `DB_ADMIN_USER` / `DB_ADMIN_PASSWORD` | Superusuario de PostgreSQL (solo para administración) | `trackstore_admin` / `cambia_esta_clave_admin` |
| `APP_DB_PASSWORD` | Contraseña del rol `trackstore_app` que usa la aplicación | `cambia_esta_clave_app` |
| `PUERTO` | Puerto publicado en la red local | `8000` |
| `NOMBRE_NEGOCIO`, `RUC_NEGOCIO`, `DIRECCION_NEGOCIO` | Cabecera del ticket | `TrackStore` |
| `TASA_IGV` | Tasa total de IGV + IPM (se congela en cada venta) | `0.18` |
| `COOKIE_SEGURA` | `true` solo si se publica detrás de HTTPS | `false` |

> Las contraseñas de la base de datos se aplican **solo al crear el volumen**. Si las cambia después, debe cambiarlas también dentro de PostgreSQL (`ALTER ROLE`).

## 5. Respaldo y restauración (RNF-04)

- **Desde la aplicación:** *Dashboard → Descargar respaldo de BD* genera un `pg_dump` en caliente (sin detener ventas) y lo descarga al navegador. Queda registrado en la auditoría.
- **Desde la terminal del servidor:**
  ```bash
  docker compose exec db pg_dump -U trackstore_admin -d trackstore > respaldo_$(date +%F).sql
  ```
- **Restaurar en un entorno de pruebas:**
  ```bash
  docker compose exec -T db psql -U trackstore_admin -d postgres -c "CREATE DATABASE trackstore_prueba"
  docker compose exec -T db psql -U trackstore_admin -d trackstore_prueba < respaldo.sql
  ```
- Recomendación: un respaldo diario copiado fuera del servidor (USB o nube del negocio).

## 6. Actualización de la aplicación

```bash
docker compose up -d --build app   # reconstruye solo la app; los datos del volumen se conservan
```

Los cambios de esquema futuros deben entregarse como scripts de migración en `database/` y aplicarse con `psql` (el `schema.sql` solo corre en una base vacía).

## 7. Ejecución sin Docker (desarrollo)

```bash
# 1) PostgreSQL 14+ instalado (macOS: brew install postgresql@16)
createdb trackstore
psql -d trackstore -f database/schema.sql
POSTGRES_USER=$USER POSTGRES_DB=trackstore APP_DB_PASSWORD=clave_dev bash database/permisos.sh
psql -d trackstore -f database/seed.sql

# 2) Backend
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
export DATABASE_URL="postgresql+psycopg://trackstore_app:clave_dev@localhost:5432/trackstore"
uvicorn app.main:app --reload --port 8000

# 3) Prueba integral (en otra terminal, con la BD recién sembrada)
BASE_URL=http://localhost:8000 python tests/prueba_integral.py
```

## 8. Seguridad operativa

- Cambie las contraseñas de `.env` y de los usuarios de demostración.
- No publique el puerto 8000 en internet. Para acceso remoto use una VPN.
- Si se requiere HTTPS en la LAN, coloque un proxy inverso (Caddy o Nginx) delante de `app` y defina `COOKIE_SEGURA=true`.
- Cabeceras activas: `Content-Security-Policy` estricta (solo scripts propios), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, cookie de sesión `HttpOnly` + `SameSite=Strict`.
