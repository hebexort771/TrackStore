# Diseño Frontend y Arquitectura de Interfaz — TrackStore

**Documentos de referencia:** [REQUISITOS_FUNCIONALES.md](REQUISITOS_FUNCIONALES.md) | [REQUISITOS_NO_FUNCIONALES.md](REQUISITOS_NO_FUNCIONALES.md) (RNF-01, RNF-05, RNF-08, RNF-09)

---

## 1. Decisiones de arquitectura

| Decisión | Motivo |
| :--- | :--- |
| Aplicación de una sola página (SPA) en **HTML, CSS y JavaScript sin dependencias ni compilación** | Funciona sin internet dentro de la red local, sin CDN ni `npm build`; cualquier navegador moderno basta (RNF-06). |
| Servida por el mismo backend (`/`), API en `/api` | Mismo origen: la cookie de sesión `HttpOnly` + `SameSite=Strict` viaja sola y no se necesita CORS. |
| Enrutamiento por *hash* (`#/pos`, `#/lotes`…) | Permite recargar y usar atrás/adelante sin configurar el servidor. |
| El frontend **no decide permisos ni reglas** | Oculta menús según el rol solo por comodidad; toda validación real está en el servidor (RNF-08). La asignación FEFO que se ve en el POS es una vista previa: el servidor la recalcula con bloqueo de filas. |

### Estructura de archivos

```
frontend/
├── index.html            # contenedor, modal, zona de avisos y zona de impresión
├── css/estilos.css       # tema, componentes, POS, ticket 80 mm (@media print)
└── js/
    ├── nucleo.js         # API fetch, escape HTML, formatos S/, modales, formularios, tablas, ticket, inactividad
    ├── pos.js            # punto de venta: turno, escáner, carrito, FEFO, cliente, cobro, arqueo
    ├── inventario.js     # productos, categorías, lotes (entrada por escáner) y mermas
    ├── administracion.js # clientes, ventas/anulación, caja, usuarios, auditoría, dashboard, perfil
    └── app.js            # login, menú por rol y enrutador
```

## 2. Vistas por rol

| Vista | Administrador | Almacenero | Cajero | RF |
| :--- | :---: | :---: | :---: | :--- |
| Punto de venta | ✔ | | ✔ | RF-06 a RF-11 |
| Ventas (historial, ticket, anulación) | ✔ (todas, anula) | | ✔ (su turno) | RF-10, RF-12 |
| Clientes | ✔ | | ✔ | RF-16 |
| Productos | ✔ (edita) | ✔ (edita) | ✔ (consulta) | RF-03, RF-04 |
| Lotes y vencimientos | ✔ | ✔ | | RF-05 |
| Categorías | ✔ | ✔ | | RF-17 |
| Mermas | ✔ | | | RF-13 |
| Dashboard (+ respaldo) | ✔ | | | RF-15, RNF-04 |
| Caja y arqueos | ✔ | | | RF-06, RF-18 |
| Usuarios | ✔ | | | RF-02 |
| Auditoría | ✔ | | | RF-14 |
| Mi perfil (cambio de contraseña) | ✔ | ✔ | ✔ | RF-01 |

Pantalla inicial: Administrador → Dashboard · Almacenero → Lotes · Cajero → Punto de venta.

## 3. Punto de venta: operación solo con teclado y escáner (RNF-05)

El lector USB HID emula un teclado: escribe el código y envía `Enter`. El campo del escáner mantiene el foco en todo momento y lo recupera al cerrar cualquier diálogo.

| Tecla | Acción |
| :--- | :--- |
| `Enter` | Agrega el producto escaneado (código exacto → índice único, < 200 ms). Si el texto no es un código, busca por nombre/SKU. |
| `3*7751271012345` | Multiplicador: agrega 3 unidades. |
| `F2` | Cobrar. En el diálogo, `Enter` confirma. |
| `F4` | Buscar producto por nombre (↑ ↓ y `Enter` para elegir). |
| `F8` | Cliente (buscar por DNI/RUC/nombre, registrar o volver a venta anónima). |
| `↑` `↓` | Seleccionar línea del carrito. |
| `+` `−` | Cambiar cantidad de la línea seleccionada. |
| `F6` | Cambiar el lote de la línea seleccionada (selección manual, RF-08). |
| `Supr` | Quitar la línea seleccionada. |
| `Esc` | Cerrar diálogo / limpiar el escáner. |

Flujo de una venta: **abrir turno** (caja + fondo) → escanear → (opcional) cliente → `F2` → monto recibido → `Enter` → ticket → `Enter` imprime / `Esc` sigue vendiendo.

- Cada línea muestra la asignación de lotes en vivo (p. ej. `LCH-2511A×5 + LCH-2511B×3`).
- El diálogo de cobro admite pagos combinados (efectivo, débito, crédito, transferencia/Yape/Plin) y muestra **Vuelto** o **Falta** en grande.
- Si otra caja agotó el stock mientras se cobraba, el servidor rechaza la venta (409) y el POS refresca los lotes.
- **Cierre de turno — arqueo ciego:** el cajero solo declara el efectivo contado; nunca ve el monto esperado ni la diferencia (RN-06.2, RN-06.3).

## 4. Ticket (RF-10)

- Formato de boleta simple de 76–80 mm: negocio, número correlativo, fecha y hora, caja, cajero, cliente o "Público general", líneas con lote, base imponible, IGV, total, pagos y vuelto.
- Se imprime con `window.print()`: una hoja de estilos `@media print` oculta todo salvo el ticket y fija `@page { size: 80mm auto }` para impresoras térmicas.
- Las ventas anuladas se reimprimen con la marca **\*\*\* ANULADO \*\*\***.

## 5. Seguridad en el cliente

- Todo valor recibido del servidor se escapa con `esc()` antes de insertarse en el HTML (prevención de XSS, RNF-09).
- Sin JavaScript en línea: la política `Content-Security-Policy` solo permite scripts del propio servidor.
- La sesión vive en una cookie `HttpOnly` que el JavaScript no puede leer.
- Tras 15 minutos sin actividad el navegador cierra la sesión y vuelve al login (además del vencimiento en el servidor, RN-01.3).
- Ante cualquier `401` se vuelve al login con el motivo; ante `403` se muestra el mensaje del servidor.

## 6. Guía visual

- Tipografía del sistema, montos con cifras tabulares y símbolo `S/` (formato `es-PE`, 2 decimales).
- Colores semánticos: verde = vigente/normal/emitida; ámbar = por vencer/crítico/denegado; rojo = vencido/agotado/anulada.
- Semáforo de vencimiento: verde > 30 días, amarillo de 1 a 30 días, rojo vencido o vence hoy (RN-15.1).
- Diseño adaptable: en pantallas angostas el menú y el resumen del POS se apilan.
