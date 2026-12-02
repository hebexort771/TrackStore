-- =============================================================================
-- TrackStore — Datos iniciales (seed)
-- Usuarios de demostración (la contraseña de demostración está en el README; solo para uso local)
-- ¡CÁMBIELAS desde "Mi perfil" antes de usar el sistema en producción!
-- =============================================================================

SET timezone = 'America/Lima';

INSERT INTO rol (nombre, descripcion) VALUES
    ('administrador', 'Superusuario: usuarios, anulaciones, mermas, auditoría y métricas'),
    ('almacenero',    'Operador de stock: catálogo, categorías y recepción de lotes'),
    ('cajero',        'Operador de venta: turnos de caja, POS, cobros y clientes');

-- bcrypt, coste 12 (RNF-07). Solo se guarda el hash.
INSERT INTO usuario (rol_id, username, email, password_hash, nombre_completo) VALUES
    ((SELECT id FROM rol WHERE nombre = 'administrador'), 'admin',     'admin@trackstore.local',
     '$2b$12$wDHJGXu15zFE2aH4CNrC6e1a6TnvwscnY.TKWnRQE0J8l2hk3YeRu', 'Administrador General'),
    ((SELECT id FROM rol WHERE nombre = 'almacenero'),    'almacen1',  'almacen1@trackstore.local',
     '$2b$12$wDHJGXu15zFE2aH4CNrC6e1a6TnvwscnY.TKWnRQE0J8l2hk3YeRu', 'Almacenero Demo'),
    ((SELECT id FROM rol WHERE nombre = 'cajero'),        'cajero1',   'cajero1@trackstore.local',
     '$2b$12$wDHJGXu15zFE2aH4CNrC6e1a6TnvwscnY.TKWnRQE0J8l2hk3YeRu', 'Cajero Demo Uno'),
    ((SELECT id FROM rol WHERE nombre = 'cajero'),        'cajero2',   'cajero2@trackstore.local',
     '$2b$12$wDHJGXu15zFE2aH4CNrC6e1a6TnvwscnY.TKWnRQE0J8l2hk3YeRu', 'Cajero Demo Dos');

INSERT INTO serie_comprobante (codigo_serie, ultimo_numero, longitud_numero) VALUES ('TCK', 0, 6);

INSERT INTO caja (codigo_caja, descripcion) VALUES
    ('CAJA-01', 'Mostrador principal'),
    ('CAJA-02', 'Mostrador secundario');

INSERT INTO categoria (nombre, descripcion) VALUES
    ('Lácteos',  'Leches, yogures y quesos'),
    ('Bebidas',  'Gaseosas, aguas y jugos'),
    ('Abarrotes','Arroz, azúcar, fideos y conservas'),
    ('Limpieza', 'Detergentes y desinfectantes');

INSERT INTO producto (categoria_id, codigo_barras, sku, nombre, descripcion, precio_unitario, stock_minimo) VALUES
    ((SELECT id FROM categoria WHERE nombre = 'Lácteos'),   '7751271012345', 'LAC-LECHE-400',  'Leche evaporada 400 g',   'Lata 400 g',        4.20, 24),
    ((SELECT id FROM categoria WHERE nombre = 'Lácteos'),   '7751271098765', 'LAC-YOG-1L',     'Yogur de fresa 1 L',      'Botella 1 L',       7.50, 10),
    ((SELECT id FROM categoria WHERE nombre = 'Bebidas'),   '7750182001234', 'BEB-AGUA-625',   'Agua sin gas 625 ml',     'Botella 625 ml',    1.80, 30),
    ((SELECT id FROM categoria WHERE nombre = 'Bebidas'),   '7750182005678', 'BEB-GAS-1500',   'Gaseosa 1.5 L',           'Botella 1.5 L',     6.90, 12),
    ((SELECT id FROM categoria WHERE nombre = 'Abarrotes'), '7751158000111', 'ABA-ARROZ-1K',   'Arroz extra 1 kg',        'Bolsa 1 kg',        4.80, 20),
    ((SELECT id FROM categoria WHERE nombre = 'Abarrotes'), '7751158000222', 'ABA-ATUN-170',   'Atún en aceite 170 g',    'Lata 170 g',        5.90, 15),
    ((SELECT id FROM categoria WHERE nombre = 'Limpieza'),  '7750243000333', 'LIM-DET-900',    'Detergente en polvo 900 g','Bolsa 900 g',     12.50, 8);

-- Lotes de demostración (fechas relativas a hoy para que el seed siempre sea válido)
INSERT INTO lote (producto_id, usuario_id, codigo_lote, fecha_fabricacion, fecha_vencimiento,
                  cantidad_ingresada, stock_actual, costo_unitario, fecha_hora_ingreso)
SELECT p.id, (SELECT id FROM usuario WHERE username = 'almacen1'), d.codigo, d.fab, d.venc, d.cant, d.cant, d.costo, d.ingreso
FROM (VALUES
    ('LAC-LECHE-400', 'LCH-2511A', current_date - 60, current_date + 10,  5,  3.10, now() - INTERVAL '20 days'),
    ('LAC-LECHE-400', 'LCH-2511B', current_date - 30, current_date + 40, 48,  3.15, now() - INTERVAL '5 days'),
    ('LAC-YOG-1L',    'YOG-2511A', current_date - 10, current_date + 6,  12,  5.20, now() - INTERVAL '3 days'),
    ('BEB-AGUA-625',  'AGU-2510A', current_date - 90, current_date + 300,60,  0.90, now() - INTERVAL '30 days'),
    ('BEB-GAS-1500',  'GAS-2510A', current_date - 40, current_date + 25, 24,  4.60, now() - INTERVAL '15 days'),
    ('ABA-ARROZ-1K',  'ARZ-2509A', current_date - 120,current_date + 200,40,  3.40, now() - INTERVAL '40 days'),
    ('ABA-ATUN-170',  'ATN-2508A', current_date - 200,current_date + 500,30,  3.90, now() - INTERVAL '60 days'),
    ('LIM-DET-900',   'DET-2507A', current_date - 150,current_date + 700,10,  8.70, now() - INTERVAL '50 days'),
    -- Lote ya vencido (ingresó hace 60 días) para demostrar semáforo rojo y merma
    ('LAC-YOG-1L',    'YOG-2509Z', current_date - 70, current_date - 1,   4,  5.00, now() - INTERVAL '60 days')
) AS d(sku, codigo, fab, venc, cant, costo, ingreso)
JOIN producto p ON p.sku = d.sku;

INSERT INTO cliente (tipo_documento, numero_documento, nombres_razon_social, telefono, email) VALUES
    ('DNI', '45678912', 'María Fernanda Quispe Rojas', '987654321', 'maria.quispe@example.com'),
    ('RUC', '20512345678', 'Bodega El Progreso S.A.C.', '014567890', NULL);

INSERT INTO auditoria (usuario_id, accion, tabla_afectada, estado_resultado, valor_nuevo)
VALUES (NULL, 'CARGA_INICIAL', 'sistema', 'exitoso', '{"detalle": "Datos iniciales cargados por seed.sql"}');
