# Especificación de Requisitos Funcionales — TrackStore

**Proyecto:** TrackStore — Sistema Integral de Gestión de Inventario, Trazabilidad por Lotes y Punto de Venta (POS)  
**Documentos de Referencia:** [ANALISIS_PROYECTO.md](ANALISIS_PROYECTO.md) | [MODELO_DATOS.md](MODELO_DATOS.md) | [TrackStore_Documento_Proyecto.txt](../TrackStore_Documento_Proyecto.txt) | [TrackStore_Requisitos_Seguridad.txt](../TrackStore_Requisitos_Seguridad.txt)  
**Numeración oficial:** Este documento es la **fuente única de numeración** de los RF (RF-01 a RF-18). Cualquier otro documento debe referenciar los RF con esta misma numeración.

---

## 0. Convenciones Generales del Negocio

Reglas transversales acordadas con el equipo (ver Decisiones 5 a 9 en `ANALISIS_PROYECTO.md`):

- **RN-00.1 (Moneda única):** Todas las operaciones se registran exclusivamente en **soles peruanos (PEN, símbolo `S/`)** con precisión de 2 decimales. No se admiten cobros en otras divisas.
- **RN-00.2 (Precios con IGV incluido):** El precio de venta del catálogo (`producto.precio_unitario`) **ya incluye el IGV**. El impuesto no se adiciona al cobrar; se desglosa a partir del total (ver RN-10.3).
- **RN-00.3 (Zona horaria):** Todas las marcas de tiempo se generan en el servidor con zona horaria `America/Lima` (UTC-05:00).
- **RN-00.4 (Lote vendible):** Un lote es **vendible** únicamente si cumple simultáneamente: `estado_activo = true`, `stock_actual > 0` y `fecha_vencimiento` **estrictamente posterior** a la fecha actual del servidor. Un lote que vence hoy ya no es vendible (alineado con RN-03 de `TrackStore_Requisitos_Seguridad.txt` y el semáforo rojo de RN-15.1).
- **RN-00.5 (Stock consolidado):** El stock total de un producto **no se almacena**; se calcula como la suma de `stock_actual` de sus lotes vendibles.

---

## 1. Proceso: Gestión de Accesos y Usuarios

### RF-01: Autenticación de Usuarios
- **Descripción:** El sistema debe autenticar la identidad de los usuarios mediante identificador único (usuario o correo) y contraseña, permitiendo el acceso únicamente ante credenciales válidas.
- **Reglas de Negocio:**
  - **RN-01.1:** Las contraseñas deben cifrarse mediante algoritmos de derivación de claves con salt seguro (`bcrypt` o `Argon2id`).
  - **RN-01.2:** Una cuenta inactiva o deshabilitada no puede iniciar sesión bajo ninguna circunstancia.
  - **RN-01.3 (Cierre por inactividad):** La sesión se invalida en el servidor tras **15 minutos** continuos de inactividad, exigiendo un nuevo inicio de sesión (fuente: `TrackStore_Requisitos_Seguridad.txt`, 5.1).
  - **RN-01.4 (Bloqueo por fuerza bruta)** *(Propuesta IA)*: Tras **5 intentos fallidos consecutivos**, la cuenta queda bloqueada temporalmente durante **15 minutos**. Cada intento fallido y cada bloqueo se registran en la auditoría con resultado `denegado`.
- **Criterio de Verificación:**
  - *Dado* un usuario registrado y activo, *cuando* ingresa sus credenciales correctas, *entonces* el sistema le otorga acceso y carga su perfil correspondiente.
  - *Dado* un intento con contraseña errónea o usuario inexistente, *cuando* se solicita el ingreso, *entonces* el sistema deniega el acceso con un mensaje genérico sin revelar qué dato falló.

### RF-02: Administración de Cuentas y Asignación de Roles (RBAC)
- **Descripción:** El sistema debe permitir al Administrador crear, modificar datos, asignar roles predefinidos (`Administrador`, `Almacenero`, `Cajero`) y deshabilitar lógicamente usuarios.
- **Reglas de Negocio:**
  - **RN-02.1:** No se permite la eliminación física de registros de usuarios para preservar la integridad referencial de auditoría; únicamente se deshabilitan.
  - **RN-02.2:** Debe existir permanentemente al menos un usuario activo con rol de Administrador.
- **Criterio de Verificación:**
  - *Dado* un usuario con rol de Administrador, *cuando* asigna el rol de Cajero a un nuevo colaborador, *entonces* el servidor restringe a dicho usuario de acceder a módulos administrativos o de compras.

---

## 2. Proceso: Gestión de Catálogo y Consulta de Mercadería

### RF-03: Catálogo Maestro de Productos
- **Descripción:** El sistema debe permitir registrar y actualizar productos con sus datos base: código de barras, SKU, nombre, descripción, categoría, precio de venta unitario y umbral de stock mínimo de seguridad.
- **Reglas de Negocio:**
  - **RN-03.1:** El código de barras y el SKU deben ser valores únicos en todo el sistema.
  - **RN-03.2:** El precio de venta unitario y el stock mínimo deben ser valores numéricos estrictamente mayores a cero.
  - **RN-03.3:** El precio de venta unitario se expresa en soles e incluye IGV (RN-00.1, RN-00.2).
  - **RN-03.4:** Los productos no se eliminan físicamente; se descontinúan con `estado_activo = false` y dejan de aparecer en el POS.
- **Criterio de Verificación:**
  - *Dado* un formulario de producto, *cuando* se intenta guardar un código de barras ya existente, *entonces* el sistema rechaza la operación e indica la duplicidad.

### RF-04: Búsqueda y Filtrado Dinámico de Inventario
- **Descripción:** El sistema debe ofrecer búsqueda en tiempo real de artículos mediante texto (nombre/SKU), categoría, estado de stock y captura directa por escáner de código de barras.
- **Reglas de Negocio:**
  - **RN-04.1:** Al leer un código de barras mediante escáner HID, el sistema debe ubicar el producto exacto de forma instantánea.
  - **RN-04.2:** El filtro por "estado de stock" utiliza el stock consolidado (RN-00.5) comparado contra `stock_minimo`: *agotado* (0), *crítico* (≤ `stock_minimo`) y *normal* (> `stock_minimo`).
- **Criterio de Verificación:**
  - *Dado* el escaneo de un código de barras en el buscador, *cuando* se completa la lectura, *entonces* el sistema muestra la ficha del producto y la suma total de existencias en menos de 200 ms.

---

## 3. Proceso: Recepción y Trazabilidad de Lotes (Entradas)

### RF-05: Recepción y Alta de Lote de Mercadería
- **Descripción:** El sistema debe registrar la entrada física de mercadería vinculándola a un producto existente, capturando: código de lote del fabricante, cantidad física ingresada, costo unitario de adquisición y fecha de vencimiento.
- **Reglas de Negocio:**
  - **RN-05.1:** La fecha de caducidad debe ser obligatoriamente posterior a la fecha actual de registro.
  - **RN-05.2:** La cantidad ingresada debe ser un entero positivo mayor a cero.
  - **RN-05.3:** Cada entrada crea el lote con `stock_actual = cantidad_ingresada`. El stock consolidado del producto se recalcula automáticamente por suma (RN-00.5), sin columna adicional que mantener.
  - **RN-05.4:** El código de lote del fabricante no puede repetirse para un mismo producto (unicidad compuesta producto + código de lote).
- **Criterio de Verificación:**
  - *Dado* un lote con fecha de caducidad pasada, *cuando* el operador intenta registrar el alta, *entonces* el sistema bloquea el guardado e informa que no se admite mercadería vencida.

---

## 4. Proceso: Control de Caja y Turnos

### RF-06: Apertura y Cierre de Turno de Caja (Arqueo)
- **Descripción:** El sistema debe gestionar el ciclo de caja por cajero, registrando la apertura con un fondo inicial en efectivo y el cierre de turno con declaración de saldo físico.
- **Reglas de Negocio:**
  - **RN-06.1:** Un cajero no puede procesar ventas si no cuenta con un turno de caja formalmente abierto.
  - **RN-06.2:** Al cerrar turno, el cajero realiza un arqueo ciego (declara el efectivo físico sin ver previamente el monto teórico acumulado por el sistema).
  - **RN-06.3:** El sistema calcula y registra la discrepancia (faltante o sobrante) visible únicamente para el Administrador.
  - **RN-06.4:** Un cajero solo puede tener un turno abierto a la vez, y una caja física solo puede alojar un turno abierto a la vez.
  - **RN-06.5:** El efectivo teórico del turno se calcula al cierre como: `monto_inicial` + Σ(efectivo cobrado − vuelto entregado) de las ventas del turno **en estado `emitida`** (las ventas anuladas antes del cierre se excluyen).
- **Criterio de Verificación:**
  - *Dado* un cajero sin caja abierta, *cuando* intenta agregar productos a una venta, *entonces* el sistema le exige abrir turno con el monto de fondo inicial.

---

## 5. Proceso: Venta en Punto de Venta (POS) y Despacho

### RF-07: Despacho Asistido por Algoritmo FEFO (First Expired, First Out)
- **Descripción:** Al agregar un producto a la venta, el sistema debe sugerir y precargar automáticamente las unidades provenientes del lote con la fecha de caducidad más cercana disponible.
- **Reglas de Negocio:**
  - **RN-07.1:** Solo se pueden asignar lotes vendibles (RN-00.4). Los lotes vencidos o que vencen hoy están completamente bloqueados y no pueden ser seleccionados.
  - **RN-07.2:** Si la cantidad solicitada excede el stock del lote más antiguo, el sistema debe fragmentar el despacho consumiendo el lote siguiente más próximo a vencer.
- **Criterio de Verificación:**
  - *Dado* un producto con Lote A (vence en 10 días, stock 5) y Lote B (vence en 30 días, stock 10), *cuando* se solicitan 7 unidades, *entonces* el sistema asigna 5 unidades de Lote A y 2 unidades de Lote B.

### RF-08: Selección Manual de Lote Alternativo
- **Descripción:** El sistema debe permitir al operador cambiar manualmente el lote asignado si las condiciones físicas del cliente o la estantería lo requieren.
- **Reglas de Negocio:**
  - **RN-08.1:** El lote seleccionado manualmente debe ser vendible (RN-00.4).
  - **RN-08.2 (Partición en selección manual):** Si el lote elegido manualmente no cubre la cantidad solicitada, el sistema asigna todas sus unidades disponibles y **completa el saldo con el siguiente lote vendible según FEFO**, generando líneas de detalle separadas. El operador puede volver a cambiar manualmente el lote de esas líneas adicionales (Decisión 9).
  - **RN-08.3:** La selección manual está permitida al Cajero y al Administrador sin requerir autorización adicional (Decisión 3, que reemplaza a RN-02 de `TrackStore_Requisitos_Seguridad.txt`).
- **Criterio de Verificación:**
  - *Dado* un producto en el carrito POS, *cuando* el cajero despliega la lista de lotes y elige uno diferente al sugerido por FEFO, *entonces* el sistema valida que tenga stock y actualiza la asignación de la venta.
  - *Dado* que el cajero elige manualmente el Lote C (stock 3) para una línea de 5 unidades, *cuando* confirma la selección, *entonces* el sistema asigna 3 unidades del Lote C y 2 unidades del lote vendible más próximo a vencer.

### RF-09: Descuento Atómico y Control Concurrente de Existencias
- **Descripción:** Al confirmar una transacción de venta, el sistema debe bloquear y descontar de manera atómica las existencias de los lotes seleccionados.
- **Reglas de Negocio:**
  - **RN-09.1 (Inviolabilidad de Stock Negativo):** Ninguna operación puede dejar el stock de un lote en valores negativos. Si durante el proceso otro usuario agotó el lote, la transacción debe cancelarse con rollback.
  - **RN-09.2 (Bloqueo pesimista ordenado)** *(Propuesta IA)*: Los lotes involucrados se bloquean con `SELECT ... FOR UPDATE` **siempre en orden ascendente de `lote.id`**, para evitar interbloqueos (*deadlocks*) entre dos ventas concurrentes que comparten lotes.
- **Criterio de Verificación:**
  - *Dado* un lote con 1 sola unidad y dos cajas intentando venderla al mismo instante, *cuando* ambas envían la venta, *entonces* el sistema procesa exitosamente la primera y rechaza la segunda por stock insuficiente sin corromper los datos.

---

## 6. Proceso: Comprobantes de Pago y Liquidación

### RF-10: Emisión de Boleta de Venta en Formato Ticket
- **Descripción:** El sistema debe generar una boleta de venta simple con diseño de ticket térmico, asignando una foliación secuencial única e irrepetible.
- **Reglas de Negocio:**
  - **RN-10.1:** La foliación debe ser estrictamente correlativa y **sin saltos** (ej. TCK-000001, TCK-000002). *(Propuesta IA)*: Como las secuencias del motor pueden dejar huecos ante un `ROLLBACK`, el número se obtiene bloqueando con `FOR UPDATE` el contador de la entidad `serie_comprobante` dentro de la misma transacción de la venta.
  - **RN-10.2:** El ticket debe contener: fecha/hora, número de ticket, cajero responsable, cliente (o la leyenda **"Cliente: Público general"** en ventas anónimas), detalle de productos/lotes, base imponible, IGV, total en soles y desglose de pago.
  - **RN-10.3 (Desglose del IGV):** Dado que los precios incluyen IGV (RN-00.2): `monto_total` = Σ subtotales de las líneas; `monto_subtotal` (base imponible) = `redondear(monto_total / (1 + tasa_impuesto), 2)`; `monto_impuesto` = `monto_total − monto_subtotal`. La tasa vigente (18 % en 2026) es un **parámetro configurable** y se congela en cada venta para preservar el histórico.
  - **RN-10.4 (Venta anónima):** El cliente es **opcional**. Si no se identifica, la venta se registra sin cliente asociado (Decisión 5).
- **Criterio de Verificación:**
  - *Dado* el cierre de una venta, *cuando* se confirma la transacción, *entonces* se genera la boleta con el siguiente número de folio y queda disponible para su impresión o visor digital.

### RF-11: Registro y Liquidación Multimodal de Pagos
- **Descripción:** El sistema debe registrar cobros mediante efectivo, tarjeta de débito/crédito y transferencias digitales, calculando automáticamente el cambio o vuelto cuando corresponda.
- **Reglas de Negocio:**
  - **RN-11.1:** La suma de los montos abonados debe ser igual o superior al total de la venta; no se permite cerrar ventas con saldos pendientes.
  - **RN-11.2:** En pagos en efectivo, el sistema debe calcular con precisión decimal: $\text{Vuelto} = \text{Monto Recibido} - \text{Monto Aplicado}$.
  - **RN-11.3:** Solo el medio `efectivo` genera vuelto. En tarjetas y transferencias el monto recibido es igual al monto aplicado (vuelto = 0).
  - **RN-11.4:** Todos los cobros se registran en soles (RN-00.1).
- **Criterio de Verificación:**
  - *Dado* un total de S/ 35.00 y un pago de S/ 50.00 en efectivo, *cuando* se registra el cobro, *entonces* el sistema indica un vuelto de S/ 15.00 y liquida la transacción.
  - *Dado* un total de S/ 80.00 pagado con S/ 50.00 en tarjeta y S/ 40.00 en efectivo, *cuando* se registra el cobro, *entonces* el sistema aplica S/ 30.00 al efectivo y entrega S/ 10.00 de vuelto.

### RF-12: Anulación Controlada de Ventas
- **Descripción:** El sistema debe permitir la anulación total de una venta concretada, cancelando el comprobante emitido y revirtiendo automáticamente las existencias a los lotes originales.
- **Reglas de Negocio:**
  - **RN-12.1:** La anulación es una operación restringida exclusivamente a usuarios con rol de Administrador.
  - **RN-12.2:** La anulación exige el ingreso obligatorio de un motivo o justificación.
  - **RN-12.3:** El comprobante no se elimina físicamente; cambia su estado a `anulada` y se genera el respectivo registro de auditoría.
  - **RN-12.4 (Plazo de anulación):** Solo se pueden anular ventas dentro de los **10 días calendario** siguientes a su fecha y hora de emisión (Decisión 7). El servidor rechaza la anulación fuera de plazo.
  - **RN-12.5 (Anulación posterior al cierre de turno)** *(Propuesta IA)*: Si la venta pertenece a un turno ya cerrado, el arqueo de ese turno **no se modifica** (es un registro histórico). La anulación se reporta en el dashboard como "anulación posterior al cierre" para conciliación del Administrador.
  - **RN-12.6:** El stock se devuelve al lote original aunque este ya no sea vendible (p. ej. vencido); en ese caso, las unidades deberán darse de baja mediante RF-13.
- **Criterio de Verificación:**
  - *Dado* un Administrador que anula el Ticket #123 por error de digitación, *cuando* confirma la anulación, *entonces* los artículos regresan exactamente a los lotes de donde salieron y el ticket figura como anulado.
  - *Dado* un ticket emitido hace 11 días, *cuando* el Administrador intenta anularlo, *entonces* el servidor rechaza la operación por exceder el plazo de 10 días y registra el intento como `denegado` en la auditoría.

---

## 7. Proceso: Control de Mermas y Desincorporaciones

### RF-13: Ajuste de Inventario por Merma o Caducidad
- **Descripción:** El sistema debe registrar la salida no comercial de productos dañados, rotos o que alcanzaron su fecha de vencimiento en almacén.
- **Reglas de Negocio:**
  - **RN-13.1:** Acción exclusiva del Administrador con motivo obligatorio (`Vencimiento`, `Rotura`, `Deterioro`).
  - **RN-13.2:** El stock del lote seleccionado se reduce y el costo total de los artículos dados de baja se imputa contablemente a pérdidas operativas.
  - **RN-13.3:** La cantidad dada de baja no puede superar el `stock_actual` del lote (RN-09.1). A diferencia de la venta, **sí se permite** registrar mermas sobre lotes vencidos.
- **Criterio de Verificación:**
  - *Dado* un lote con 3 unidades caducadas, *cuando* el Administrador registra el ajuste por merma, *entonces* el stock se descuenta y se registra el evento en los reportes de mermas.

---

## 8. Proceso: Auditoría Forense y Analítica

### RF-14: Bitácora Inmutable de Auditoría
- **Descripción:** El sistema debe capturar automáticamente en segundo plano cada operación crítica realizada (inicio de sesión, ingresos de lote, ventas, anulaciones y mermas).
- **Reglas de Negocio:**
  - **RN-14.1:** Registro estructurado: fecha/hora exacta del servidor, usuario responsable, acción ejecutada, entidad afectada, resultado y detalle del cambio (valor anterior vs. nuevo).
  - **RN-14.2:** Queda terminantemente prohibido registrar contraseñas o hashes en la bitácora.
- **Criterio de Verificación:**
  - *Dado* cualquier usuario que complete una anulación o modificación, *cuando* se confirma la acción, *entonces* aparece de forma inmediata un nuevo registro inmutable en la bitácora.

### RF-15: Dashboard Gráfico y Métricas de Negocio
- **Descripción:** El sistema debe presentar un panel visual con estadísticas clave: volumen de ventas en el tiempo, ticket promedio, margen bruto estimado, artículos más vendidos, productos estancados, productos bajo stock mínimo, mermas del periodo, anulaciones posteriores al cierre y semáforo preventivo de vencimientos.
- **Reglas de Negocio:**
  - **RN-15.1:** Semáforo de vencimiento: Verde (> 30 días de vigencia), Amarillo (entre 1 y 30 días de vencer), Rojo (caducado o vence hoy).
  - **RN-15.2:** Las métricas de ventas excluyen las ventas en estado `anulada`.
  - **RN-15.3:** El margen bruto estimado se calcula como Σ(subtotal de línea − cantidad × `lote.costo_unitario`) de las líneas vendidas (fuente: RF-10 de `TrackStore_Documento_Proyecto.txt`).
- **Criterio de Verificación:**
  - *Dado* el ingreso de un Administrador al dashboard, *cuando* carga la vista, *entonces* se muestran los gráficos actualizados a partir de los datos consolidados de la base de datos.

---

## 9. Proceso: Mantenimiento de Datos Maestros

### RF-16: Registro y Actualización de Clientes
- **Descripción:** El sistema debe permitir registrar, consultar, actualizar y deshabilitar lógicamente clientes para asociarlos opcionalmente a una venta (Proceso Transaccional 1).
- **Rol(es) autorizado(s):** Administrador, Cajero.
- **Reglas de Negocio:**
  - **RN-16.1:** Tipos de documento admitidos: `DNI` (8 dígitos numéricos), `RUC` (11 dígitos numéricos), `CE` (carné de extranjería, hasta 12 caracteres alfanuméricos) y `PASAPORTE` (hasta 12 caracteres alfanuméricos).
  - **RN-16.2:** La combinación tipo de documento + número de documento es única en el sistema.
  - **RN-16.3:** Registrar un cliente **no es obligatorio** para vender: la venta anónima se registra sin cliente (RN-10.4).
  - **RN-16.4:** Los clientes no se eliminan físicamente; se deshabilitan con `estado_activo = false`.
- **Criterio de Verificación:**
  - *Dado* un cajero en el POS, *cuando* registra un cliente con un DNI de 7 dígitos, *entonces* el sistema rechaza el registro indicando el formato inválido.

### RF-17: Gestión de Categorías de Productos *(Propuesta IA)*
- **Descripción:** El sistema debe permitir crear, editar y deshabilitar categorías para clasificar el catálogo.
- **Rol(es) autorizado(s):** Administrador, Almacenero.
- **Reglas de Negocio:**
  - **RN-17.1:** El nombre de la categoría es único.
  - **RN-17.2:** No se puede deshabilitar una categoría que tenga productos activos asociados.
- **Criterio de Verificación:**
  - *Dado* una categoría con productos activos, *cuando* se intenta deshabilitarla, *entonces* el sistema rechaza la operación e indica cuántos productos dependen de ella.

### RF-18: Gestión de Cajas (Terminales POS) *(Propuesta IA)*
- **Descripción:** El sistema debe permitir registrar, editar y deshabilitar las cajas físicas donde se abren turnos.
- **Rol(es) autorizado(s):** Administrador.
- **Reglas de Negocio:**
  - **RN-18.1:** El código de caja es único (ej. `CAJA-01`).
  - **RN-18.2:** No se puede deshabilitar una caja que tenga un turno abierto.
- **Criterio de Verificación:**
  - *Dado* que `CAJA-02` tiene un turno abierto, *cuando* el Administrador intenta deshabilitarla, *entonces* el sistema rechaza la operación.

---

## 10. Matriz Resumen de Requisitos Funcionales

| Código | Requisito | Rol(es) autorizado(s) | Prioridad |
| :---: | :--- | :--- | :---: |
| RF-01 | Autenticación de usuarios | Todos | Alta |
| RF-02 | Administración de cuentas y roles | Administrador | Alta |
| RF-03 | Catálogo maestro de productos | Administrador, Almacenero | Alta |
| RF-04 | Búsqueda y filtrado de inventario | Todos | Alta |
| RF-05 | Recepción y alta de lotes | Administrador, Almacenero | Alta |
| RF-06 | Apertura y cierre de turno de caja (arqueo) | Administrador, Cajero | Alta |
| RF-07 | Despacho asistido por FEFO | Sistema (en venta) | Alta |
| RF-08 | Selección manual de lote | Administrador, Cajero | Media |
| RF-09 | Descuento atómico y control concurrente | Administrador, Cajero | Alta |
| RF-10 | Emisión de boleta en formato ticket | Administrador, Cajero | Alta |
| RF-11 | Registro multimodal de pagos | Administrador, Cajero | Alta |
| RF-12 | Anulación controlada de ventas (≤ 10 días) | Administrador | Alta |
| RF-13 | Ajuste por merma o caducidad | Administrador | Alta |
| RF-14 | Bitácora inmutable de auditoría | Administrador (consulta) | Alta |
| RF-15 | Dashboard de métricas | Administrador | Media |
| RF-16 | Registro y actualización de clientes | Administrador, Cajero | Media |
| RF-17 | Gestión de categorías *(Propuesta IA)* | Administrador, Almacenero | Media |
| RF-18 | Gestión de cajas *(Propuesta IA)* | Administrador | Baja |
