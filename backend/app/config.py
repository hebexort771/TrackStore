"""Configuración central de TrackStore (variables de entorno)."""
import os
from decimal import Decimal
from pathlib import Path
from zoneinfo import ZoneInfo

DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql+psycopg://trackstore_app:trackstore_app@localhost:5432/trackstore",
)

# RN-10.3: tasa de IGV vigente (18 % en 2026). Se congela en cada venta.
TASA_IGV = Decimal(os.getenv("TASA_IGV", "0.18"))

ZONA_HORARIA = ZoneInfo("America/Lima")

# RN-01.3 / RN-01.4
MINUTOS_INACTIVIDAD = int(os.getenv("MINUTOS_INACTIVIDAD", "15"))
MAX_INTENTOS_FALLIDOS = int(os.getenv("MAX_INTENTOS_FALLIDOS", "5"))
MINUTOS_BLOQUEO = int(os.getenv("MINUTOS_BLOQUEO", "15"))

# RN-12.4
DIAS_PLAZO_ANULACION = 10

# RNF-07: bcrypt con coste >= 12
BCRYPT_COSTE = max(12, int(os.getenv("BCRYPT_COSTE", "12")))

# En red local sin HTTPS debe ser false; con HTTPS (proxy inverso) poner true.
COOKIE_SEGURA = os.getenv("COOKIE_SEGURA", "false").lower() == "true"
NOMBRE_COOKIE = "trackstore_sesion"
MARCA_SESION = "trackstore_activa"   # cookie visible para JS, sin datos: solo indica que hay sesión

SERIE_TICKET = os.getenv("SERIE_TICKET", "TCK")

BASE_DIR = Path(__file__).resolve().parent.parent
FRONTEND_DIR = Path(os.getenv("FRONTEND_DIR", BASE_DIR.parent / "frontend"))
RESPALDOS_DIR = Path(os.getenv("RESPALDOS_DIR", BASE_DIR.parent / "respaldos"))

NOMBRE_NEGOCIO = os.getenv("NOMBRE_NEGOCIO", "TrackStore")
RUC_NEGOCIO = os.getenv("RUC_NEGOCIO", "")
DIRECCION_NEGOCIO = os.getenv("DIRECCION_NEGOCIO", "")
