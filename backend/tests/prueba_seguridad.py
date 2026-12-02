"""Siete pruebas de seguridad de TrackStore contra un servidor en ejecución y una BD recién sembrada.

Uso:  TS_CLAVE_DEMO=<contraseña de los usuarios de seed.sql> BASE_URL=http://localhost:8000 python tests/prueba_seguridad.py
Cubre los procesos de catálogo, lotes, ventas, caja, mermas, anulación y usuarios (RNF-05 a RNF-10).
"""
import os
import secrets
import sys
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


def cliente(usuario: str, clave: str = None) -> httpx.Client:
    c = httpx.Client(base_url=BASE, timeout=30)
    r = c.post("/sesion/iniciar", json={"usuario": usuario, "contrasena": clave or CLAVE})
    assert r.status_code == 200, r.text
    return c


admin, almacen, cajero = (cliente(u) for u in ("admin", "almacen1", "cajero1"))
anonimo = httpx.Client(base_url=BASE, timeout=30)

print("S1. Autenticación: sin sesión no hay acceso a ningún proceso")
protegidos = [("GET", "/productos"), ("POST", "/productos"), ("GET", "/lotes"), ("POST", "/lotes"), ("POST", "/ventas"),
              ("GET", "/ventas"), ("POST", "/turnos_caja"), ("POST", "/mermas"), ("POST", "/ventas/1/anular"),
              ("GET", "/usuarios"), ("GET", "/auditoria"), ("GET", "/metricas/dashboard")]
codigos = {f"{m} {r}": anonimo.request(m, r, json={}).status_code for m, r in protegidos}
ok(all(c == 401 for c in codigos.values()), f"{len(protegidos)} endpoints responden 401 sin sesión")
falso = httpx.Client(base_url=BASE, timeout=30, cookies={"trackstore_sesion": secrets.token_urlsafe(32)})
ok(falso.get("/productos").status_code == 401, "una cookie de sesión inventada se rechaza (401)")

print("S2. Autorización por rol (RBAC) en el servidor")
ok(cajero.post("/productos", json={}).status_code == 403, "cajero no crea productos → 403")
ok(cajero.post("/lotes", json={}).status_code == 403, "cajero no registra lotes → 403")
ok(cajero.post("/mermas", json={}).status_code == 403, "cajero no registra mermas → 403")
ok(cajero.post("/ventas/1/anular", json={"motivo": "prueba"}).status_code == 403, "cajero no anula ventas → 403")
ok(cajero.get("/usuarios").status_code == 403 and cajero.get("/auditoria").status_code == 403, "cajero no ve usuarios ni auditoría → 403")
ok(almacen.post("/ventas", json={}).status_code == 403, "almacenero no vende → 403")
ok(almacen.post("/turnos_caja", json={}).status_code == 403, "almacenero no abre caja → 403")
ok(almacen.get("/metricas/dashboard").status_code == 403, "almacenero no ve el dashboard → 403")

print("S3. Inyección SQL")
inj = anonimo.post("/sesion/iniciar", json={"usuario": "admin' OR '1'='1' --", "contrasena": "x' OR '1'='1"})
ok(inj.status_code == 401, "login con inyección SQL rechazado (401)")
busq = almacen.get("/productos", params={"q": "' OR 1=1; DROP TABLE producto; --"})
ok(busq.status_code == 200 and busq.json() == [] or (isinstance(busq.json(), dict) and not busq.json().get("items")),
   "búsqueda con inyección devuelve 0 resultados, sin error")
ok(almacen.get("/productos").status_code == 200, "la tabla de productos sigue intacta")

print("S4. Scripts maliciosos (XSS) y cabeceras de seguridad")
cat = almacen.get("/categorias").json()[0]["id"]
xss = "<img src=x onerror=alert(1)>"
p = almacen.post("/productos", json={"categoria_id": cat, "codigo_barras": "888000222", "sku": "SEG-XSS",
                                     "nombre": xss, "precio_unitario": "5.00", "stock_minimo": 1})
ok(p.status_code == 201 and p.json()["nombre"] == xss, "el texto se guarda tal cual, como dato (no se ejecuta)")
h = httpx.get(BASE.removesuffix("/api") + "/").headers
csp = h.get("content-security-policy", "")
ok("script-src 'self'" in csp and "unsafe-inline" not in csp.split("script-src")[1].split(";")[0],
   "CSP: solo scripts del propio servidor")
ok(h.get("x-frame-options") == "DENY" and h.get("x-content-type-options") == "nosniff", "X-Frame-Options DENY y nosniff")

print("S5. Validación de datos y reglas de negocio en el backend")
pid = p.json()["id"]
hoy = date.today()
ok(almacen.post("/lotes", json={"producto_id": pid, "codigo_lote": "SEG-1", "fecha_vencimiento": str(hoy + timedelta(days=30)),
                                "cantidad": -5, "costo_unitario": "1"}).status_code == 422, "cantidad negativa → 422")
ok(almacen.post("/lotes", json={"producto_id": pid, "codigo_lote": "SEG-2", "fecha_vencimiento": str(hoy - timedelta(days=1)),
                                "cantidad": 5, "costo_unitario": "1"}).status_code == 400, "lote ya vencido → 400")
almacen.post("/lotes", json={"producto_id": pid, "codigo_lote": "SEG-3", "fecha_vencimiento": str(hoy + timedelta(days=30)),
                             "cantidad": 2, "costo_unitario": "1"})
cajas = cajero.get("/cajas").json()
cajero.post("/turnos_caja", json={"caja_id": cajas[0]["id"], "monto_inicial": "20"})
sobre = cajero.post("/ventas", json={"items": [{"producto_id": pid, "cantidad": 5}],
                                     "pagos": [{"metodo_pago": "efectivo", "monto": "50"}]})
ok(sobre.status_code == 409, "vender más que el stock → 409 (nunca stock negativo)")
ok(cajero.post("/ventas", json={"items": [{"producto_id": pid, "cantidad": 1}],
                                "pagos": [{"metodo_pago": "efectivo", "monto": "1"}]}).status_code in (400, 409, 422),
   "pago menor que el total → rechazado")
ok(admin.post("/usuarios", json={"username": "debil01", "email": "d@x.pe", "nombre_completo": "Clave Débil",
                                 "rol": "cajero", "contrasena": "123"}).status_code == 422, "contraseña débil → 422")

print("S6. Fuerza bruta: bloqueo de cuenta")
nueva = "Prueba" + secrets.token_hex(4) + "9"
ok(admin.post("/usuarios", json={"username": "bloqueo01", "email": "b@x.pe", "nombre_completo": "Prueba Bloqueo",
                                 "rol": "cajero", "contrasena": nueva}).status_code == 201, "usuario de prueba creado")
for _ in range(5):
    anonimo.post("/sesion/iniciar", json={"usuario": "bloqueo01", "contrasena": "incorrecta1"})
ok(anonimo.post("/sesion/iniciar", json={"usuario": "bloqueo01", "contrasena": nueva}).status_code == 401,
   "tras 5 intentos fallidos, ni la contraseña correcta entra (bloqueo 15 min)")
r1 = anonimo.post("/sesion/iniciar", json={"usuario": "noexiste", "contrasena": "x"})
r2 = anonimo.post("/sesion/iniciar", json={"usuario": "admin", "contrasena": "incorrecta"})
ok(r1.json() == r2.json(), "mismo mensaje para usuario inexistente y contraseña errada (no revela usuarios)")

print("S7. Exposición de datos sensibles")
textos = [admin.get("/usuarios").text, admin.get("/sesion/yo").text, admin.get("/auditoria").text, cajero.get("/sesion/yo").text]
ok(not any("password_hash" in t or "$2b$" in t for t in textos), "ninguna respuesta incluye password_hash ni hashes")
ok(not any(nueva in t for t in textos), "la contraseña creada no aparece en la auditoría ni en respuestas")
mal = almacen.post("/productos", content=b"{json roto", headers={"content-type": "application/json"})
ok(mal.status_code == 422 and "Traceback" not in mal.text and "sqlalchemy" not in mal.text.lower(), "errores sin trazas internas del servidor")
ok(anonimo.get("/no_existe").status_code == 404, "ruta inexistente → 404 sin detalles internos")

print()
print("RESULTADO:", "TODAS LAS PRUEBAS DE SEGURIDAD APROBADAS" if fallos == 0 else f"{fallos} FALLO(S)")
sys.exit(1 if fallos else 0)
