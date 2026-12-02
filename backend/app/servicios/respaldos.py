"""Respaldo en caliente de la base de datos con pg_dump (RNF-04)."""
import os
import subprocess
from datetime import datetime
from pathlib import Path

from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from .. import auditoria
from ..config import DATABASE_URL, RESPALDOS_DIR, ZONA_HORARIA
from ..errores import ErrorNegocio
from ..seguridad import Actor


def generar_respaldo(db: Session, actor: Actor) -> Path:
    url = make_url(DATABASE_URL)
    RESPALDOS_DIR.mkdir(parents=True, exist_ok=True)
    marca = datetime.now(ZONA_HORARIA).strftime("%Y%m%d_%H%M%S")
    destino = RESPALDOS_DIR / f"trackstore_{marca}.sql"
    entorno = {**os.environ, "PGPASSWORD": url.password or ""}
    comando = ["pg_dump", "--no-owner", "--no-privileges", "--format=plain", "--encoding=UTF8",
               "-h", url.host or url.query.get("host") or "localhost",            # socket Unix vía ?host= (DEF-05)
               "-p", str(url.port or url.query.get("port") or 5432), "-U", url.username or "", "-d",
               url.database or "", "-f", str(destino)]
    try:
        resultado = subprocess.run(comando, env=entorno, capture_output=True, text=True, timeout=300, check=False)
    except FileNotFoundError as e:
        raise ErrorNegocio(500, "pg_dump no está instalado en el servidor de la aplicación.") from e
    if resultado.returncode != 0:
        auditoria.registrar_aparte(accion="RESPALDO_BD", tabla="sistema", usuario_id=actor.id, resultado="error",
                                   nuevo={"error": resultado.stderr[-300:]}, ip=actor.ip)
        raise ErrorNegocio(500, "No se pudo generar el respaldo. Revise los registros del servidor.")
    auditoria.registrar(db, accion="RESPALDO_BD", tabla="sistema", usuario_id=actor.id,
                        nuevo={"archivo": destino.name, "bytes": destino.stat().st_size}, ip=actor.ip)
    db.commit()
    return destino
