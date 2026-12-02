"""Prueba integral de TrackStore contra un servidor en ejecución y una BD recién sembrada.

Uso:  TS_CLAVE_DEMO=<contraseña de los usuarios de seed.sql> BASE_URL=http://localhost:8000 python tests/prueba_integral.py
Opcional: PG_SUPERUSUARIO_DSN=postgresql://postgres@localhost/trackstore  (prueba del plazo de 10 días)
Verifica RF-01, RF-02, RF-05 a RF-13, RNF-08 y RNF-10.
"""
import os
import sys
import threading
from datetime import date, timedelta

import httpx

BASE = os.getenv("BASE_URL", "http://localhost:8000") + "/api"
CLAVE = os.environ.get("TS_CLAVE_DEMO")
if not CLAVE:
    sys.exit("Defina TS_CLAVE_DEMO con la contraseña de demostración de seed.sql (ver README).")
fallos = 0


def ok(condicion: bool, mensaje: str) -> None:
    global fallos
    print(("  ✔ " if condicion else "  ✘ ") + mensaje)
    if not condicion:
        fallos += 1


def cliente(usuario: str) -> httpx.Client:
    c = httpx.Client(base_url=BASE, timeout=30)
    r = c.post("/sesion/iniciar", json={"usuario": usuario, "contrasena": CLAVE})
    assert r.status_code == 200, r.text
    return c


admin, almacen, cajero1, cajero2 = (cliente(u) for u in ("admin", "almacen1", "cajero1", "cajero2"))

print("RBAC en servidor (RNF-08)")
ok(cajero1.post("/usuarios", json={}).status_code == 403, "cajero no puede crear usuarios → 403")
ok(cajero1.post("/ventas/1/anular", json={"motivo": "prueba"}).status_code == 403, "cajero no puede anular → 403")
ok(almacen.post("/ventas", json={"items": [], "pagos": []}).status_code in (403, 422), "almacenero no vende")
ok(httpx.get(BASE + "/productos").status_code == 401, "sin sesión → 401")

print("Catálogo y lotes (RF-03, RF-05)")
cat = almacen.get("/categorias").json()[0]["id"]
p = almacen.post("/productos", json={"categoria_id": cat, "codigo_barras": "999000111", "sku": "tst-fefo",
                                     "nombre": "Producto prueba FEFO", "precio_unitario": "10.00",
                                     "stock_minimo": 2}).json()
ok(p["sku"] == "TST-FEFO", "SKU normalizado a mayúsculas")
dup = almacen.post("/productos", json={"categoria_id": cat, "codigo_barras": "999000111", "sku": "OTRO",
                                       "nombre": "Duplicado", "precio_unitario": "1", "stock_minimo": 1})
ok(dup.status_code == 409, "código de barras duplicado rechazado (RN-03.1)")
hoy = date.today()
vencido = almacen.post("/lotes", json={"producto_id": p["id"], "codigo_lote": "VENC", "fecha_vencimiento": str(hoy),
                                       "cantidad": 5, "costo_unitario": "5"})
ok(vencido.status_code == 400, "lote que vence hoy rechazado (RN-05.1)")
la = almacen.post("/lotes", json={"producto_id": p["id"], "codigo_lote": "lote-a",
                                  "fecha_vencimiento": str(hoy + timedelta(days=10)), "cantidad": 5,
                                  "costo_unitario": "6.00"}).json()
lb = almacen.post("/lotes", json={"producto_id": p["id"], "codigo_lote": "lote-b",
                                  "fecha_vencimiento": str(hoy + timedelta(days=30)), "cantidad": 10,
                                  "costo_unitario": "6.50"}).json()
lc = almacen.post("/lotes", json={"producto_id": p["id"], "codigo_lote": "lote-c",
                                  "fecha_vencimiento": str(hoy + timedelta(days=60)), "cantidad": 3,
                                  "costo_unitario": "6.50"}).json()
ok(almacen.get(f"/productos/{p['id']}").json()["stock"] == 18, "stock consolidado = 18")
ok(almacen.get("/productos/codigo_barras/999000111").json()["id"] == p["id"], "búsqueda por escáner")

print("Turnos de caja (RF-06)")
ok(cajero1.post("/ventas", json={"items": [{"producto_id": p["id"], "cantidad": 1}],
                                 "pagos": [{"metodo_pago": "efectivo", "monto": "10"}]}).status_code == 409,
   "no se vende sin turno abierto (RN-06.1)")
cajas = cajero1.get("/cajas").json()
t1 = cajero1.post("/turnos_caja", json={"caja_id": cajas[0]["id"], "monto_inicial": "100.00"})
ok(t1.status_code == 201, "cajero1 abre turno")
ok(cajero2.post("/turnos_caja", json={"caja_id": cajas[0]["id"], "monto_inicial": "50"}).status_code == 409,
   "misma caja no admite dos turnos (RN-06.4)")
ok(cajero2.post("/turnos_caja", json={"caja_id": cajas[1]["id"], "monto_inicial": "50"}).status_code == 201,
   "cajero2 abre turno en otra caja")
t1 = t1.json()
ok("monto_ventas_sistema" not in cajero1.get("/turnos_caja/actual").json()["turno"], "arqueo ciego: sin montos teóricos")

print("FEFO y partición (RF-07, RF-08)")
v1 = cajero1.post("/ventas", json={"items": [{"producto_id": p["id"], "cantidad": 7}],
                                   "pagos": [{"metodo_pago": "efectivo", "monto": "100.00"}]})
ok(v1.status_code == 201, "venta registrada")
v1 = v1.json()
asign = {l["codigo_lote"]: l["cantidad"] for l in v1["lineas"]}
ok(asign == {"LOTE-A": 5, "LOTE-B": 2}, f"FEFO 5 de A + 2 de B → {asign}")
ok(v1["monto_total"] == 70.0 and v1["pagos"][0]["monto_vuelto"] == 30.0, "total S/ 70.00, vuelto S/ 30.00")
ok(abs(v1["monto_subtotal"] + v1["monto_impuesto"] - 70.0) < 0.001 and v1["monto_subtotal"] == 59.32,
   "IGV incluido: base 59.32 + IGV 10.68 (RN-10.3)")
v2 = cajero1.post("/ventas", json={"items": [{"producto_id": p["id"], "cantidad": 5, "lote_id": lc["id"]}],
                                   "pagos": [{"metodo_pago": "tarjeta_debito", "monto": "20.00", "referencia": "OP1"},
                                             {"metodo_pago": "efectivo", "monto": "40.00"}]}).json()
asign = {l["codigo_lote"]: l["cantidad"] for l in v2["lineas"]}
ok(asign == {"LOTE-C": 3, "LOTE-B": 2}, f"manual C(3) + saldo FEFO B(2) → {asign} (RN-08.2)")
pagos = {p_["metodo_pago"]: p_ for p_ in v2["pagos"]}
ok(pagos["efectivo"]["monto_pagado"] == 30.0 and pagos["efectivo"]["monto_vuelto"] == 10.0, "pago mixto con vuelto")
ok(int(v2["numero_ticket"][-6:]) == int(v1["numero_ticket"][-6:]) + 1, "folio correlativo sin saltos")
falla = cajero1.post("/ventas", json={"items": [{"producto_id": p["id"], "cantidad": 1}],
                                     "pagos": [{"metodo_pago": "efectivo", "monto": "1.00"}]})
ok(falla.status_code == 400, "pago insuficiente rechazado (RN-11.1)")
v_fallido_folio = cajero1.post("/ventas", json={"items": [{"producto_id": p["id"], "cantidad": 1}],
                                                "pagos": [{"metodo_pago": "efectivo", "monto": "10"}]}).json()
ok(int(v_fallido_folio["numero_ticket"][-6:]) == int(v2["numero_ticket"][-6:]) + 1,
   "una venta rechazada no consume folio")

print("Concurrencia: dos cajas por la última unidad (RF-09)")
stock = admin.get(f"/productos/{p['id']}").json()["stock"]
ok(stock == 5, f"quedan {stock} unidades")
# Dejar 1 unidad
cajero1.post("/ventas", json={"items": [{"producto_id": p["id"], "cantidad": 4}],
                              "pagos": [{"metodo_pago": "efectivo", "monto": "40"}]})
resultados = []


def vender(c):
    r = c.post("/ventas", json={"items": [{"producto_id": p["id"], "cantidad": 1}],
                                "pagos": [{"metodo_pago": "efectivo", "monto": "10"}]})
    resultados.append(r.status_code)


hilos = [threading.Thread(target=vender, args=(c,)) for c in (cajero1, cajero2)]
[h.start() for h in hilos]
[h.join() for h in hilos]
ok(sorted(resultados) == [201, 409], f"una venta aceptada y otra rechazada → {sorted(resultados)}")
ok(admin.get(f"/productos/{p['id']}").json()["stock"] == 0, "stock final 0, nunca negativo")

print("Anulación (RF-12)")
an = admin.post(f"/ventas/{v1['id']}/anular", json={"motivo": "Error de digitación"})
ok(an.status_code == 200 and an.json()["estado"] == "anulada", "admin anula la venta")
lotes = {l["codigo_lote"]: l["stock_actual"] for l in admin.get("/lotes", params={"producto_id": p["id"]}).json()}
ok(lotes["LOTE-A"] == 5, f"stock vuelve exactamente a sus lotes de origen → {lotes}")
ok(admin.post(f"/ventas/{v1['id']}/anular", json={"motivo": "otra vez"}).status_code == 409, "no se anula dos veces")
dsn = os.getenv("PG_SUPERUSUARIO_DSN")
if dsn:
    import psycopg
    with psycopg.connect(dsn, autocommit=True) as cx:
        cx.execute("UPDATE venta SET fecha_hora_venta = now() - interval '11 days' WHERE id = %s", (v2["id"],))
    ok(admin.post(f"/ventas/{v2['id']}/anular", json={"motivo": "fuera de plazo"}).status_code == 409,
       "anulación con más de 10 días rechazada (RN-12.4)")

print("Cierre de turno con arqueo (RF-06)")
cierre = cajero1.post(f"/turnos_caja/{t1['id']}/cerrar", json={"monto_declarado": "150.00"}).json()
ok("diferencia" not in cierre, "el cajero no ve la diferencia (RN-06.3)")
turno = next(t for t in admin.get("/turnos_caja").json() if t["id"] == t1["id"])
# efectivo neto de ventas emitidas (v1 anulada se excluye)
print(f"    ventas efectivo sistema={turno['monto_ventas_sistema']} diferencia={turno['diferencia']}")
ok(turno["diferencia"] == 150.0 - (100.0 + turno["monto_ventas_sistema"]), "diferencia = declarado − (inicial + ventas)")

print("Mermas (RF-13)")
venc = next(l for l in admin.get("/lotes", params={"semaforo": "rojo", "solo_con_stock": True}).json())
m = admin.post("/mermas", json={"lote_id": venc["id"], "cantidad": venc["stock_actual"], "motivo": "vencimiento",
                                "justificacion": "Lote vencido retirado de anaquel"})
ok(m.status_code == 201, "merma de lote vencido registrada")
ok(admin.post("/mermas", json={"lote_id": venc["id"], "cantidad": 1, "motivo": "rotura",
                               "justificacion": "Más de lo que hay en stock"}).status_code == 409,
   "merma mayor al stock rechazada")

print("Usuarios y seguridad (RF-01, RF-02)")
ok(admin.patch("/usuarios/1/estado", json={"estado_activo": False}).status_code == 409,
   "no se deshabilita al último administrador (RN-02.2)")
intentos = [httpx.post(BASE + "/sesion/iniciar", json={"usuario": "cajero2", "contrasena": "mala"}).status_code
            for _ in range(5)]
bloq = httpx.post(BASE + "/sesion/iniciar", json={"usuario": "cajero2", "contrasena": CLAVE})
ok(intentos == [401] * 5 and bloq.status_code == 401, "bloqueo tras 5 intentos fallidos (RN-01.4)")
aud = admin.get("/auditoria", params={"accion": "BLOQUEO_CUENTA"}).json()
ok(aud["total"] >= 1, "bloqueo registrado en auditoría")
texto = str(admin.get("/auditoria", params={"limite": 500}).json())
ok(CLAVE not in texto and "$2b$" not in texto, "auditoría sin contraseñas ni hashes (RNF-10)")
d = admin.get("/metricas/dashboard")
ok(d.status_code == 200 and d.json()["hoy"]["tickets"] >= 1, "dashboard responde")

print(f"\n{'TODO OK' if not fallos else f'{fallos} FALLO(S)'}")
sys.exit(1 if fallos else 0)
