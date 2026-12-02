# API_CONTRATO — Contrato de la API REST de TrackStore

Contrato de los 44 endpoints que expone el backend (FastAPI) bajo el prefijo `/api`. Se generó a partir del código (`backend/app/rutas/endpoints.py`) en la etapa de entrega final y coincide con la matriz RBAC de `docs/REQUISITOS_NO_FUNCIONALES.md` §6. La documentación interactiva con los esquemas completos está en `/api/docs`.

## Convenciones

- **Formato:** JSON en UTF-8. Importes en soles como texto decimal (`"10.50"`), fechas ISO 8601 y marcas de tiempo en `America/Lima`.
- **Autenticación:** cookie `trackstore_sesion` (HttpOnly, SameSite=Strict, Secure en HTTPS) creada por `POST /api/sesion/iniciar`. Expira tras 15 minutos de inactividad.
- **Autorización:** cada endpoint valida el rol en el servidor (RNF-08). No existen rutas `DELETE`: las bajas son lógicas con `PATCH …/estado`.
- **Códigos de respuesta:** `200` correcto · `201` creado · `400` regla de negocio incumplida · `401` sin sesión o sesión expirada · `403` rol no autorizado · `404` no encontrado · `409` conflicto (stock insuficiente, duplicado, turno ya abierto) · `422` datos inválidos · `500` error interno sin detalles.
- **Errores:** siempre `{"detail": "mensaje"}`, sin trazas internas ni datos sensibles.

## Sesión y perfil (RF-01)

| Método | Ruta | Roles autorizados | Cuerpo (esquema) | Éxito | Descripción |
| --- | --- | --- | --- | --- | --- |
| `POST` | `/api/sesion/iniciar` | Público | `LoginEntrada` | 200 | Inicia sesión; crea la cookie HttpOnly de sesión |
| `POST` | `/api/sesion/cerrar` | Con sesión | — | 200 | Cierra la sesión actual |
| `GET` | `/api/sesion/yo` | Admin, Almacenero, Cajero | — | 200 | Datos del usuario de la sesión |
| `PUT` | `/api/perfil/contrasena` | Admin, Almacenero, Cajero | `CambioContrasena` | 200 | Cambia la contraseña propia |

## Productos (RF-03, RF-04)

| Método | Ruta | Roles autorizados | Cuerpo (esquema) | Éxito | Descripción |
| --- | --- | --- | --- | --- | --- |
| `GET` | `/api/productos` | Admin, Almacenero, Cajero | — | 200 | Lista y busca productos con stock |
| `GET` | `/api/productos/codigo_barras/{codigo}` | Admin, Almacenero, Cajero | — | 200 | Busca un producto por código de barras (escáner) |
| `GET` | `/api/productos/{producto_id}` | Admin, Almacenero, Cajero | — | 200 | Detalle de un producto |
| `GET` | `/api/productos/{producto_id}/lotes_vendibles` | Admin, Almacenero, Cajero | — | 200 | Lotes vendibles en orden FEFO |
| `POST` | `/api/productos` | Admin, Almacenero | `ProductoEntrada` | 201 | Crea un producto |
| `PUT` | `/api/productos/{producto_id}` | Admin, Almacenero | `ProductoEntrada` | 200 | Edita un producto |
| `PATCH` | `/api/productos/{producto_id}/estado` | Admin, Almacenero | `CambioEstado` | 200 | Desactiva o reactiva un producto (baja lógica) |

## Categorías (RF-17)

| Método | Ruta | Roles autorizados | Cuerpo (esquema) | Éxito | Descripción |
| --- | --- | --- | --- | --- | --- |
| `GET` | `/api/categorias` | Admin, Almacenero, Cajero | — | 200 | Lista categorías |
| `POST` | `/api/categorias` | Admin, Almacenero | `CategoriaEntrada` | 201 | Crea una categoría |
| `PUT` | `/api/categorias/{categoria_id}` | Admin, Almacenero | `CategoriaEntrada` | 200 | Edita una categoría |
| `PATCH` | `/api/categorias/{categoria_id}/estado` | Admin, Almacenero | `CambioEstado` | 200 | Desactiva o reactiva una categoría |

## Lotes (RF-05)

| Método | Ruta | Roles autorizados | Cuerpo (esquema) | Éxito | Descripción |
| --- | --- | --- | --- | --- | --- |
| `GET` | `/api/lotes` | Admin, Almacenero | — | 200 | Lista lotes con su semáforo de vencimiento |
| `POST` | `/api/lotes` | Admin, Almacenero | `LoteCrear` | 201 | Registra la entrada de un lote |
| `PUT` | `/api/lotes/{lote_id}` | Admin, Almacenero | `LoteEditar` | 200 | Corrige datos de un lote |

## Mermas (RF-13)

| Método | Ruta | Roles autorizados | Cuerpo (esquema) | Éxito | Descripción |
| --- | --- | --- | --- | --- | --- |
| `GET` | `/api/mermas` | Admin | — | 200 | Lista mermas |
| `POST` | `/api/mermas` | Admin | `MermaEntrada` | 201 | Registra una merma (vencimiento, rotura, deterioro) |

## Cajas (RF-18)

| Método | Ruta | Roles autorizados | Cuerpo (esquema) | Éxito | Descripción |
| --- | --- | --- | --- | --- | --- |
| `GET` | `/api/cajas` | Admin, Cajero | — | 200 | Lista cajas (terminales POS) |
| `POST` | `/api/cajas` | Admin | `CajaEntrada` | 201 | Crea una caja |
| `PUT` | `/api/cajas/{caja_id}` | Admin | `CajaEntrada` | 200 | Edita una caja |
| `PATCH` | `/api/cajas/{caja_id}/estado` | Admin | `CambioEstado` | 200 | Desactiva o reactiva una caja |

## Turnos de caja (RF-06)

| Método | Ruta | Roles autorizados | Cuerpo (esquema) | Éxito | Descripción |
| --- | --- | --- | --- | --- | --- |
| `GET` | `/api/turnos_caja/actual` | Admin, Cajero | — | 200 | Turno abierto del usuario (sin montos teóricos) |
| `POST` | `/api/turnos_caja` | Admin, Cajero | `TurnoAbrir` | 201 | Abre un turno con monto inicial |
| `POST` | `/api/turnos_caja/{turno_id}/cerrar` | Admin, Cajero | `TurnoCerrar` | 200 | Cierra el turno con arqueo ciego |
| `GET` | `/api/turnos_caja` | Admin | — | 200 | Lista turnos con sus diferencias de arqueo |

## Clientes (RF-16)

| Método | Ruta | Roles autorizados | Cuerpo (esquema) | Éxito | Descripción |
| --- | --- | --- | --- | --- | --- |
| `GET` | `/api/clientes` | Admin, Cajero | — | 200 | Busca clientes |
| `POST` | `/api/clientes` | Admin, Cajero | `ClienteEntrada` | 201 | Registra un cliente |
| `PUT` | `/api/clientes/{cliente_id}` | Admin, Cajero | `ClienteEntrada` | 200 | Edita un cliente |
| `PATCH` | `/api/clientes/{cliente_id}/estado` | Admin | `CambioEstado` | 200 | Desactiva o reactiva un cliente |

## Ventas (RF-09, RF-10, RF-11)

| Método | Ruta | Roles autorizados | Cuerpo (esquema) | Éxito | Descripción |
| --- | --- | --- | --- | --- | --- |
| `POST` | `/api/ventas` | Admin, Cajero | `VentaCrear` | 201 | Registra venta y cobro con asignación FEFO |
| `GET` | `/api/ventas` | Admin, Cajero | — | 200 | Lista ventas (el cajero solo ve las de su turno) |
| `GET` | `/api/ventas/{venta_id}/ticket` | Admin, Cajero | — | 200 | Ticket de una venta (el cajero solo ve las suyas) |
| `GET` | `/api/ventas/{venta_id}` | Admin, Cajero | — | 200 | Ticket de una venta (el cajero solo ve las suyas) |
| `POST` | `/api/ventas/{venta_id}/anular` | Admin | `AnulacionEntrada` | 200 | Anula una venta (≤ 10 días) y devuelve el stock a sus lotes |

## Usuarios (RF-02)

| Método | Ruta | Roles autorizados | Cuerpo (esquema) | Éxito | Descripción |
| --- | --- | --- | --- | --- | --- |
| `GET` | `/api/usuarios` | Admin | — | 200 | Lista usuarios (sin hashes) |
| `POST` | `/api/usuarios` | Admin | `UsuarioCrear` | 201 | Crea un usuario |
| `PUT` | `/api/usuarios/{usuario_id}` | Admin | `UsuarioEditar` | 200 | Edita un usuario o restablece su contraseña |
| `PATCH` | `/api/usuarios/{usuario_id}/estado` | Admin | `CambioEstado` | 200 | Desactiva o reactiva un usuario |

## Auditoría (RF-14)

| Método | Ruta | Roles autorizados | Cuerpo (esquema) | Éxito | Descripción |
| --- | --- | --- | --- | --- | --- |
| `GET` | `/api/auditoria` | Admin | — | 200 | Consulta la bitácora de auditoría |

## Métricas (RF-15)

| Método | Ruta | Roles autorizados | Cuerpo (esquema) | Éxito | Descripción |
| --- | --- | --- | --- | --- | --- |
| `GET` | `/api/metricas/dashboard` | Admin | — | 200 | Indicadores del dashboard |

## Respaldos (RNF-04)

| Método | Ruta | Roles autorizados | Cuerpo (esquema) | Éxito | Descripción |
| --- | --- | --- | --- | --- | --- |
| `POST` | `/api/respaldos` | Admin | — | 200 | Genera y descarga un respaldo (pg_dump) |

## Diferencias con la matriz RBAC

La matriz de `REQUISITOS_NO_FUNCIONALES.md` §6 lista las operaciones de negocio. El código añade seis consultas de apoyo que respetan los mismos roles y quedan documentadas aquí: `GET /api/sesion/yo`, `GET /api/lotes`, `GET /api/mermas`, `GET /api/cajas`, `GET /api/turnos_caja/actual` y `GET /api/ventas`. No hay endpoints en la matriz que falten en el código.
