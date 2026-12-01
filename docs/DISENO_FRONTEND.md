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
├── css/estilos.css       # tema, componentes, POS, ticket 80 mm (@media print), animaciones
├── css/escena.css        # escena de inicio de sesión (fachada y cortina metálica)
└── js/
    ├── nucleo.js         # API fetch, escape HTML, formatos S/, modales, formularios, tablas, ticket, inactividad
    ├── movimiento.js     # indicador del menú, entrada de vistas, montos que ruedan, salida de modales y avisos
    ├── pos.js            # punto de venta: turno, escáner, carrito, FEFO, cliente, cobro, arqueo
    ├── inventario.js     # productos, categorías, lotes (entrada por escáner) y mermas
    ├── administracion.js # clientes, ventas/anulación, caja, usuarios, auditoría, dashboard, perfil
    ├── cortina.js        # escena de acceso: cortina con física, fluorescentes y polvo en la luz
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

## 6. Guía visual — identidad "Botella y latón"

| Token | Valor | Uso |
| :--- | :--- | :--- |
| Botella | `#0F3D3A` | Menú lateral, panel del login, totales |
| Verde de acción | `#16695F` | Botones principales, foco de campos, barras del gráfico |
| Latón | `#B98A2E` | Solo marca: logo, ítem activo del menú, manija de la cortina, foco de teclado |
| Fondo | `#F3F6F5` | Fondo general (gris verdoso frío) |
| Vigente / Por vencer / Vencido | `#1F7A4D` / `#9A5B00` / `#A8271F` | Semáforo de vencimientos y estados |

- **Tipografía** (incluida en `frontend/fuentes/`, licencia SIL OFL, sin depender de internet):
  - **Fraunces** (serif variable): nombre de la marca, títulos de vista y de diálogos.
  - **IBM Plex Sans**: toda la interfaz, con cifras tabulares para montos.
  - **IBM Plex Mono**: solo datos de código (SKU, código de barras, lotes) y el ticket térmico.
- **Logo:** tres lotes apilados; el superior, en latón, es el que sale primero (FEFO).
- **Login:** escena de la bodega con su cortina metálica (ver §7).
- **Íconos:** de línea en SVG, dibujados a mano en `app.js` (sin librerías).
- **Etiquetas de estado:** en minúsculas, con un punto de color; los encabezados de tabla van en sentido de oración, sin mayúsculas sostenidas.
- **Movimiento:** ver §7.
- **Adaptable:** en pantallas angostas el menú y el resumen del POS se apilan y el panel del login se reduce.

## 7. Escena de acceso y movimiento

### Escena de acceso: "abrir la tienda"
El inicio de sesión reproduce el gesto con el que empieza el día en una bodega: subir la cortina metálica.

1. La tienda aparece cerrada y a oscuras; solo se ven la cortina (láminas de acero con grano, iluminadas por la calle) y su manija de latón con un destello cada pocos segundos.
2. El usuario sube la cortina **arrastrando** (mouse o dedo), con **un clic o toque** en la manija, o simplemente **escribiendo** (cualquier tecla abre la tienda, así el teclado y el lector de códigos nunca quedan bloqueados).
3. La cortina tiene física: sigue al dedo, tiembla un poco mientras se mueve, y al soltarla el muelle del tambor la termina de subir hasta el tope. Si se suelta muy abajo, cae por su peso y rebota contra el piso.
4. Al pasar un tercio de la altura, los tres fluorescentes se encienden con el parpadeo de un tubo real, cada uno a su tiempo; el letrero se ilumina, la luz se derrama sobre la vereda y aparece polvo flotando bajo los tubos.
5. El formulario entra como un panel de vidrio esmerilado sobre la estantería (dibujada en SVG, con frentes de producto y cenefas de precios).
6. Contraseña incorrecta o campos vacíos: el panel se sacude, como un campo de contraseña de macOS.
7. Al ingresar, la cámara "entra" a la tienda (acercamiento y desvanecido) y aparece la aplicación.
8. Al cerrar sesión (o por inactividad), la tienda se ve abierta, los tubos se apagan y la cortina baja de golpe.

### Movimiento dentro de la aplicación
Solo se anima lo que responde a una acción del usuario, con curvas de resorte (`--resorte`, `--resorte-vivo`, generadas a partir de un oscilador amortiguado) y únicamente `transform` y `opacity`:

| Momento | Animación |
| :--- | :--- |
| Cambiar de vista | El indicador del menú se desliza hasta la opción elegida; la vista entra cuando ya tiene sus datos. |
| Escanear un producto | La línea nueva entra con un destello de latón; si ya existía, solo destella. El total rueda hasta su nuevo valor. |
| Diálogos | Entran con resorte sobre un fondo desenfocado y salen con una copia que se desvanece (el diálogo real queda libre al instante, así no se retrasa ninguna operación). |
| Avisos | Entran desde abajo y salen hacia la derecha. |
| Venta registrada | El ticket sale de la ranura de una impresora térmica, avanzando a tirones cortos. |
| Dashboard | Los indicadores cuentan desde cero y las barras crecen una tras otra. |
| Botones | Se hunden levemente al presionarlos. |

Con `prefers-reduced-motion` todo esto se desactiva: la tienda aparece ya abierta y los cambios son instantáneos.

