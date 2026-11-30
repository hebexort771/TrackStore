# Modelo de Datos — TrackStore

**Sistema Integral de Gestión de Inventario, Trazabilidad por Lotes y Punto de Venta (POS)**  
**Documentos de Referencia:**  
- [ANALISIS_PROYECTO.md](ANALISIS_PROYECTO.md)  
- [REQUISITOS_FUNCIONALES.md](REQUISITOS_FUNCIONALES.md)  
- [REQUISITOS_NO_FUNCIONALES.md](REQUISITOS_NO_FUNCIONALES.md)  

---

## 1. Entidades identificadas

A partir del análisis de la problemática, los requerimientos de seguridad y los ocho procesos transaccionales establecidos para TrackStore, se han identificado catorce (14) entidades conceptuales y lógicas. La numeración de RF corresponde a `REQUISITOS_FUNCIONALES.md`. Todas las entidades cuentan con respaldo funcional en los documentos del proyecto; aquellas propuestas para garantizar normalización o control físico concurrente se señalan explícitamente como **Propuesta IA**.

| # | Entidad (snake_case) | Requisito Funcional / Proceso que la Justifica | Propósito y Responsabilidad en el Negocio |
| :-: | :--- | :--- | :--- |
| 1 | `rol` | **RF-01, RF-02, RNF-08** | Catálogo maestro de perfiles de acceso (Administrador, Almacenero, Cajero) para el control de autorización basado en roles (RBAC). |
| 2 | `usuario` | **RF-01, RF-02, RNF-07** | Almacena las cuentas del personal, datos personales, credenciales criptográficas (`password_hash`) y estado de vigencia (baja lógica). |
| 3 | `categoria` *(Propuesta IA)* | **RF-03, RF-17, RNF-01** | Clasificación taxonómica de los artículos para optimizar búsquedas, reportes y asegurar la Tercera Forma Normal (3FN). |
| 4 | `producto` | **RF-03, RF-04, RNF-01** | Catálogo maestro de artículos con código de barras, SKU único, nombre, descripción, precio unitario de venta y umbral de stock mínimo. |
| 5 | `lote` | **RF-05, RF-07, RF-08, RF-09, RF-12, RF-13** | Trazabilidad por lote del fabricante, costo de adquisición, fecha de vencimiento, cantidad ingresada y stock disponible para despacho FEFO. |
| 6 | `caja` *(Propuesta IA)* | **RF-06, RF-18, RNF-06** | Identifica el punto de venta o terminal física en la tienda, permitiendo concurrencia de múltiples terminales en red local. |
| 7 | `turno_caja` | **RF-06, RF-11** | Gestiona el ciclo de caja por cajero (apertura con fondo inicial, horas de turno, arqueo ciego y cálculo de diferencias de dinero físico). |
| 8 | `cliente` | **Proceso Transaccional 1, RF-16, RF-10** | Maestro de compradores para emisión de tickets y fidelización del historial de consumos. Su uso en la venta es opcional (venta anónima). |
| 9 | `venta` | **RF-09, RF-10, RF-12** | Cabecera transaccional del ticket/boleta con foliación correlativa única, importes totales, estado de la transacción y datos de anulación. |
| 10 | `detalle_venta` | **RF-07, RF-08, RF-09, RF-10, RF-12** | Entidad asociativa (resuelve N:M entre `venta` y `lote`). Registra el lote exacto despachado, cantidad, precio unitario congelado y subtotal. |
| 11 | `pago` | **RF-11** | Liquidación multimodal de la venta (efectivo con cálculo automático de vuelto, tarjetas de débito/crédito, transferencias bancarias). |
| 12 | `merma` | **RF-13** | Registro de desincorporación y ajuste de inventario por caducidad, rotura o deterioro, con justificación y cálculo de pérdidas operativas. |
| 13 | `auditoria` | **RF-14, RNF-10** | Bitácora inmutable (append-only) de eventos forenses: marca de tiempo, operador, acción, entidad impactada, estado previo y posterior. |
| 14 | `serie_comprobante` *(Propuesta IA)* | **RF-10 (RN-10.1)** | Contador de foliación por serie (`TCK`). Se bloquea con `FOR UPDATE` dentro de la venta para garantizar numeración correlativa **sin saltos**, que una secuencia del motor no garantiza ante un `ROLLBACK`. |

---

## 2. Diccionario de datos

Para cada entidad se presentan sus atributos utilizando exclusivamente nombres en minúsculas con formato `snake_case`, tipos de datos conceptuales (`texto`, `entero`, `decimal`, `fecha`, `fecha_hora` o `booleano`). *(Propuesta IA)*: los antiguos pares de columnas `fecha_x` + `hora_x` se unifican en un único atributo `fecha_hora_x` (`TIMESTAMPTZ` en PostgreSQL, zona `America/Lima`), lo que simplifica ordenamientos, filtros por rango y el cálculo del plazo de 10 días de anulación. Todos los importes `decimal` están en soles con 2 decimales (`NUMERIC(12,2)`), obligatoriedad, unicidad y reglas de validación de negocio.

### 2.1 Entidad: `rol`
Gestiona los perfiles de acceso autorizados en el sistema.

| Atributo | Tipo Conceptual | Obligatorio | Unicidad | Regla de Validación / Descripción |
| :--- | :--- | :---: | :---: | :--- |
| `id` | entero | Sí | Único (PK) | Identificador autonumérico secuencial positivo (> 0). |
| `nombre` | texto | Sí | Único | Nombre del rol en minúsculas. Valores válidos: `'administrador'`, `'almacenero'`, `'cajero'`. Máximo 30 caracteres. |
| `descripcion` | texto | No | No único | Descripción funcional del alcance de permisos del rol. Máximo 150 caracteres. |
| `estado_activo` | booleano | Sí | No único | Estado de vigencia del rol (`true` = activo, `false` = deshabilitado). Por defecto `true`. |

### 2.2 Entidad: `usuario`
Representa a los colaboradores que interactúan con el sistema bajo el esquema RBAC.

| Atributo | Tipo Conceptual | Obligatorio | Unicidad | Regla de Validación / Descripción |
| :--- | :--- | :---: | :---: | :--- |
| `id` | entero | Sí | Único (PK) | Identificador autonumérico secuencial positivo (> 0). |
| `rol_id` | entero | Sí | No único (FK) | Llave foránea hacia `rol.id`. Debe corresponder a un rol activo existente. |
| `username` | texto | Sí | Único | Nombre de usuario alfanumérico sin espacios (4 a 30 caracteres). Utilizado en autenticación. |
| `email` | texto | Sí | Único | Formato de correo electrónico estándar (RFC 5322). Máximo 100 caracteres. |
| `password_hash` | texto | Sí | No único | Cadena hash criptográfica (`bcrypt` con coste >= 12 o `Argon2id`). **Nunca texto plano (RNF-07)**. |
| `nombre_completo` | texto | Sí | No único | Nombres y apellidos del colaborador. Longitud mínima 3, máxima 100 caracteres. |
| `estado_activo` | booleano | Sí | No único | Estado de la cuenta. `true` = activa, `false` = deshabilitada. Baja lógica obligatoria (RN-02.1). |
| `intentos_fallidos` | entero | Sí | No único | *(Propuesta IA)* Contador de intentos de inicio de sesión fallidos consecutivos. Se reinicia a 0 al ingresar correctamente. Por defecto 0 (RN-01.4). |
| `bloqueado_hasta` | fecha_hora | No | No único | *(Propuesta IA)* Fin del bloqueo temporal por fuerza bruta. Nulo si la cuenta no está bloqueada (RN-01.4). |
| `fecha_hora_creacion` | fecha_hora | Sí | No único | Fecha y hora en la que se registra la cuenta en el sistema. |

### 2.3 Entidad: `categoria` *(Propuesta IA)*
Clasificación temática de los productos para organización de catálogo y optimización de búsquedas.

| Atributo | Tipo Conceptual | Obligatorio | Unicidad | Regla de Validación / Descripción |
| :--- | :--- | :---: | :---: | :--- |
| `id` | entero | Sí | Único (PK) | Identificador autonumérico secuencial positivo (> 0). |
| `nombre` | texto | Sí | Único | Nombre de la categoría (ej. `'Lácteos'`, `'Bebidas'`, `'Limpieza'`). 3 a 50 caracteres. |
| `descripcion` | texto | No | No único | Alcance o notas de la categoría. Máximo 200 caracteres. |
| `estado_activo` | booleano | Sí | No único | Indica si la categoría está disponible en catálogos y filtros. Por defecto `true`. |

### 2.4 Entidad: `producto`
Catálogo maestro de artículos comerciales.

| Atributo | Tipo Conceptual | Obligatorio | Unicidad | Regla de Validación / Descripción |
| :--- | :--- | :---: | :---: | :--- |
| `id` | entero | Sí | Único (PK) | Identificador autonumérico secuencial positivo (> 0). |
| `categoria_id` | entero | Sí | No único (FK) | Llave foránea hacia `categoria.id`. Categoría a la que pertenece el producto. |
| `codigo_barras` | texto | Sí | Único | Código escaneable (EAN-13, Code128). Solo dígitos o alfanumérico sin espacios. Indexado (RNF-01). |
| `sku` | texto | Sí | Único | Identificador interno de inventario. Alfanumérico en mayúsculas (RN-03.1). |
| `nombre` | texto | Sí | No único | Denominación comercial del producto. Longitud de 3 a 100 caracteres. |
| `descripcion` | texto | No | No único | Ficha técnica, presentación o contenido neto. Máximo 255 caracteres. |
| `precio_unitario` | decimal | Sí | No único | Precio de venta al público en soles, **IGV incluido** (Decisión 6). Valor estrictamente positivo (> 0.00) con 2 decimales (RN-03.2, RN-03.3). |
| `stock_minimo` | entero | Sí | No único | Umbral crítico de reposición. Valor entero estrictamente positivo (> 0) (RN-03.2). |
| `estado_activo` | booleano | Sí | No único | Control de vigencia comercial (`true` = disponible, `false` = descontinuado). Por defecto `true`. |

### 2.5 Entidad: `lote`
Registro de existencias físicas individualizadas por partida de producción y fecha de expiración.

| Atributo | Tipo Conceptual | Obligatorio | Unicidad | Regla de Validación / Descripción |
| :--- | :--- | :---: | :---: | :--- |
| `id` | entero | Sí | Único (PK) | Identificador autonumérico secuencial positivo (> 0). |
| `producto_id` | entero | Sí | No único (FK) | Llave foránea hacia `producto.id`. Producto correspondiente a la partida. |
| `usuario_id` | entero | Sí | No único (FK) | Llave foránea hacia `usuario.id`. Operador (Almacenero/Admin) que recepcionó la mercadería. |
| `codigo_lote` | texto | Sí | Único compuesto (`producto_id`, `codigo_lote`) | Código impreso por el fabricante. Obligatorio (3 a 40 caracteres). No puede repetirse para el mismo producto (RN-05.4). |
| `fecha_fabricacion` | fecha | No | No único | Fecha de elaboración del lote indicada por el proveedor (si aplica). |
| `fecha_vencimiento` | fecha | Sí | No único | Fecha de caducidad. **Debe ser estrictamente posterior a la fecha de `fecha_hora_ingreso` (RN-05.1)**. Indexada junto con `producto_id` para la consulta FEFO. |
| `cantidad_ingresada` | entero | Sí | No único | Cantidad física recibida en almacén. Entero positivo mayor a cero (> 0) (RN-05.2). |
| `stock_actual` | entero | Sí | No único | Existencias disponibles vigentes. Entero >= 0 y <= `cantidad_ingresada` (RN-09.1). |
| `costo_unitario` | decimal | Sí | No único | Costo de adquisición por unidad. Valor decimal positivo (> 0.00). |
| `fecha_hora_ingreso` | fecha_hora | Sí | No único | Fecha y hora en que el lote ingresó físicamente al sistema. |
| `estado_activo` | booleano | Sí | No único | Bloqueo administrativo manual del lote (ej. retiro sanitario). Por defecto `true`. **No** se cambia automáticamente al agotarse: la disponibilidad se deriva de la regla de *lote vendible* (RN-00.4: `estado_activo` y `stock_actual > 0` y `fecha_vencimiento` > hoy). Así, una anulación que devuelve stock no requiere reactivar el lote. |

### 2.6 Entidad: `caja` *(Propuesta IA)*
Punto de venta físico o terminal de atención.

| Atributo | Tipo Conceptual | Obligatorio | Unicidad | Regla de Validación / Descripción |
| :--- | :--- | :---: | :---: | :--- |
| `id` | entero | Sí | Único (PK) | Identificador autonumérico secuencial positivo (> 0). |
| `codigo_caja` | texto | Sí | Único | Código visible del terminal (ej. `'CAJA-01'`, `'CAJA-02'`) (RN-18.1). |
| `descripcion` | texto | No | No único | Ubicación física o referencia del terminal (ej. `'Mostrador Principal'`). |
| `estado_activo` | booleano | Sí | No único | Indica si la terminal está operativa para abrir turnos. Por defecto `true`. |

### 2.7 Entidad: `turno_caja`
Sesión operativa y control de arqueo de caja por cajero.

| Atributo | Tipo Conceptual | Obligatorio | Unicidad | Regla de Validación / Descripción |
| :--- | :--- | :---: | :---: | :--- |
| `id` | entero | Sí | Único (PK) | Identificador autonumérico secuencial positivo (> 0). |
| `caja_id` | entero | Sí | No único (FK) | Llave foránea hacia `caja.id`. Terminal donde se ejecuta el turno. |
| `usuario_id` | entero | Sí | No único (FK) | Llave foránea hacia `usuario.id`. Cajero titular responsable de la sesión. |
| `fecha_hora_apertura` | fecha_hora | Sí | No único | Fecha y hora exacta de apertura del turno. |
| `monto_inicial` | decimal | Sí | No único | Fondo fijo en efectivo para cambio. Decimal mayor o igual a cero (>= 0.00). |
| `fecha_hora_cierre` | fecha_hora | No | No único | Fecha y hora de cierre del turno (nulo mientras esté abierto). |
| `monto_ventas_sistema` | decimal | No | No único | Efectivo neto cobrado (efectivo aplicado, ya descontado el vuelto) de las ventas del turno en estado `emitida`, calculado y congelado al cierre (RN-06.5). |
| `monto_declarado` | decimal | No | No único | Monto físico contado por el cajero en arqueo ciego (RN-06.2). |
| `diferencia` | decimal | No | No único | Discrepancia calculada (`monto_declarado - (monto_inicial + monto_ventas_sistema)`). Puede ser negativo o positivo (RN-06.3). |
| `estado` | texto | Sí | No único | Estado del turno: `'abierto'` o `'cerrado'`. Un usuario solo puede tener un turno abierto **y** una caja solo puede tener un turno abierto (RN-06.4), garantizado con índices únicos parciales `WHERE estado = 'abierto'`. |

### 2.8 Entidad: `cliente`
Datos de compradores para comprobantes y trazabilidad de consumo.

| Atributo | Tipo Conceptual | Obligatorio | Unicidad | Regla de Validación / Descripción |
| :--- | :--- | :---: | :---: | :--- |
| `id` | entero | Sí | Único (PK) | Identificador autonumérico secuencial positivo (> 0). |
| `tipo_documento` | texto | Sí | No único | Tipo de identificación: `'DNI'`, `'RUC'`, `'CE'`, `'PASAPORTE'` (RN-16.1). Se elimina `'SIN_DOCUMENTO'`: la venta anónima no requiere registro de cliente (Decisión 5). |
| `numero_documento` | texto | Sí | Único compuesto (`tipo_documento`, `numero_documento`) | DNI: 8 dígitos; RUC: 11 dígitos; CE y PASAPORTE: hasta 12 caracteres alfanuméricos (RN-16.1, RN-16.2). |
| `nombres_razon_social` | texto | Sí | No único | Nombre y apellido o razón social de la persona natural/jurídica (mínimo 3 caracteres). |
| `telefono` | texto | No | No único | Número telefónico de contacto (7 a 15 dígitos). |
| `email` | texto | No | No único | Correo electrónico para remisión digital de comprobantes. |
| `direccion` | texto | No | No único | Domicilio fiscal o comercial del cliente. |
| `estado_activo` | booleano | Sí | No único | Estado del registro. Por defecto `true`. |
| `fecha_hora_registro` | fecha_hora | Sí | No único | Fecha y hora en la que se registra al cliente en la base de datos. |

### 2.9 Entidad: `venta`
Cabecera del comprobante comercial de venta emitido en el POS.

| Atributo | Tipo Conceptual | Obligatorio | Unicidad | Regla de Validación / Descripción |
| :--- | :--- | :---: | :---: | :--- |
| `id` | entero | Sí | Único (PK) | Identificador autonumérico secuencial positivo (> 0). |
| `turno_caja_id` | entero | Sí | No único (FK) | Llave foránea hacia `turno_caja.id`. Turno activo bajo el cual se realiza la venta (RN-06.1). |
| `usuario_id` | entero | Sí | No único (FK) | Cajero que emite la venta. **FK compuesta** (`turno_caja_id`, `usuario_id`) → `turno_caja` (`id`, `usuario_id`), de modo que siempre coincide con el titular del turno (ver 6.1). |
| `cliente_id` | entero | No | No único (FK) | Llave foránea hacia `cliente.id`. **Nulo en ventas anónimas** (Decisión 5, RN-10.4). |
| `numero_ticket` | texto | Sí | Único | Foliación correlativa única, irrepetible y sin saltos (ej. `'TCK-000001'`), generada desde `serie_comprobante` (RN-10.1). |
| `fecha_hora_venta` | fecha_hora | Sí | No único | Fecha y hora exacta de emisión del comprobante. Base para el plazo de anulación de 10 días (RN-12.4). |
| `tasa_impuesto` | decimal | Sí | No único | *(Propuesta IA)* Tasa de IGV vigente al momento de la venta, congelada (ej. `0.1800`). Precisión 4 decimales. Decimal >= 0 (RN-10.3). |
| `monto_total` | decimal | Sí | No único | Importe a pagar en soles, IGV incluido: Σ `detalle_venta.subtotal`. Decimal > 0.00. |
| `monto_subtotal` | decimal | Sí | No único | Base imponible: `redondear(monto_total / (1 + tasa_impuesto), 2)`. Decimal > 0.00 (RN-10.3). |
| `monto_impuesto` | decimal | Sí | No único | IGV desglosado: `monto_total − monto_subtotal`. Decimal >= 0.00 (RN-10.3). |
| `estado` | texto | Sí | No único | Estado de la venta: `'emitida'` o `'anulada'`. Por defecto `'emitida'` (RN-12.3). |
| `motivo_anulacion` | texto | No | No único | Justificación obligatoria en caso de anulación (RN-12.2). Nulo si está emitida. |
| `usuario_anulacion_id` | entero | No | No único (FK) | Llave foránea hacia `usuario.id`. Administrador que autorizó la anulación (RN-12.1). |
| `fecha_hora_anulacion` | fecha_hora | No | No único | Fecha y hora de la anulación. Nulo si no está anulada. Debe cumplir `fecha_hora_anulacion <= fecha_hora_venta + 10 días` (RN-12.4). |

### 2.10 Entidad: `detalle_venta`
Líneas de transacción que asocian la venta con los lotes y productos consumidos.

| Atributo | Tipo Conceptual | Obligatorio | Unicidad | Regla de Validación / Descripción |
| :--- | :--- | :---: | :---: | :--- |
| `id` | entero | Sí | Único (PK) | Identificador autonumérico secuencial positivo (> 0). |
| `venta_id` | entero | Sí | No único (FK) | Llave foránea hacia `venta.id`. Cabecera a la que pertenece la línea. |
| `lote_id` | entero | Sí | No único (FK) | Llave foránea hacia `lote.id`. Lote del cual se descontaron las unidades (RF-07, RF-08). |
| `producto_id` | entero | Sí | No único (FK) | Producto vendido. **FK compuesta** (`lote_id`, `producto_id`) → `lote` (`id`, `producto_id`), que impide registrar un producto distinto al del lote (ver 6.1). |
| `cantidad` | entero | Sí | No único | Unidades despachadas del lote. Entero estrictamente positivo (> 0). |
| `precio_unitario` | decimal | Sí | No único | Precio de venta congelado al momento de la transacción. Decimal > 0.00. |
| `subtotal` | decimal | Sí | No único | Importe de la línea (`cantidad * precio_unitario`). Decimal > 0.00. |

### 2.11 Entidad: `pago`
Registro de cobros y medios de pago aplicados para liquidar la venta.

| Atributo | Tipo Conceptual | Obligatorio | Unicidad | Regla de Validación / Descripción |
| :--- | :--- | :---: | :---: | :--- |
| `id` | entero | Sí | Único (PK) | Identificador autonumérico secuencial positivo (> 0). |
| `venta_id` | entero | Sí | No único (FK) | Llave foránea hacia `venta.id`. Venta que liquida este pago. |
| `metodo_pago` | texto | Sí | No único | Medio utilizado: `'efectivo'`, `'tarjeta_debito'`, `'tarjeta_credito'`, `'transferencia'`. |
| `monto_pagado` | decimal | Sí | No único | Importe aplicado a la venta en soles. Decimal > 0.00. La suma de `monto_pagado` de una venta debe ser igual a `venta.monto_total` (RN-11.1). |
| `monto_recibido` | decimal | Sí | No único | Dinero entregado por el cliente. En efectivo >= `monto_pagado`; en tarjetas y transferencias = `monto_pagado` (RN-11.3). |
| `monto_vuelto` | decimal | Sí | No único | Cambio entregado al cliente: `monto_recibido - monto_pagado` (RN-11.2). Decimal >= 0.00. |
| `referencia_transaccion` | texto | No | No único | Código de operación, voucher o terminal bancario en pagos no en efectivo. |
| `fecha_hora_pago` | fecha_hora | Sí | No único | Fecha y hora en la que se registra el cobro. |

### 2.12 Entidad: `merma`
Registro de descarte y salida física de existencias no comerciales.

| Atributo | Tipo Conceptual | Obligatorio | Unicidad | Regla de Validación / Descripción |
| :--- | :--- | :---: | :---: | :--- |
| `id` | entero | Sí | Único (PK) | Identificador autonumérico secuencial positivo (> 0). |
| `lote_id` | entero | Sí | No único (FK) | Llave foránea hacia `lote.id`. Lote del cual se retira el producto deteriorado. |
| `producto_id` | entero | Sí | No único (FK) | Producto mermado. **FK compuesta** (`lote_id`, `producto_id`) → `lote` (`id`, `producto_id`) (ver 6.1). |
| `usuario_id` | entero | Sí | No único (FK) | Llave foránea hacia `usuario.id`. Administrador responsable que autoriza la baja (RN-13.1). |
| `cantidad` | entero | Sí | No único | Unidades dadas de baja. Entero positivo (> 0) y <= `lote.stock_actual`. |
| `motivo` | texto | Sí | No único | Causa tipificada obligatoria: `'vencimiento'`, `'rotura'`, `'deterioro'` (RN-13.1). |
| `justificacion` | texto | Sí | No único | Detalle descriptivo del incidente o descarte. Mínimo 10 caracteres. |
| `costo_total_perdida` | decimal | Sí | No único | Impacto monetario de la merma: `cantidad * lote.costo_unitario` (RN-13.2). Decimal > 0.00. |
| `fecha_hora_merma` | fecha_hora | Sí | No único | Fecha y hora en la que se aprueba y asienta el ajuste. |

### 2.13 Entidad: `auditoria`
Bitácora inmutable forense de eventos de base de datos y seguridad.

| Atributo | Tipo Conceptual | Obligatorio | Unicidad | Regla de Validación / Descripción |
| :--- | :--- | :---: | :---: | :--- |
| `id` | entero | Sí | Único (PK) | Identificador autonumérico secuencial positivo (> 0). |
| `usuario_id` | entero | No | No único (FK) | Llave foránea hacia `usuario.id`. Usuario causante de la acción (nulo en fallos de autenticación). |
| `accion` | texto | Sí | No único | Operación ejecutada (`'LOGIN'`, `'LOGIN_FALLIDO'`, `'BLOQUEO_CUENTA'`, `'LOGOUT'`, `'ALTA_LOTE'`, `'VENTA_POS'`, `'ANULACION_VENTA'`, `'AJUSTE_MERMA'`, `'CREAR_USUARIO'`, `'ACTUALIZAR_PRODUCTO'`). |
| `tabla_afectada` | texto | Sí | No único | Nombre de la entidad impactada (ej. `'venta'`, `'lote'`, `'usuario'`, `'merma'`). |
| `registro_afectado_id` | entero | No | No único | Clave primaria (`id`) del registro creado, modificado o deshabilitado. |
| `estado_resultado` | texto | Sí | No único | Resultado del evento: `'exitoso'`, `'denegado'`, `'error'`. |
| `valor_anterior` | texto | No | No único | Representación en texto estructurado (JSON) del estado previo. **Sin contraseñas ni datos sensibles (RNF-10)**. |
| `valor_nuevo` | texto | No | No único | Representación en texto estructurado (JSON) del estado modificado. **Sin contraseñas ni datos sensibles (RNF-10)**. |
| `direccion_ip` | texto | No | No único | Dirección IP del cliente/terminal (ej. `'192.168.1.45'`). |
| `fecha_hora_evento` | fecha_hora | Sí | No único | Marca de tiempo del servidor con precisión de milisegundos al momento del evento. |

### 2.14 Entidad: `serie_comprobante` *(Propuesta IA)*
Contador transaccional de foliación de tickets (RN-10.1).

| Atributo | Tipo Conceptual | Obligatorio | Unicidad | Regla de Validación / Descripción |
| :--- | :--- | :---: | :---: | :--- |
| `id` | entero | Sí | Único (PK) | Identificador autonumérico secuencial positivo (> 0). |
| `codigo_serie` | texto | Sí | Único | Prefijo de la serie (ej. `'TCK'`). Mayúsculas, 3 a 4 caracteres. |
| `ultimo_numero` | entero | Sí | No único | Último número emitido. Entero >= 0. Se lee con `FOR UPDATE`, se incrementa en 1 y se graba en la misma transacción que la venta. |
| `longitud_numero` | entero | Sí | No único | Cantidad de dígitos con ceros a la izquierda (ej. `6` → `TCK-000001`). |
| `estado_activo` | booleano | Sí | No único | Serie habilitada para emitir. Por defecto `true`. |

### 2.15 Entidad: `sesion` *(Propuesta IA — incorporada en la implementación)*
Sesiones del lado servidor (RN-01.3, RNF-07). Permiten expirar por inactividad y revocar el acceso al deshabilitar un usuario o cambiar su rol. Es una tabla técnica: no participa en la matriz CRUD de procesos de negocio.

| Atributo | Tipo Conceptual | Obligatorio | Unicidad | Regla de Validación / Descripción |
| :--- | :--- | :---: | :---: | :--- |
| `id` | entero | Sí | Único (PK) | Identificador autonumérico. |
| `usuario_id` | entero | Sí | No único (FK) | Usuario dueño de la sesión. |
| `token_hash` | texto | Sí | Único | Hash SHA-256 del token de la cookie. **El token en claro nunca se almacena.** |
| `direccion_ip` | texto | No | No único | IP de la terminal. |
| `fecha_hora_inicio` | fecha_hora | Sí | No único | Inicio de la sesión. |
| `ultimo_acceso` | fecha_hora | Sí | No único | Se actualiza en cada petición; si supera 15 minutos, la sesión expira. |
| `fecha_hora_cierre` | fecha_hora | No | No único | Cierre por logout, expiración o revocación. |
| `estado_activo` | booleano | Sí | No único | `false` cuando la sesión terminó. |

---

## 3. Relaciones y cardinalidades

### 3.1 Listado de relaciones del modelo

1. **`rol` — `usuario` (1:N):**  
   - Un rol es asignado a cero, uno o muchos usuarios.
   - Un usuario pertenece obligatoriamente a un único rol (`usuario.rol_id`).
2. **`categoria` — `producto` (1:N):**  
   - Una categoría clasifica a uno o muchos productos.
   - Un producto pertenece obligatoriamente a una única categoría (`producto.categoria_id`).
3. **`producto` — `lote` (1:N):**  
   - Un producto posee uno o muchos lotes a lo largo de su ciclo de abastecimiento.
   - Un lote pertenece obligatoriamente a un único producto (`lote.producto_id`).
4. **`usuario` — `lote` (1:N):**  
   - Un usuario de almacén o administrador registra muchas entradas de lotes.
   - Un lote es ingresado por un único usuario responsable (`lote.usuario_id`).
5. **`caja` — `turno_caja` (1:N):**  
   - Una caja física puede alojar múltiples turnos a través del tiempo.
   - Un turno de caja se apertura y ejecuta en una única caja física (`turno_caja.caja_id`).
6. **`usuario` — `turno_caja` (1:N):**  
   - Un usuario con rol de cajero u administrador abre y cierra muchos turnos de caja.
   - Un turno de caja es operado por un único cajero titular (`turno_caja.usuario_id`).
7. **`turno_caja` — `venta` (1:N):**  
   - Un turno de caja agrupa una o muchas ventas procesadas durante la jornada del cajero.
   - Una venta pertenece obligatoriamente a un único turno de caja (`venta.turno_caja_id`).
8. **`usuario` — `venta` (1:N):**  
   - Un cajero emite muchas ventas en el punto de cobro.
   - Una venta es concretada por un único cajero (`venta.usuario_id`).
9. **`cliente` — `venta` (1:N / 0..1:N):**  
   - Un cliente registrado puede tener asociadas cero, una o muchas ventas.
   - Una venta puede estar asignada a un cliente identificado o permanecer a consumidor final sin documento (`venta.cliente_id` es opcional/nullable).
10. **`venta` — `detalle_venta` (1:N):**  
    - Una venta contiene una o muchas líneas de detalle de productos vendidos.
    - Un detalle de venta pertenece de forma exclusiva a una única venta (`detalle_venta.venta_id`).
11. **`lote` — `detalle_venta` (1:N):**  
    - Un lote suministra unidades a una o muchas líneas de venta a lo largo de su vida útil.
    - Un detalle de venta proviene de un lote específico asignado por FEFO o por selección manual (`detalle_venta.lote_id`).
12. **`producto` — `detalle_venta` (1:N):**  
    - Un producto se comercializa a través de muchas líneas de venta.
    - Un detalle de venta referencia a un único producto (`detalle_venta.producto_id`).
13. **`venta` — `pago` (1:N):**  
    - Una venta puede ser saldada mediante uno o varios pagos en modalidades combinadas (ej. parte en efectivo y parte con tarjeta).
    - Un registro de pago liquida exclusivamente a una única venta (`pago.venta_id`).
14. **`lote` — `merma` (1:N):**  
    - De un lote se pueden extraer uno o varios ajustes de merma hasta agotar su stock.
    - Una merma se descuenta de un único lote de origen (`merma.lote_id`).
15. **`usuario` — `merma` (1:N):**  
    - Un administrador autoriza muchos ajustes por merma.
    - Un registro de merma es autorizado por un único administrador (`merma.usuario_id`).
16. **`usuario` — `auditoria` (0..1:N):**  
    - Un usuario genera múltiples registros en la bitácora de auditoría.
    - Un evento de auditoría puede estar asociado a un usuario, o carecer de él si ocurrió un fallo previo a la autenticación (`auditoria.usuario_id` opcional).
17. **`venta` — `usuario_anulacion` (`usuario` 0..1:N):**  
    - Un administrador puede anular muchas ventas.
    - Una venta anulada registra al único administrador que la anuló (`venta.usuario_anulacion_id`, nulo si está emitida).

> `serie_comprobante` es una entidad de control sin llaves foráneas: el número que produce se copia en `venta.numero_ticket`.

### 3.2 Resolución de relaciones muchos a muchos (N:M)

- **Relación N:M entre `venta` y `lote`:**  
  *Justificación:* Una venta contiene artículos provenientes de diversos lotes (debido a la fragmentación automática del algoritmo FEFO o compras múltiples). Asimismo, un mismo lote satisface el despacho de muchas ventas consecutivas.  
  *Resolución:* Se resuelve mediante la entidad intermedia asociativa **`detalle_venta`**, la cual aloja las claves foráneas `venta_id` y `lote_id`, agregando los atributos transaccionales propios de la línea: `cantidad`, `precio_unitario` histórico y `subtotal`.

- **Relación N:M entre `venta` y `producto`:**  
  *Justificación:* Una venta incluye una lista de productos distintos, y un producto se vende en miles de tickets.  
  *Resolución:* Queda resuelta a través de la misma entidad intermedia asociativa **`detalle_venta`**, vinculada al `lote_id` (que a su vez pertenece a un producto) y reforzada con `producto_id` para acelerar consultas analíticas directas.

---

## 4. Diagrama entidad-relación

A continuación se presenta el modelo en sintaxis nativa Mermaid (`erDiagram`), reflejando claves primarias (PK), foráneas (FK) y cardinalidades lógicas:

```mermaid
erDiagram
    ROL ||--o{ USUARIO : "asigna_a"
    CATEGORIA ||--o{ PRODUCTO : "clasifica"
    PRODUCTO ||--o{ LOTE : "abastece"
    USUARIO ||--o{ LOTE : "registra_ingreso"
    CAJA ||--o{ TURNO_CAJA : "aloja"
    USUARIO ||--o{ TURNO_CAJA : "opera"
    TURNO_CAJA ||--o{ VENTA : "agrupa"
    USUARIO ||--o{ VENTA : "emite"
    CLIENTE |o--o{ VENTA : "solicita"
    VENTA ||--|{ DETALLE_VENTA : "contiene"
    LOTE ||--o{ DETALLE_VENTA : "despacha"
    PRODUCTO ||--o{ DETALLE_VENTA : "refiere"
    VENTA ||--|{ PAGO : "liquida"
    LOTE ||--o{ MERMA : "ajusta_por_baja"
    USUARIO ||--o{ MERMA : "autoriza"
    USUARIO |o--o{ AUDITORIA : "origina"
    USUARIO |o--o{ VENTA : "anula"

    ROL {
        int id PK
        string nombre
        string descripcion
        boolean estado_activo
    }

    USUARIO {
        int id PK
        int rol_id FK
        string username
        string email
        string password_hash
        string nombre_completo
        boolean estado_activo
        int intentos_fallidos
        timestamp bloqueado_hasta
        timestamp fecha_hora_creacion
    }

    CATEGORIA {
        int id PK
        string nombre
        string descripcion
        boolean estado_activo
    }

    PRODUCTO {
        int id PK
        int categoria_id FK
        string codigo_barras
        string sku
        string nombre
        string descripcion
        decimal precio_unitario
        int stock_minimo
        boolean estado_activo
    }

    LOTE {
        int id PK
        int producto_id FK
        int usuario_id FK
        string codigo_lote
        date fecha_fabricacion
        date fecha_vencimiento
        int cantidad_ingresada
        int stock_actual
        decimal costo_unitario
        timestamp fecha_hora_ingreso
        boolean estado_activo
    }

    CAJA {
        int id PK
        string codigo_caja
        string descripcion
        boolean estado_activo
    }

    TURNO_CAJA {
        int id PK
        int caja_id FK
        int usuario_id FK
        timestamp fecha_hora_apertura
        decimal monto_inicial
        timestamp fecha_hora_cierre
        decimal monto_ventas_sistema
        decimal monto_declarado
        decimal diferencia
        string estado
    }

    CLIENTE {
        int id PK
        string tipo_documento
        string numero_documento
        string nombres_razon_social
        string telefono
        string email
        string direccion
        boolean estado_activo
        timestamp fecha_hora_registro
    }

    VENTA {
        int id PK
        int turno_caja_id FK
        int usuario_id FK
        int cliente_id FK
        string numero_ticket
        timestamp fecha_hora_venta
        decimal tasa_impuesto
        decimal monto_total
        decimal monto_subtotal
        decimal monto_impuesto
        string estado
        string motivo_anulacion
        int usuario_anulacion_id FK
        timestamp fecha_hora_anulacion
    }

    DETALLE_VENTA {
        int id PK
        int venta_id FK
        int lote_id FK
        int producto_id FK
        int cantidad
        decimal precio_unitario
        decimal subtotal
    }

    PAGO {
        int id PK
        int venta_id FK
        string metodo_pago
        decimal monto_pagado
        decimal monto_recibido
        decimal monto_vuelto
        string referencia_transaccion
        timestamp fecha_hora_pago
    }

    MERMA {
        int id PK
        int lote_id FK
        int producto_id FK
        int usuario_id FK
        int cantidad
        string motivo
        string justificacion
        decimal costo_total_perdida
        timestamp fecha_hora_merma
    }

    AUDITORIA {
        int id PK
        int usuario_id FK
        string accion
        string tabla_afectada
        int registro_afectado_id
        string estado_resultado
        string valor_anterior
        string valor_nuevo
        string direccion_ip
        timestamp fecha_hora_evento
    }

    SERIE_COMPROBANTE {
        int id PK
        string codigo_serie
        int ultimo_numero
        int longitud_numero
        boolean estado_activo
    }
```

---

## 5. Matriz CRUD proceso-entidad

Se correlacionan los ocho (8) procesos transaccionales oficiales descritos en `ANALISIS_PROYECTO.md` y `TrackStore_Documento_Proyecto.txt` contra las entidades del modelo.

**Convenciones:**
- **C** = Create (Creación / Inserción)
- **R** = Read (Lectura / Consulta)
- **U** = Update (Actualización / Modificación)
- **D** = Delete (Baja lógica o deshabilitación)

| Proceso Transaccional | rol | usuario | categoria | producto | lote | caja | turno_caja | cliente | venta | detalle_venta | pago | merma | auditoria | serie_comprobante |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **1. Registro y actualización de clientes (RF-16)** | - | R | - | - | - | - | - | **C / R / U / D** | - | - | - | - | **C** | - |
| **2. Recepción y alta de mercadería por lote (RF-05)** | - | R | R | R | **C / R** | - | - | - | - | - | - | - | **C** | - |
| **3. Descuento de stock y venta concurrente en POS (RF-09)** | - | R | - | R | **R / U** | R | R | R | **C** | **C** | - | - | **C** | - |
| **4. Despacho bajo criterio FEFO (RF-07, RF-08)** | - | - | - | R | **R** | - | - | - | - | **C** | - | - | - | - |
| **5. Emisión y foliación de comprobantes (RF-10)** | - | R | - | - | - | - | R | R | **C / R** | **R** | - | - | **C** | **R / U** |
| **6. Registro y liquidación multimodal de pagos (RF-11)** | - | R | - | - | - | R | R | - | R | - | **C / R** | - | **C** | - |
| **7. Ajuste de inventario por merma o pérdida (RF-13)** | - | R | - | R | **R / U** | - | - | - | - | - | - | **C** | **C** | - |
| **8. Registro inmutable de auditoría (RF-14)** | - | R | - | - | - | - | - | - | - | - | - | - | **C / R** | - |
| *Subproceso: Anulación de ventas (RF-12)* | - | R | - | R | **U** | - | R | R | **U** | R | R | - | **C** | - |
| *Subproceso: Apertura y cierre de turnos de caja (RF-06)* | - | R | - | - | - | R | **C / U** | - | R | - | R | - | **C** | - |
| *Subproceso: Mantenimiento de maestros (RF-02, RF-17, RF-18)* | R | **C / R / U / D** | **C / R / U / D** | - | - | **C / R / U / D** | - | - | - | - | - | - | **C** | - |

> **Cambios respecto a la versión anterior:** (a) el registro de pagos ya no actualiza `turno_caja`: el efectivo del turno se calcula y congela al cierre (RN-06.5); (b) la anulación solo **lee** `turno_caja` para validar el plazo y el estado del turno, sin modificar arqueos cerrados (RN-12.5).

---

## 6. Decisiones de diseño y preguntas pendientes

### 6.1 Verificación de Normalización (Tercera Forma Normal - 3FN)

El diseño conceptual y lógico ha sido estructurado siguiendo rigurosamente las formas normales relacionales:

1. **Primera Forma Normal (1FN):**
   - Todos los atributos contienen valores atómicos indivisibles (no existen listas ni atributos multivaluados).
   - Se eliminan grupos repetitivos asignando claves primarias independientes (`id` autonumérico entero) para cada tupla.
2. **Segunda Forma Normal (2FN):**
   - El modelo cumple 1FN y cada atributo no clave depende funcionalmente por completo de la clave primaria de su respectiva entidad (no existen dependencias parciales en tablas con claves foráneas compuestas).
3. **Tercera Forma Normal (3FN):**
   - Cumple 2FN y no existen dependencias transitivas: los atributos no clave dependen directa y exclusivamente de la clave primaria, y no de otros atributos no clave.
   - La inclusión de la entidad `categoria` extrae la familia del artículo fuera de la tabla `producto`, evitando anomalías de inserción y modificación.

#### Excepciones Justificadas de Desnormalización Transaccional:
En el ámbito de la arquitectura de datos transaccionales de alto rendimiento (requisitos **RNF-01** de latencia < 200 ms y **RNF-02** de commit < 1.0 s), se han incorporado deliberadamente dos excepciones de desnormalización técnica controlada:

1. **Congelamiento de `precio_unitario` y `subtotal` en `detalle_venta`:**
   - *Motivo:* Si bien el precio actual del producto reside en la entidad `producto`, el precio en el detalle de la venta no es una redundancia indebida, sino un **valor histórico inmutable**. Si en el futuro el producto incrementa su precio comercial en catálogo, los comprobantes emitidos en meses pasados deben preservar el valor exacto cobrado en la fecha de la transacción.
2. **Persistencia del atributo `stock_actual` en la entidad `lote`:**
   - *Motivo:* En teoría relacional pura, el stock de un lote podría derivarse calculando en tiempo real:  
     $$\text{stock\_actual} = \text{cantidad\_ingresada} - \sum(\text{ventas}) - \sum(\text{mermas})$$
   - *Justificación técnica:* Ejecutar una agregación sumatoria continua sobre millones de registros en cada escaneo de código de barras colapsaría el rendimiento por encima del límite de 200 ms. Almacenar `stock_actual` en la tupla del lote permite aplicar bloqueos atómicos pesimistas a nivel de registro (`SELECT ... FOR UPDATE`), impidiendo sobreventas simultáneas entre terminales concurrentes.
   - *Contrapartida:* el stock **consolidado por producto no se almacena** (RN-00.5); se obtiene sumando `stock_actual` de pocos lotes por producto mediante el índice (`producto_id`, `fecha_vencimiento`), lo que cumple el límite de 200 ms sin introducir una segunda copia del dato.
3. **Atributos redundantes de referencia (`detalle_venta.producto_id`, `merma.producto_id`, `venta.usuario_id`)** *(Propuesta IA: declaración explícita)*:
   - *Motivo:* `producto_id` puede derivarse de `lote_id`, y el cajero de la venta puede derivarse de `turno_caja_id`; formalmente son dependencias transitivas.
   - *Justificación técnica:* se conservan para acelerar reportes de ventas y mermas por producto y por cajero.
   - *Control de consistencia:* se blindan con **llaves foráneas compuestas** — (`lote_id`, `producto_id`) → `lote` (`id`, `producto_id`) y (`turno_caja_id`, `usuario_id`) → `turno_caja` (`id`, `usuario_id`) — respaldadas por restricciones `UNIQUE (id, producto_id)` en `lote` y `UNIQUE (id, usuario_id)` en `turno_caja`. Así la base de datos rechaza cualquier combinación inconsistente.
4. **Importes congelados (`venta.monto_*`, `venta.tasa_impuesto`, `turno_caja.monto_ventas_sistema`, `turno_caja.diferencia`, `merma.costo_total_perdida`):**
   - *Motivo:* son valores calculables, pero representan **documentos históricos** (comprobante emitido, acta de arqueo, acta de merma) que no deben variar si luego cambia la tasa del IGV, un precio o un costo.

---

### 6.2 Decisiones de Arquitectura de Datos Implementadas

1. **Inviolabilidad de Contraseñas (RNF-07):**  
   El atributo en la entidad `usuario` se denomina expresamente `password_hash`. Se restringe cualquier almacenamiento en texto plano o hash vulnerable (MD5/SHA1), exigiendo strings resultantes de algoritmos con salt criptográfico (`bcrypt` o `Argon2id`).
2. **Integridad Forense por Eliminación Lógica (RN-02.1):**  
   Las entidades críticas (`usuario`, `producto`, `categoria`, `cliente`, `caja`) incorporan el atributo `estado_activo` de tipo booleano. Se descarta la eliminación física (`DELETE`) para evitar romper la integridad referencial histórica en auditoría y ventas pasadas.
3. **Inmutabilidad y Privacidad en Auditoría (RNF-10):**  
   La entidad `auditoria` opera exclusivamente como almacén de solo lectura e inserción (*append-only*). Se prohíbe explícitamente almacenar claves o contraseñas en los campos de cambios (`valor_anterior`, `valor_nuevo`).
4. **Desacoplamiento de Turno y Punto Físico de Caja:**  
   Se separó la entidad `caja` (terminal física fija) de la entidad `turno_caja` (sesión temporal de un cajero). Esto permite que distintos cajeros operen la misma máquina en turnos sucesivos con arqueos ciegos independientes.
5. **Motor PostgreSQL** *(Propuesta IA, RNF-12)*:  
   Se fija PostgreSQL como único motor porque el diseño depende de `SELECT ... FOR UPDATE`, índices únicos parciales, llaves foráneas compuestas y disparadores. SQLite queda descartado.
6. **Índices y restricciones clave para la implementación física** *(Propuesta IA)*:  
   - `UNIQUE (producto_id, codigo_lote)` en `lote`; índice (`producto_id`, `fecha_vencimiento`) para FEFO.
   - Índice único en `producto.codigo_barras` y `producto.sku` (RNF-01).
   - Índices únicos parciales en `turno_caja (usuario_id)` y `turno_caja (caja_id)` con `WHERE estado = 'abierto'` (RN-06.4).
   - `UNIQUE (tipo_documento, numero_documento)` en `cliente`.
   - `CHECK (stock_actual >= 0 AND stock_actual <= cantidad_ingresada)` en `lote`; `CHECK` de importes positivos en `venta`, `detalle_venta`, `pago` y `merma`.
   - Disparador que impide `UPDATE` y `DELETE` en `auditoria`, y revocación de esos privilegios al usuario de la aplicación (RNF-10).
7. **Orden de bloqueo en la venta** *(Propuesta IA, RN-09.2)*:  
   Dentro de la transacción de venta se bloquean primero los lotes (`FOR UPDATE`, en orden ascendente de `id`) y al final la fila de `serie_comprobante`, para minimizar el tiempo que el contador de folios permanece bloqueado.

---

### 6.3 Preguntas Resueltas por el Negocio (17/11/2026)

| # | Pregunta | Decisión | Impacto en el modelo |
| :-: | :--- | :--- | :--- |
| 1 | ¿Cliente obligatorio en la venta? | **Venta anónima permitida** (Decisión 5) | `venta.cliente_id` nulo; se elimina `'SIN_DOCUMENTO'` de `cliente.tipo_documento`. |
| 2 | ¿El precio del catálogo incluye impuestos? | **Sí, incluye IGV** (Decisión 6) | `monto_total` = Σ líneas; base e IGV se desglosan; nuevo atributo `venta.tasa_impuesto`. |
| 3 | ¿Límite temporal para anular ventas? | **Hasta 10 días** (Decisión 7) | Validación `fecha_hora_anulacion <= fecha_hora_venta + 10 días`; se habilita por la unificación en `fecha_hora_*`. |
| 4 | ¿Multidivisa? | **Solo soles** (Decisión 8) | Sin tipo de cambio; `NUMERIC(12,2)` en soles. |
| 5 | ¿Partición en selección manual de lote? | **Sí** (Decisión 9) | Varias líneas de `detalle_venta` por producto; sin cambios estructurales. |

### 6.4 Nuevas Preguntas Pendientes

1. **Dinero de anulaciones posteriores al cierre de turno:**  
   - *Situación actual (Propuesta IA, RN-12.5):* si se anula una venta cuyo turno ya cerró, el arqueo cerrado no se modifica y la anulación aparece en el dashboard para conciliación.  
   - *Pregunta:* ¿Basta con ese reporte, o el reembolso en efectivo al cliente debe registrarse como egreso en el turno abierto actual del Administrador?
2. **Ubicaciones de almacén:**  
   - *Situación actual:* `TrackStore_Requisitos_Seguridad.txt` (5.2) menciona que el Almacenero puede "gestionar ubicaciones", pero no existe una entidad de ubicación.  
   - *Pregunta:* ¿Se requiere registrar la ubicación física de cada lote (pasillo/estante) o queda fuera del alcance?
3. **Parámetros de seguridad propuestos:**  
   - *Situación actual (Propuesta IA, RN-01.4):* bloqueo de 15 minutos tras 5 intentos fallidos consecutivos.  
   - *Pregunta:* ¿Se aprueban esos valores?
