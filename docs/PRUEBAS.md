# PRUEBAS — Tablas de pruebas de TrackStore

Resultados de la entrega final (1 de diciembre de 2026), ejecutados sobre una base de datos creada desde cero con `schema.sql`, `permisos.sh` y `seed.sql`.

## Cómo ejecutarlas

```bash
cd backend
export TS_CLAVE_DEMO='<contraseña de demostración del README>'
python tests/prueba_integral.py     # pruebas funcionales (39 verificaciones)
python tests/prueba_seguridad.py    # 7 pruebas de seguridad (29 verificaciones)
pip-audit -r requirements.txt       # vulnerabilidades de dependencias
```

Ambos scripts necesitan el backend en ejecución (`BASE_URL`, por defecto `http://localhost:8000`) y terminan con código 0 si todo pasa.

## 1. Pruebas funcionales (`tests/prueba_integral.py`)

| N.º | Requisito | Caso de prueba | Resultado esperado | Resultado |
| --- | --- | --- | --- | --- |
| F-01 | RNF-08 | Cajero intenta crear usuarios y anular ventas; almacenero intenta vender | 403 | Aprobada |
| F-02 | RF-01 | Petición sin sesión | 401 | Aprobada |
| F-03 | RF-03 | Crear producto con SKU en minúsculas | SKU guardado en mayúsculas | Aprobada |
| F-04 | RF-03 | Código de barras duplicado | 409 (RN-03.1) | Aprobada |
| F-05 | RF-05 | Lote que vence hoy | 400 (RN-05.1) | Aprobada |
| F-06 | RF-05 | Tres lotes del mismo producto | Stock consolidado = 18 | Aprobada |
| F-07 | RF-04 | Búsqueda por código de barras (escáner) | Devuelve el producto | Aprobada |
| F-08 | RF-06 | Vender sin turno abierto | 409 (RN-06.1) | Aprobada |
| F-09 | RF-06 | Dos turnos en la misma caja | El segundo, 409 (RN-06.4) | Aprobada |
| F-10 | RF-06 | El cajero consulta su turno | Sin montos teóricos (arqueo ciego) | Aprobada |
| F-11 | RF-07 | Venta de 7 unidades con lotes A (vence antes) y B | 5 de A + 2 de B (FEFO) | Aprobada |
| F-12 | RF-11 | Pago en efectivo de S/ 100 por S/ 70 | Vuelto S/ 30.00 | Aprobada |
| F-13 | RF-10 | Desglose de IGV de S/ 70.00 | Base 59.32 + IGV 10.68 (RN-10.3) | Aprobada |
| F-14 | RF-08 | Lote manual C con saldo insuficiente | 3 de C + 2 de B (RN-08.2) | Aprobada |
| F-15 | RF-11 | Pago mixto (tarjeta + efectivo) | Aceptado con vuelto | Aprobada |
| F-16 | RF-10 | Tres ventas seguidas | Folios correlativos sin saltos | Aprobada |
| F-17 | RF-11 | Pago menor que el total | Rechazado (RN-11.1) | Aprobada |
| F-18 | RF-10 | Venta rechazada | No consume folio | Aprobada |
| F-19 | RF-09 | Dos cajas compran a la vez la última unidad | Una 201 y otra 409; stock final 0 | Aprobada |
| F-20 | RF-12 | Administrador anula una venta | Stock vuelve a sus lotes de origen | Aprobada |
| F-21 | RF-12 | Anular dos veces / venta de más de 10 días | Rechazado (RN-12.4) | Aprobada |
| F-22 | RF-06 | Cierre con arqueo ciego | Diferencia = declarado − (inicial + ventas en efectivo) | Aprobada |
| F-23 | RF-13 | Merma de lote vencido / mayor al stock | Registrada / rechazada | Aprobada |
| F-24 | RF-02 | Deshabilitar al último administrador | Rechazado (RN-02.2) | Aprobada |
| F-25 | RF-01 | Cinco contraseñas erradas | Cuenta bloqueada 15 min y registrada en auditoría | Aprobada |
| F-26 | RF-14 | Revisar la auditoría | Sin contraseñas ni hashes (RNF-10) | Aprobada |
| F-27 | RF-15 | Consultar el dashboard | Responde con las ventas del día | Aprobada |

Resultado: **39 verificaciones aprobadas, 0 fallidas.**

## 2. Pruebas de seguridad (`tests/prueba_seguridad.py`)

| N.º | Prueba | Procesos cubiertos | Resultado esperado | Resultado |
| --- | --- | --- | --- | --- |
| S1 | Autenticación | Productos, lotes, ventas, caja, mermas, anulación, usuarios, auditoría, dashboard | 401 sin sesión en 12 endpoints; cookie inventada rechazada | Aprobada |
| S2 | Autorización por rol (RBAC) | Productos, lotes, mermas, anulación, usuarios, auditoría, ventas, caja, dashboard | 403 para el rol no autorizado en 8 casos | Aprobada |
| S3 | Inyección SQL | Inicio de sesión y búsqueda de productos | 401 y 0 resultados; tablas intactas | Aprobada |
| S4 | XSS y cabeceras | Catálogo y página principal | Texto guardado como dato; CSP `script-src 'self'`; `X-Frame-Options: DENY`; `nosniff` | Aprobada |
| S5 | Validación y reglas de negocio | Lotes, ventas, usuarios | 422 en datos inválidos; 400 lote vencido; 409 venta sin stock; pago insuficiente rechazado; contraseña débil rechazada | Aprobada |
| S6 | Fuerza bruta | Inicio de sesión | Bloqueo tras 5 intentos; mismo mensaje para usuario inexistente | Aprobada |
| S7 | Exposición de datos | Usuarios, sesión, auditoría, errores | Sin `password_hash`, hashes ni contraseñas; errores sin trazas internas | Aprobada |

Resultado: **7 de 7 pruebas aprobadas (29 verificaciones).**

## 3. Pruebas no funcionales

| N.º | Requisito | Prueba | Resultado |
| --- | --- | --- | --- |
| N-01 | RNF-01 | 200 búsquedas por código de barras con 100 000 productos cargados | Promedio 9.0 ms, p95 11.5 ms (límite 200 ms). Aprobada |
| N-02 | RNF-02 | 50 ventas seguidas y 10 ventas simultáneas | Promedio 20.2 ms; las 10 simultáneas aceptadas, la más lenta 172.5 ms (límite 1 s). Aprobada |
| N-03 | RNF-04 | Respaldo desde el dashboard y restauración en una base nueva | Mismo número de filas en las 10 tablas comparadas y mismo total vendido. Aprobada |
| N-04 | RNF-05 | Venta completa en el navegador solo con teclado (código + Enter, F2, Enter) | Ticket emitido. Aprobada |
| N-05 | RNF-09 | `pip-audit -r requirements.txt` | Sin vulnerabilidades conocidas. Aprobada |
| N-06 | RNF-10 | `UPDATE` y `DELETE` sobre `auditoria` | Rechazados (permiso denegado y trigger append-only). Aprobada |

## 4. Prueba de humo en el navegador

Con la base recién creada se ingresó con los tres roles y se recorrieron sus pantallas: almacenero (productos, lotes, categorías, perfil), cajero (apertura de turno, venta con escáner, cobro, ticket, clientes, perfil) y administrador (dashboard, ventas, clientes, productos, lotes, categorías, mermas, caja, usuarios, auditoría, perfil). Sin errores en la consola del navegador ni en el registro del backend (después de corregir DEF-04).
