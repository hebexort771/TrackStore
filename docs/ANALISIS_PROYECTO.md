# Análisis del Proyecto — TrackStore

---

## 1. Descripción de la Problemática

### 1.1 Situación Actual (Información Original)
Actualmente, la empresa realiza la gestión de su inventario y stock a través de una hoja de cálculo compartida en línea (Excel). Las características operativas del estado actual son:
- El trabajador ingresa de manera manual el stock.
- La tabla de Excel se comparte en línea sin restricciones efectivas.
- Existe una ausencia general de herramientas informáticas especializadas para el control de stock.
- La validación del inventario se realiza mediante conteos físicos directos.

### 1.2 Dificultades e Impacto en el Negocio (Información Original)
- **Pérdida de rendimiento y tiempo:** La digitación manual reduce sustancialmente la velocidad operativa y es proclive a errores humanos.
- **Pérdidas económicas por vencimiento de stock:** Al no contar con seguimiento de fechas de caducidad, los productos perecibles se vencen en almacén.
- **Venta de productos agotados:** La falta de actualización en tiempo real genera sobreventas y cancelaciones ante clientes.
- **Falta de registro de actividades:** No existe trazabilidad ni historial; la empresa desconoce quién modifica, añade o borra información en la hoja online.
- **Ausencia de inteligencia visual:** No se dispone de una representación gráfica del promedio de ventas ni de la rotación de artículos.

---

## 2. Objetivo de la Solución

### 2.1 Requerimientos Solicitados por el Negocio (Información Original)
Desarrollar una solución de software integral orientada a:
- Registro de mercadería y entradas al almacén.
- Control exhaustivo de stock considerando fechas de vencimiento, ventas y lotes.
- Interfaz gráfica con estadísticas, métricas y promedios de ingresos y ventas.
- Gestión de usuarios mediante roles y permisos de acceso.
- Integración de periféricos de lectura rápida (escáner y lector de código de barras).
- Filtros dinámicos de búsqueda de inventario.
- Historial auditable de actividades y modificaciones en el sistema.
- Generación de comprobantes de venta (boletas y/o facturas).
- Registro y liquidación de modalidades de pago.

### 2.2 Propuesta y Enfoque de Valor Añadido *(Propuesta de la IA)*
- Centralizar las operaciones en un repositorio de datos estructurado y transaccional, eliminando la dispersión del Excel.
- Reducir a cero las pérdidas por caducidad mediante la priorización del lote más antiguo con vida útil vigente antes de dar salida a stock nuevo.
- Proteger la integridad del inventario impidiendo que dos terminales vendan simultáneamente la última unidad en existencia.

---

## 3. Actores Involucrados

### 3.1 Actores Directos (Información Original)
- **Empresa / Gerencia:** Afectada directamente por el rendimiento general, pérdidas por merma y falta de indicadores.
- **Trabajador / Personal Operativo:** Afectado por la carga de ingreso manual repetitivo y falta de herramientas de control.

### 3.2 Clasificación Funcional de Roles *(Propuesta de la IA)*
Para delimitar responsabilidades en la solución, se proponen los siguientes perfiles de usuario:
- **Cajero / Personal de Ventas:** Responsable de la atención al cliente, escaneo de artículos en el punto de venta, emisión de comprobantes y registro de cobros.
- **Almacenero / Encargado de Stock:** Responsable de la recepción de mercadería, verificación física, ingreso de lotes con fechas de vencimiento y transferencias internas.
- **Administrador:** Responsable del control de usuarios, gestión de permisos, supervisión de bitácoras de auditoría, desincorporación de mermas y análisis de métricas gerenciales.
- **Cliente Final (Actor Externo):** Beneficiario de la rapidez de atención y de la exactitud de sus comprobantes de pago.

---

## 4. Procesos Identificados

### 4.1 Base Inicial de Procesos Transaccionales (Información Original y Previa)
1. **Registro de clientes:** Creación y gestión de datos de compradores para facturación y fidelización.
2. **Recepción y alta de mercadería por lote:** Ingreso formal de artículos asociando lote, cantidad y fecha de vencimiento mediante lector de código de barras.
3. **Descuento de stock y venta en punto de venta (POS):** Captura de artículos por escáner y decremento automático de existencias.
4. **Despacho bajo criterio FEFO (First Expired, First Out):** Selección algorítmica de los lotes más próximos a caducar para salida inmediata.
5. **Emisión de comprobantes de venta:** Generación y foliación correlativa de boletas y/o facturas.
6. **Registro y liquidación de pagos:** Cobro de compras en efectivo, tarjetas o transferencias digitales.
7. **Ajuste de inventario por merma o pérdida:** Baja documentada de artículos deteriorados o expirados.
8. **Registro inmutable de actividades (Auditoría):** Bitácora automática de inserciones, actualizaciones y bajas.

---

## 5. Observaciones y Oportunidades de Mejora

### 5.1 Observaciones sobre la Coherencia del Modelo Actual *(Análisis de la IA)*
- **Dependencia de la disciplina en el ingreso:** El éxito del control por lotes dependerá de que el almacenero registre fielmente las fechas impresas en los empaques. Si se ingresa una fecha errónea, la lógica de rotación fallará operativamente.
- **El escáner de códigos de barras:** Los lectores comerciales USB estándar actúan emulando un teclado físico (HID). Esto representa una ventaja técnica significativa, ya que no requiere librerías complejas de comunicación serial o controladores propietarios, pero exige diseñar la interfaz para capturar el foco adecuadamente.
- **Naturaleza del proceso FEFO:** El despacho FEFO (Proceso 4) no es una pantalla o trámite independiente, sino una **regla de cálculo interna** que debe ejecutarse de forma transparente y obligatoria dentro del proceso de venta (Proceso 3).

### 5.2 Oportunidades de Mejora Potenciales *(Propuesta de la IA)*
1. **Control de Caja y Turnos (Arqueo):** Vincular el proceso de pago a una apertura de caja (con saldo base) y un cierre de turno (comparación entre ventas registradas vs. dinero real recibido) para evitar descuadres de efectivo. → **Aprobada** (RF-06).
2. **Alertas Preventivas de Caducidad:** Semáforo visual automático sobre lotes próximos a vencer antes de que se conviertan en merma. → **Aprobada** con umbrales de 30 días (RN-15.1).
3. **Manejo de Devoluciones y Cancelaciones:** ¿A qué lote reingresa la unidad devuelta? → **Resuelta:** devoluciones fuera de alcance; anulación incluida (Decisión 4).
4. **Stock Mínimo de Seguridad:** Alerta automatizada de reposición cuando un producto caiga por debajo de su umbral crítico. → **Aprobada** (RF-03, RF-15).

---

## 6. Preguntas y Decisiones Acordadas

A partir del análisis inicial, se formularon preguntas clave de definición de alcance. A continuación se presentan las decisiones acordadas con el equipo:

### Decisión 1: Alcance y Formato de los Comprobantes de Pago
- **Definición acordada:** **Boleta simple con formato de ticket.**
- **Impacto en el alcance:** El comprobante será un documento de control comercial interno estructurado en formato de ticket (optimizado para visualización e impresión térmica o PDF). Se descarta la integración con entidades tributarias fiscales externas (SUNAT/SAT), evitando dependencias de certificados digitales o firmas XML de terceros y concentrando el esfuerzo en la lógica operativa del negocio.

### Decisión 2: Modalidad y Entorno de Despliegue
- **Definición acordada:** **Opción B — Aplicación Web local o cliente-servidor.**
- **Impacto en el alcance:** La solución se implementará como una aplicación web accesible a través del navegador dentro de la red local del negocio. Esto permite un despliegue centralizado (un único servidor local que aloja la aplicación y la base de datos) y acceso concurrente desde múltiples dispositivos o terminales de venta (PCs, laptops o tablets de almacén/caja) sin necesidad de instalaciones pesadas en cada equipo cliente.

### Decisión 3: Flexibilidad Operativa del Criterio FEFO
- **Definición acordada:** **Permitir cambio manual de lote.**
- **Impacto en el alcance:** El sistema sugerirá y cargará automáticamente por defecto el lote más próximo a caducar (algoritmo FEFO). Sin embargo, el cajero (o el administrador) tendrá la facultad operativa de seleccionar manualmente un lote alternativo disponible si el cliente toma físicamente un producto específico de la estantería o si las condiciones del despacho lo ameritan.
- *Nota de corrección:* La versión anterior mencionaba al almacenero, pero según la matriz RBAC (7.2) el almacenero no opera el POS. Esta decisión reemplaza a la regla RN-02 de `TrackStore_Requisitos_Seguridad.txt`, que exigía credenciales de Administrador para el cambio manual.

### Decisión 4: Gestión de Devoluciones y Anulación de Ventas
- **Definición acordada:** **Devoluciones de clientes excluidas; Anulación de ventas incluida.**
- **Impacto en el alcance:**
  - *Devoluciones:* Quedan fuera del alcance del proyecto (no se contempla circuito de reingreso de mercadería por cambio de opinión del cliente).
  - *Anulación de Ventas:* Se incluye formalmente como proceso transaccional crítico. Una venta podrá ser anulada (operación restringida que debe revertir automáticamente el stock a los lotes originales de donde salió, anular el comprobante emitido y registrar el evento en la bitácora de auditoría inmutable).

### Decisión 5: Cliente en la Venta
- **Definición acordada:** **Se permite la venta anónima.**
- **Impacto en el alcance:** Identificar al cliente es opcional. Las ventas sin cliente se registran con `cliente_id` nulo y el ticket muestra "Cliente: Público general". Se elimina el tipo de documento `SIN_DOCUMENTO`, que ya no es necesario (RN-10.4, RF-16).

### Decisión 6: Tratamiento del IGV
- **Definición acordada:** **El precio del catálogo ya incluye el IGV.**
- **Impacto en el alcance:** El impuesto no se suma al cobrar; el ticket desglosa base imponible e IGV a partir del total. La tasa (18 % en 2026) se maneja como parámetro configurable y se guarda en cada venta (RN-00.2, RN-10.3).

### Decisión 7: Plazo para Anular Ventas
- **Definición acordada:** **Hasta 10 días** desde la emisión.
- **Impacto en el alcance:** El servidor rechaza anulaciones de ventas con más de 10 días calendario de antigüedad, aunque pertenezcan a turnos ya cerrados (RN-12.4, RN-12.5).

### Decisión 8: Moneda
- **Definición acordada:** **Solo soles (PEN).**
- **Impacto en el alcance:** No se modela tipo de cambio ni multidivisa. Todos los importes usan 2 decimales (RN-00.1, RNF-12).

### Decisión 9: Partición en Selección Manual de Lote
- **Definición acordada:** **Sí se permite la partición.**
- **Impacto en el alcance:** Si el lote elegido manualmente no alcanza, el saldo se completa con el siguiente lote vendible por FEFO en líneas separadas (RN-08.2).

---

## 7. Esquema de Seguridad, Control de Acceso y Auditoría

Alineado con los requerimientos esenciales de seguridad de la aplicación, se establecen formalmente las siguientes especificaciones:

### 7.1 Autenticación Segura y Almacenamiento de Credenciales
- **Validación de Acceso:** El ingreso al sistema se permitirá exclusivamente mediante credenciales verificadas contra la base de datos.
- **Hashing de Contraseñas:** Queda terminantemente prohibido almacenar contraseñas en texto plano o con algoritmos obsoletos (MD5, SHA1). Se utilizará un algoritmo robusto de derivación con salt criptográfico individual (`bcrypt` o `Argon2id`).
- **Manejo Seguro de Sesión:** Validación de tokens/sesiones seguras en cada solicitud al servidor y terminación de sesión tras **15 minutos** de inactividad (RN-01.3).
- **Protección contra fuerza bruta** *(Propuesta IA)*: Bloqueo temporal de 15 minutos tras 5 intentos fallidos consecutivos (RN-01.4).

### 7.2 Matriz de Autorización (RBAC) con Validación Estricta en Servidor
La seguridad no dependerá de ocultar o deshabilitar botones visuales en la interfaz web (frontend), sino que **cada endpoint y servicio del backend validará obligatoriamente el rol y permisos de la sesión** antes de procesar cualquier lectura o escritura.

A partir del modelo de negocio, se define la siguiente matriz de operaciones por rol:

| Operación / Acción en el Sistema | Administrador (Superusuario) | Almacenero (Operador de Stock) | Cajero (Operador de Venta) |
| :--- | :---: | :---: | :---: |
| **Iniciar sesión y gestionar perfil propio** | Sí | Sí | Sí |
| **Registrar entrada de mercadería y lotes** | Sí | Sí | No |
| **Modificar datos de lotes o productos** | Sí | Sí | No |
| **Apertura y cierre de caja propia (Arqueo)** | Sí | No | Sí |
| **Escanear productos y registrar venta (POS)** | Sí | No | Sí |
| **Emitir boleta simple (ticket)** | Sí | No | Sí |
| **Registrar y editar clientes** | Sí | No | Sí |
| **Anular ventas emitidas (hasta 10 días)** | Sí | No | No (Requiere Admin) |
| **Registrar ajuste de stock por merma / vencido** | Sí | No | No |
| **Gestionar categorías de productos** *(Propuesta IA)* | Sí | Sí | No |
| **Gestionar cajas / terminales POS** *(Propuesta IA)* | Sí | No | No |
| **Gestionar usuarios y perfiles (alta, edición y baja lógica)** | Sí | No | No |
| **Consultar bitácora de auditoría / logs** | Sí | No | No |
| **Visualizar dashboard de métricas financieras** | Sí | No | No |

### 7.3 Registro de Eventos y Bitácora de Auditoría Forense
El sistema contará con una tabla de auditoría dedicada que registrará automáticamente las operaciones críticas de escritura, modificación y eliminación lógica. 

**Estructura del registro de auditoría** (nombres alineados con la entidad `auditoria` de `MODELO_DATOS.md`):
- **Fecha y Hora (`fecha_hora_evento`):** Marca de tiempo exacta del servidor, con milisegundos.
- **Usuario (`usuario_id`):** Identificador del operador responsable (nulo si la autenticación falló).
- **Operación (`accion`):** Tipo de evento (`LOGIN`, `LOGIN_FALLIDO`, `ALTA_LOTE`, `VENTA_POS`, `ANULACION_VENTA`, `AJUSTE_MERMA`, etc.).
- **Resultado (`estado_resultado`):** `exitoso`, `denegado` o `error`.
- **Registro Afectado (`tabla_afectada` y `registro_afectado_id`):** Ejemplo: `venta`, `1042`.
- **Detalle de Cambios (`valor_anterior` y `valor_nuevo`):** Estado anterior vs. nuevo estado en JSON (ejemplo: `{"stock_actual": 10}` → `{"stock_actual": 7}`).
- **Origen (`direccion_ip`):** IP de la terminal que originó la petición.

> **Regla de Privacidad y Ciberseguridad en Logs:**
> Se prohíbe expresamente registrar en la auditoría contraseñas, hashes, claves de acceso o datos confidenciales innecesarios, cumpliendo con las buenas prácticas de ciberseguridad.

---

## 8. Matriz de Requisitos Funcionales (RF)

A partir de la problemática, los procesos identificados y los acuerdos de alcance consolidados, se presenta la tabla resumen de Requisitos Funcionales. **La numeración oficial y el detalle de reglas de negocio (RN) residen en `REQUISITOS_FUNCIONALES.md`**; esta tabla debe mantenerse idéntica a la de ese documento.

| Código | Requisito Funcional | Descripción del Comportamiento | Rol(es) Autorizado(s) | Prioridad |
| :---: | :--- | :--- | :--- | :---: |
| **RF-01** | **Autenticación de Usuarios** | Inicio de sesión con credenciales verificadas contra hash seguro (`bcrypt`/`Argon2id`), cierre por inactividad y bloqueo ante fuerza bruta. | Todos | Alta |
| **RF-02** | **Gestión de Usuarios y Roles** | Crear, modificar, asignar roles (Administrador, Almacenero, Cajero) y deshabilitar cuentas. Verificación de permisos en backend. | Administrador | Alta |
| **RF-03** | **Gestión de Catálogo de Productos** | Registrar, editar y categorizar productos: código de barras, SKU, nombre, descripción, precio con IGV y stock mínimo. | Administrador, Almacenero | Alta |
| **RF-04** | **Búsqueda y Filtro de Inventario** | Consultar productos en tiempo real por nombre, categoría, estado de stock o lectura directa por escáner (< 200 ms). | Todos | Alta |
| **RF-05** | **Recepción y Entrada de Lotes** | Registrar el ingreso de mercadería: producto, código de lote, costo unitario, cantidad recibida y fecha de vencimiento. | Administrador, Almacenero | Alta |
| **RF-06** | **Control de Caja (Arqueo de Turno)** | Apertura de turno con fondo inicial y cierre con arqueo ciego y cálculo de diferencias. | Administrador, Cajero | Alta |
| **RF-07** | **Sugerencia Automática FEFO** | Al agregar un producto a la venta, precargar el lote vendible más próximo a vencer, fragmentando si no alcanza. | Sistema (en venta) | Alta |
| **RF-08** | **Selección Manual de Lote** | Cambiar manualmente el lote asignado, con partición automática si el lote elegido no alcanza. | Administrador, Cajero | Media |
| **RF-09** | **Descuento Atómico y Control Concurrente** | Validar existencias y descontar stock de los lotes de forma atómica con bloqueo pesimista, sin sobreventas. | Administrador, Cajero | Alta |
| **RF-10** | **Emisión de Boleta en Formato Ticket** | Comprobante correlativo sin saltos, con desglose de IGV, en formato ticket térmico o visor digital. | Administrador, Cajero | Alta |
| **RF-11** | **Registro de Modalidades de Pago** | Pagos en efectivo (con vuelto), tarjeta de débito/crédito y transferencia, combinables, solo en soles. | Administrador, Cajero | Alta |
| **RF-12** | **Anulación de Ventas** | Anular una venta dentro de los 10 días, reintegrando el stock a sus lotes originales y exigiendo justificación. | Administrador | Alta |
| **RF-13** | **Ajuste de Stock por Merma o Vencimiento** | Bajas controladas de mercadería caducada o dañada con imputación a pérdidas. | Administrador | Alta |
| **RF-14** | **Bitácora de Auditoría Forense** | Registro automático append-only de eventos críticos (sin contraseñas ni hashes). | Administrador (Consulta) | Alta |
| **RF-15** | **Dashboard de Métricas y Estadísticas** | Tendencias de ventas, ticket promedio, margen bruto, rotación, mermas y semáforo de vencimientos. | Administrador | Media |
| **RF-16** | **Registro de Clientes** | Registrar y actualizar clientes (DNI, RUC, CE, pasaporte) para asociarlos opcionalmente a una venta. | Administrador, Cajero | Media |
| **RF-17** | **Gestión de Categorías** *(Propuesta IA)* | Crear, editar y deshabilitar categorías del catálogo. | Administrador, Almacenero | Media |
| **RF-18** | **Gestión de Cajas** *(Propuesta IA)* | Registrar y deshabilitar terminales POS físicas. | Administrador | Baja |

---
*Documento actualizado y consensuado con el equipo de desarrollo.*

