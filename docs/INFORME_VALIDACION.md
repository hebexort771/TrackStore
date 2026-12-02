# INFORME_VALIDACION — Validación final de TrackStore

Evaluación de la versión final (1 de diciembre de 2026) contra los requisitos de `REQUISITOS_FUNCIONALES.md` y `REQUISITOS_NO_FUNCIONALES.md`, el contrato `API_CONTRATO.md`, el código del backend y del frontend, las pruebas automatizadas (`docs/PRUEBAS.md`) y el registro de defectos (`docs/REGISTRO_DEFECTOS.md`). Para elaborarlo no se modificó el código. Lo que no se pudo comprobar se marca como «sin evidencia».

## Requisitos funcionales

| Requisito | Implementado | Evidencia | Observación |
| --- | --- | --- | --- |
| RF-01 Autenticación de usuarios | Sí | F-02, F-25; S1, S6 | bcrypt, sesión de 15 min y bloqueo tras 5 intentos. |
| RF-02 Cuentas y roles | Sí | F-01, F-24; S5, S6 | Contraseñas débiles rechazadas; no se deshabilita al último administrador. |
| RF-03 Catálogo de productos | Sí | F-03, F-04; S4 | SKU normalizado y código de barras único. |
| RF-04 Búsqueda de inventario | Sí | F-07; N-01 | 9.0 ms promedio con 100 000 productos. |
| RF-05 Recepción de lotes | Sí | F-05, F-06; S5 | Rechaza lotes vencidos o que vencen hoy. |
| RF-06 Turnos de caja y arqueo | Sí | F-08, F-09, F-10, F-22 | Arqueo ciego comprobado: el cajero no ve el monto esperado. |
| RF-07 Despacho FEFO | Sí | F-11; verificación personal 2 | Asignación automática por fecha de vencimiento. |
| RF-08 Lote manual | Sí | F-14 | Partición automática del saldo en orden FEFO. |
| RF-09 Descuento atómico y concurrencia | Sí | F-19; N-02 | `SELECT … FOR UPDATE`; nunca stock negativo. |
| RF-10 Boleta tipo ticket | Sí | F-13, F-16, F-18; N-04 | IGV desglosado y folios sin saltos. No se probó con una impresora térmica física (sin evidencia). |
| RF-11 Pagos multimodales | Sí | F-12, F-15, F-17 | Efectivo, tarjetas y transferencia; vuelto solo en efectivo. |
| RF-12 Anulación de ventas | Sí | F-20, F-21; S2 | Solo administrador, hasta 10 días, stock a sus lotes de origen. |
| RF-13 Mermas | Sí | F-23; S2 | Solo administrador. |
| RF-14 Auditoría | Sí | F-25, F-26; N-06; verificación personal 3 | Append-only y sin secretos. |
| RF-15 Dashboard | Sí | F-27; verificación personal 1 | Ventas de hoy del dashboard = suma en SQL (S/ 312.00). |
| RF-16 Clientes | Sí | Verificación con la API | DNI válido 201, duplicado 409, DNI de 4 dígitos 422, búsqueda por prefijo. |
| RF-17 Categorías | Sí | Verificación con la API | Creación 201, duplicado 409, cajero 403. |
| RF-18 Cajas (terminales) | Sí | F-09; verificación con la API | Creación 201, código repetido 409. |

## Requisitos no funcionales y de seguridad

| Requisito | Implementado | Evidencia | Observación |
| --- | --- | --- | --- |
| RNF-01 Respuesta de búsqueda < 200 ms | Sí | N-01 | Promedio 9.0 ms, p95 11.5 ms. |
| RNF-02 Venta < 1 s | Sí | N-02 | Promedio 20.2 ms; 10 ventas simultáneas, la más lenta 172.5 ms. |
| RNF-03 ACID | Sí | F-18, F-19 | Una venta rechazada no deja stock ni folio consumido. No se simuló un corte de red físico (sin evidencia). |
| RNF-04 Respaldo y recuperación | Sí | N-03 | Restauración con los mismos datos en las 10 tablas comparadas. |
| RNF-05 Operación con teclado y escáner | Sí | N-04 | Venta completa sin mouse (código + Enter, F2, Enter). |
| RNF-06 Portabilidad | Parcial | Docker en macOS y en Ubuntu 24.04 (AWS); Chrome | Windows 10/11, Edge, Firefox y dos clientes en la misma red: sin evidencia. |
| RNF-07 Autenticación y criptografía | Sí | Hashes `$2b$12$` en la base; S6 | bcrypt coste 12; HTTPS con Let's Encrypt en AWS. |
| RNF-08 Autorización en el servidor | Sí | F-01; S1, S2 | Rol validado en los 44 endpoints. |
| RNF-09 Inyección y seguridad web | Sí | S3, S4; N-05 | Consultas parametrizadas, CSP, escape de HTML y usuario de BD sin superusuario, sin CREATEDB y sin DELETE. Pruebas propias automatizadas en lugar de una herramienta DAST externa. |
| RNF-10 Auditoría inmutable y privada | Sí | F-26; S7; N-06 | UPDATE denegado y DELETE bloqueado por trigger. |
| RNF-11 Arquitectura por capas | Sí | Código: `rutas/`, `servicios/`, `modelos.py` | Reglas de negocio en `servicios/`. |
| RNF-12 PostgreSQL, moneda y precisión | Sí | `schema.sql`, `esquemas.py` | `NUMERIC(12,2)`, `Decimal` y `TIMESTAMPTZ` en America/Lima. |

## Endpoints frente a API_CONTRATO.md

Los 44 endpoints del código (`backend/app/rutas/endpoints.py`) coinciden con los 44 de `API_CONTRATO.md`, con los mismos métodos, rutas y roles. Frente a la matriz RBAC de `REQUISITOS_NO_FUNCIONALES.md` §6, el código añade seis consultas de apoyo (`GET /sesion/yo`, `/lotes`, `/mermas`, `/cajas`, `/turnos_caja/actual` y `/ventas`) que respetan los mismos roles y ya están en el contrato.

## Verificación personal de tres requisitos

1. **RF-15:** las ventas de hoy del dashboard (S/ 312.00) coinciden con la suma calculada directamente en PostgreSQL.
2. **RF-07:** en el punto de venta del navegador, cada línea muestra el lote que vence primero, igual que la prueba F-11.
3. **RF-14 / RNF-10:** un `UPDATE` sobre `auditoria` con el usuario de la aplicación responde *permission denied*, y un `DELETE` incluso como superusuario es rechazado por el trigger append-only.

No se encontraron diferencias con lo que marca este informe.

## Defectos y pendientes

Se registraron 10 defectos (2 altos, 3 medios y 5 bajos); todos están corregidos y no queda ninguno abierto.

## Resultado

- **Requisitos cumplidos:** 29 de 30 (**96.7 %**); RNF-06 está parcial.
- **Con al menos implementación parcial:** 30 de 30 (100 %).

**Acciones pendientes**

1. Verificar el servidor en Windows 10/11 y el acceso desde Edge, Firefox y dos computadoras de la misma red (RNF-06).
2. Probar la impresión del ticket en una impresora térmica de 80 mm física (RF-10).
3. Opcional: complementar las pruebas de seguridad con una herramienta DAST externa (por ejemplo, OWASP ZAP).
