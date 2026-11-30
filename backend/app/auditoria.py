"""Bitácora forense append-only (RF-14, RNF-10).

- `registrar`: se agrega a la transacción en curso (se confirma junto con la operación).
- `registrar_aparte`: usa su propia transacción; para eventos denegados o fallidos
  que deben persistir aunque la operación principal se revierta.
Nunca se registran contraseñas, hashes ni tokens.
"""
import json
from datetime import date, datetime
from decimal import Decimal
from typing import Any

from sqlalchemy.orm import Session

from .db import FabricaSesion
from .modelos import Auditoria

_CLAVES_PROHIBIDAS = ("password", "contrasena", "contraseña", "hash", "token", "secreto", "clave")


def _serializable(valor: Any) -> Any:
    if isinstance(valor, (Decimal,)):
        return str(valor)
    if isinstance(valor, (datetime, date)):
        return valor.isoformat()
    return str(valor)


def limpiar(datos: dict | None) -> dict | None:
    """Elimina recursivamente cualquier clave sensible y normaliza tipos a JSON."""
    if datos is None:
        return None

    def _filtrar(obj: Any) -> Any:
        if isinstance(obj, dict):
            return {k: _filtrar(v) for k, v in obj.items()
                    if not any(p in str(k).lower() for p in _CLAVES_PROHIBIDAS)}
        if isinstance(obj, (list, tuple)):
            return [_filtrar(v) for v in obj]
        return obj

    return json.loads(json.dumps(_filtrar(datos), default=_serializable))


def registrar(db: Session, *, accion: str, tabla: str, registro_id: int | None = None,
              resultado: str = "exitoso", usuario_id: int | None = None,
              anterior: dict | None = None, nuevo: dict | None = None, ip: str | None = None) -> None:
    db.add(Auditoria(
        usuario_id=usuario_id, accion=accion, tabla_afectada=tabla,
        registro_afectado_id=registro_id, estado_resultado=resultado,
        valor_anterior=limpiar(anterior), valor_nuevo=limpiar(nuevo), direccion_ip=ip,
    ))


def registrar_aparte(**kwargs: Any) -> None:
    db = FabricaSesion()
    try:
        registrar(db, **kwargs)
        db.commit()
    except Exception:  # la auditoría de un rechazo nunca debe tumbar la respuesta
        db.rollback()
    finally:
        db.close()
