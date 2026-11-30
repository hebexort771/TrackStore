# Especificación de Requisitos No Funcionales — TrackStore

**Proyecto:** TrackStore — Sistema Integral de Gestión de Inventario, Trazabilidad por Lotes y Punto de Venta (POS)  
**Documentos de Referencia:** [ANALISIS_PROYECTO.md](ANALISIS_PROYECTO.md) | [REQUISITOS_FUNCIONALES.md](REQUISITOS_FUNCIONALES.md) | [MODELO_DATOS.md](MODELO_DATOS.md) | [TrackStore_Requisitos_Seguridad.txt](../TrackStore_Requisitos_Seguridad.txt)

---

## 1. Requisitos de Rendimiento y Capacidad

### RNF-01: Tiempo de Respuesta en Consultas y Búsqueda por Periféricos
- **Especificación:** El tiempo de respuesta del sistema ante la lectura y búsqueda de un producto mediante lector de código de barras no debe superar los **200 milisegundos** en condiciones normales de red local.
- **Criterio de Verificación:** Medición de latencia de backend mediante pruebas con una base de datos de prueba cargada con más de 100,000 registros indexados en el campo `codigo_barras`.

### RNF-02: Rendimiento en Transacciones de Venta
- **Especificación:** El procesamiento completo de una transacción de venta (cálculo de totales, deducción atómica de inventario de lotes y generación del comprobante) debe completarse en menos de **1.0 segundo**.
- **Criterio de Verificación:** Pruebas de estrés simulando múltiples peticiones de venta concurrentes sin degradación del servicio.

---

## 2. Requisitos de Fiabilidad, Disponibilidad e Integridad

### RNF-03: Cumplimiento de Principios ACID e Integridad Transaccional
- **Especificación:** Todas las operaciones que involucren cambios de stock, pagos y anulación de ventas deben ejecutarse bajo transacciones atómicas que garanticen el estándar ACID (Atomicidad, Consistencia, Aislamiento y Durabilidad).
- **Criterio de Verificación:** Provocar una interrupción forzada o fallo de red durante el proceso de cobro; el sistema debe ejecutar un `ROLLBACK` completo, garantizando que ni el inventario ni el registro de cobros queden en estado inconsistente.
- **Nota técnica:** El bloqueo pesimista exigido por `AGENTS.md` (`SELECT ... FOR UPDATE`) requiere un motor que lo soporte a nivel de fila. Por ello el motor queda fijado en **PostgreSQL** (ver RNF-12).

### RNF-04: Respaldo y Recuperación ante Desastres
- **Especificación:** El sistema debe proveer mecanismos automatizados o utilitarios administrativos para la generación de copias de seguridad (*backups*) completas de la base de datos sin necesidad de detener el servidor web.
- **Criterio de Verificación:** Ejecución de restauración de un backup en un entorno de pruebas, verificando la integridad del 100% de los datos históricos.

---

## 3. Requisitos de Usabilidad y Portabilidad

### RNF-05: Ergonomía y Operación en Punto de Venta
- **Especificación:** La interfaz web de venta POS debe estar diseñada para ser operada íntegramente mediante atajos de teclado y lector de código de barras, minimizando o prescindiendo del uso del ratón/mouse durante la atención rápida en caja.
- **Criterio de Verificación:** Realización de un flujo de venta completo (escaneo de 5 productos, selección de método de pago y confirmación de cobro) utilizando únicamente teclado y escáner.

### RNF-06: Portabilidad y Despliegue en Red Local
- **Especificación:** La arquitectura cliente-servidor web debe permitir que el servidor se ejecute indistintamente sobre sistemas operativos Windows 10/11 o distribuciones Linux (ej. Ubuntu Server), y que los clientes puedan acceder desde cualquier navegador web moderno (Chrome, Edge, Firefox) sin requerir instalación de plugins adicionales.
- **Criterio de Verificación:** Verificación de acceso y correcta renderización de la interfaz desde dos computadoras cliente distintas dentro de la misma subred.

---

## 4. Requisitos de Ciberseguridad y Protección de Datos

### RNF-07: Mecanismos de Autenticación y Criptografía
- **Especificación:**
  - Las contraseñas de los usuarios no deben almacenarse en texto plano bajo ninguna circunstancia.
  - Se debe utilizar un algoritmo de hashing robusto y estándar de la industria (`bcrypt` con factor de coste no menor a 12, o `Argon2id`).
  - Las sesiones activas deben gestionarse mediante identificadores de sesión o tokens criptográficamente seguros con atributos de seguridad (`HttpOnly`, `SameSite=Strict`).
  - Las sesiones expiran en el servidor tras **15 minutos** de inactividad (RN-01.3).
  - *(Propuesta IA)* Bloqueo temporal de 15 minutos tras 5 intentos fallidos consecutivos de inicio de sesión (RN-01.4).
  - El mensaje de error de inicio de sesión es genérico y no revela si falló el usuario o la contraseña.
- **Criterio de Verificación:** Inspección directa de la tabla de usuarios en la base de datos para constatar que todas las contraseñas son cadenas de hash con salt irreversible; y verificación de que el sexto intento fallido consecutivo es rechazado aunque la contraseña sea correcta.

### RNF-08: Autorización Estricta y Verificación en Servidor (Backend)
- **Especificación:**
  - El control de acceso debe implementarse bajo el modelo RBAC (*Role-Based Access Control*).
  - La autorización debe ser verificada obligatoriamente en el servidor en cada endpoint y llamada a la API, no dependiendo de la visibilidad de componentes en la interfaz web.
- **Criterio de Verificación:** Intentar enviar una petición HTTP directa (por ejemplo, una anulación de venta o creación de usuario) utilizando una sesión con rol de Cajero; el servidor debe rechazar la solicitud con un código HTTP `403 Forbidden`.

### RNF-09: Prevención de Vulnerabilidades de Inyección y Seguridad Web
- **Especificación:**
  - Prevención total contra Inyección SQL (SQLi) mediante el uso exclusivo de un ORM (SQLAlchemy) o consultas parametrizadas obligatorias.
  - Sanitización de entradas y escapado de salidas para neutralizar ataques de Cross-Site Scripting (XSS).
  - La aplicación se conecta a la base de datos con un usuario **sin privilegios de administración** del motor (sin `SUPERUSER`, `CREATEDB` ni `DROP`), aplicando el principio de mínimo privilegio (fuente: `TrackStore_Requisitos_Seguridad.txt`, 5.3).
- **Criterio de Verificación:** Ejecución de pruebas de penetración automatizadas (DAST) inyectando cadenas SQL (`' OR '1'='1`) en campos de búsqueda y formularios, verificando que sean tratadas estrictamente como texto literal.

### RNF-10: Inmutabilidad y Privacidad en el Registro de Eventos (Auditoría)
- **Especificación:**
  - La tabla de auditoría debe operar como un registro de solo inserción (*append-only*).
  - Queda terminantemente prohibido almacenar contraseñas, hashes, claves de acceso o datos confidenciales de tarjetas en la bitácora.
- **Implementación prevista:** Un disparador (*trigger*) `BEFORE UPDATE OR DELETE` sobre `auditoria` que lance una excepción, sumado a la revocación de los privilegios `UPDATE` y `DELETE` sobre esa tabla al usuario de la aplicación.
- **Criterio de Verificación:** Comprobar que en la base de datos existan restricciones o disparadores que impidan ejecutar sentencias `UPDATE` o `DELETE` sobre la tabla de auditoría, e inspeccionar los logs para confirmar la ausencia de credenciales.

---

## 5. Requisitos de Mantenibilidad y Plataforma

### RNF-11: Arquitectura Modular por Capas
- **Especificación:** El backend en Python debe organizarse en capas separadas: **presentación** (rutas/endpoints de la API), **servicios** (lógica de negocio: FEFO, arqueo, anulación, IGV) y **persistencia** (modelos y repositorios SQLAlchemy). Las reglas de negocio no deben residir en los endpoints ni en el frontend (fuente: RNF-05 de `TrackStore_Requisitos_Seguridad.txt`).
- **Criterio de Verificación:** Revisión de código: ningún endpoint ejecuta consultas SQL directas ni contiene cálculos de stock, impuestos o arqueo.

### RNF-12: Motor de Base de Datos, Moneda y Precisión Numérica *(Propuesta IA)*
- **Especificación:**
  - Motor único: **PostgreSQL** (versión 14 o superior), que cumple ACID, soporta `SELECT ... FOR UPDATE`, índices únicos parciales y disparadores, y funciona tanto en Windows como en Linux (RNF-06). Se descarta SQLite porque no soporta bloqueo pesimista a nivel de fila.
  - Importes monetarios en soles con tipo `NUMERIC(12,2)`; queda prohibido usar tipos de coma flotante (`float`/`real`) para dinero, tanto en base de datos como en Python (usar `decimal.Decimal`).
  - Marcas de tiempo con tipo `TIMESTAMPTZ` y zona horaria `America/Lima`.
- **Criterio de Verificación:** Inspección del DDL (`database/schema.sql`) y prueba de que la suma de 3 × S/ 0.10 da exactamente S/ 0.30.

---

## 6. Matriz Básica de Permisos de Autorización (RBAC)

Alineado con el modelo de operación y validación en servidor, se establece la siguiente matriz de permisos. Todas las rutas se publican bajo el prefijo **`/api`** (p. ej. `POST /api/ventas`), ya que la raíz `/` sirve el frontend; la documentación interactiva está en `/api/docs`. Conforme a `AGENTS.md`, las rutas usan **español, minúsculas y `snake_case`**, y no existe ningún endpoint de eliminación física: las bajas se realizan con `PATCH .../estado` (`estado_activo = false`).

| Módulo / Operación del Sistema | Endpoint / Acción en Servidor | RF | Administrador | Almacenero | Cajero |
| :--- | :--- | :---: | :---: | :---: | :---: |
| **Sesión:** Iniciar y cerrar sesión | `POST /sesion/iniciar`, `POST /sesion/cerrar` | RF-01 | **Sí** | **Sí** | **Sí** |
| **Perfil:** Cambiar contraseña propia | `PUT /perfil/contrasena` | RF-01 | **Sí** | **Sí** | **Sí** |
| **Catálogo:** Consultar productos y stock | `GET /productos`, `GET /productos/{id}`, `GET /productos/codigo_barras/{codigo}` | RF-04 | **Sí** | **Sí** | **Sí** |
| **Catálogo:** Crear / editar productos | `POST /productos`, `PUT /productos/{id}` | RF-03 | **Sí** | **Sí** | No |
| **Catálogo:** Descontinuar / reactivar producto | `PATCH /productos/{id}/estado` | RF-03 | **Sí** | **Sí** | No |
| **Categorías:** Consultar | `GET /categorias` | RF-17 | **Sí** | **Sí** | **Sí** |
| **Categorías:** Crear / editar / deshabilitar | `POST /categorias`, `PUT /categorias/{id}`, `PATCH /categorias/{id}/estado` | RF-17 | **Sí** | **Sí** | No |
| **Lotes:** Registrar entrada de lote | `POST /lotes` | RF-05 | **Sí** | **Sí** | No |
| **Lotes:** Modificar datos de lote | `PUT /lotes/{id}` | RF-05 | **Sí** | **Sí** | No |
| **Lotes:** Consultar lotes vendibles (sugerencia FEFO) | `GET /productos/{id}/lotes_vendibles` | RF-07, RF-08 | **Sí** | **Sí** | **Sí** |
| **Caja:** Abrir turno propio | `POST /turnos_caja` | RF-06 | **Sí** | No | **Sí** |
| **Caja:** Cerrar turno propio (arqueo ciego) | `POST /turnos_caja/{id}/cerrar` | RF-06 | **Sí** | No | **Sí** |
| **Caja:** Consultar diferencias de arqueo | `GET /turnos_caja` | RF-06 | **Sí** | No | No |
| **Cajas:** Gestionar terminales | `POST /cajas`, `PUT /cajas/{id}`, `PATCH /cajas/{id}/estado` | RF-18 | **Sí** | No | No |
| **Clientes:** Consultar / registrar / editar | `GET /clientes`, `POST /clientes`, `PUT /clientes/{id}` | RF-16 | **Sí** | No | **Sí** |
| **Clientes:** Deshabilitar | `PATCH /clientes/{id}/estado` | RF-16 | **Sí** | No | No |
| **Venta:** Registrar venta, cobro y ticket | `POST /ventas` | RF-09, RF-10, RF-11 | **Sí** | No | **Sí** |
| **Venta:** Consultar / reimprimir ticket | `GET /ventas/{id}`, `GET /ventas/{id}/ticket` | RF-10 | **Sí** | No | **Sí** (solo de su turno) |
| **Venta:** Anular venta emitida (≤ 10 días) | `POST /ventas/{id}/anular` | RF-12 | **Sí** | No | No |
| **Mermas:** Dar de baja stock por merma | `POST /mermas` | RF-13 | **Sí** | No | No |
| **Usuarios:** Crear / editar usuarios | `GET /usuarios`, `POST /usuarios`, `PUT /usuarios/{id}` | RF-02 | **Sí** | No | No |
| **Usuarios:** Deshabilitar / reactivar (baja lógica) | `PATCH /usuarios/{id}/estado` | RF-02 | **Sí** | No | No |
| **Auditoría:** Consultar registros forenses | `GET /auditoria` | RF-14 | **Sí** | No | No |
| **Métricas:** Consultar dashboard | `GET /metricas/dashboard` | RF-15 | **Sí** | No | No |
| **Respaldo:** Generar copia de seguridad | `POST /respaldos` | RNF-04 | **Sí** | No | No |

> Toda petición sin sesión válida responde `401 Unauthorized`; toda petición con sesión válida pero rol no autorizado responde `403 Forbidden` y se registra en la auditoría con resultado `denegado`.
