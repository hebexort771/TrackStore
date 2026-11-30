"""Autenticación, sesiones del lado servidor y autorización RBAC (RF-01, RNF-07, RNF-08)."""
import hashlib
import secrets
from dataclasses import dataclass
from datetime import timedelta

import bcrypt
from fastapi import Depends, Request
from sqlalchemy import func, or_, select, update
from sqlalchemy.orm import Session

from . import auditoria
from .config import (BCRYPT_COSTE, MAX_INTENTOS_FALLIDOS, MINUTOS_BLOQUEO, MINUTOS_INACTIVIDAD,
                     NOMBRE_COOKIE)
from .db import obtener_db
from .errores import ErrorNegocio
from .modelos import Sesion, Usuario

ADMIN = "administrador"
ALMACENERO = "almacenero"
CAJERO = "cajero"
TODOS = (ADMIN, ALMACENERO, CAJERO)

MENSAJE_LOGIN_FALLIDO = "Credenciales inválidas o cuenta bloqueada temporalmente."
_HASH_FICTICIO = bcrypt.hashpw(b"tiempo-constante", bcrypt.gensalt(BCRYPT_COSTE))


# --------------------------------------------------------------------------- hashing
def hashear_contrasena(contrasena: str) -> str:
    return bcrypt.hashpw(contrasena.encode("utf-8"), bcrypt.gensalt(BCRYPT_COSTE)).decode("ascii")


def verificar_contrasena(contrasena: str, password_hash: str) -> bool:
    try:
        return bcrypt.checkpw(contrasena.encode("utf-8"), password_hash.encode("ascii"))
    except ValueError:
        return False


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("ascii")).hexdigest()


def ip_cliente(request: Request) -> str | None:
    return request.client.host if request.client else None


# --------------------------------------------------------------------------- actor
@dataclass
class Actor:
    usuario: Usuario
    ip: str | None
    sesion_id: int

    @property
    def id(self) -> int:
        return self.usuario.id

    @property
    def rol(self) -> str:
        return self.usuario.rol.nombre

    @property
    def es_admin(self) -> bool:
        return self.rol == ADMIN


# --------------------------------------------------------------------------- login
def iniciar_sesion(db: Session, identificador: str, contrasena: str, ip: str | None) -> tuple[str, Usuario]:
    ident = identificador.strip().lower()
    usuario = db.scalar(
        select(Usuario)
        .where(or_(func.lower(Usuario.username) == ident, func.lower(Usuario.email) == ident))
        .with_for_update(of=Usuario)
        .execution_options(populate_existing=True)
    )
    if usuario is None:
        bcrypt.checkpw(contrasena.encode("utf-8")[:72], _HASH_FICTICIO)  # tiempo constante
        auditoria.registrar_aparte(accion="LOGIN_FALLIDO", tabla="usuario", resultado="denegado",
                                   nuevo={"usuario_ingresado": identificador[:60]}, ip=ip)
        raise ErrorNegocio(401, MENSAJE_LOGIN_FALLIDO)

    ahora = db.scalar(select(func.now()))
    bloqueado = usuario.bloqueado_hasta is not None and usuario.bloqueado_hasta > ahora
    if bloqueado or not usuario.estado_activo or not usuario.rol.estado_activo:
        bcrypt.checkpw(contrasena.encode("utf-8")[:72], _HASH_FICTICIO)
        motivo = "cuenta_bloqueada" if bloqueado else "cuenta_inactiva"
        db.rollback()
        auditoria.registrar_aparte(accion="LOGIN_FALLIDO", tabla="usuario", registro_id=usuario.id,
                                   resultado="denegado", nuevo={"motivo": motivo}, ip=ip)
        raise ErrorNegocio(401, MENSAJE_LOGIN_FALLIDO)

    if not verificar_contrasena(contrasena, usuario.password_hash):
        usuario.intentos_fallidos += 1
        auditoria.registrar(db, accion="LOGIN_FALLIDO", tabla="usuario", registro_id=usuario.id,
                            resultado="denegado", nuevo={"intentos_fallidos": usuario.intentos_fallidos}, ip=ip)
        if usuario.intentos_fallidos >= MAX_INTENTOS_FALLIDOS:  # RN-01.4
            usuario.bloqueado_hasta = ahora + timedelta(minutes=MINUTOS_BLOQUEO)
            usuario.intentos_fallidos = 0
            auditoria.registrar(db, accion="BLOQUEO_CUENTA", tabla="usuario", registro_id=usuario.id,
                                resultado="denegado", nuevo={"bloqueado_hasta": usuario.bloqueado_hasta}, ip=ip)
        db.commit()
        raise ErrorNegocio(401, MENSAJE_LOGIN_FALLIDO)

    usuario.intentos_fallidos = 0
    usuario.bloqueado_hasta = None
    token = secrets.token_urlsafe(32)
    sesion = Sesion(usuario_id=usuario.id, token_hash=_hash_token(token), direccion_ip=ip)
    db.add(sesion)
    db.flush()
    auditoria.registrar(db, accion="LOGIN", tabla="sesion", registro_id=sesion.id, usuario_id=usuario.id, ip=ip)
    db.commit()
    return token, usuario


def cerrar_sesion(db: Session, actor: Actor) -> None:
    db.execute(update(Sesion).where(Sesion.id == actor.sesion_id)
               .values(estado_activo=False, fecha_hora_cierre=func.now()))
    auditoria.registrar(db, accion="LOGOUT", tabla="sesion", registro_id=actor.sesion_id,
                        usuario_id=actor.id, ip=actor.ip)
    db.commit()


def revocar_sesiones_de(db: Session, usuario_id: int) -> None:
    db.execute(update(Sesion).where(Sesion.usuario_id == usuario_id, Sesion.estado_activo)
               .values(estado_activo=False, fecha_hora_cierre=func.now()))


# --------------------------------------------------------------------------- dependencias
def actor_actual(request: Request, db: Session = Depends(obtener_db)) -> Actor:
    token = request.cookies.get(NOMBRE_COOKIE)
    if not token or len(token) > 100:
        raise ErrorNegocio(401, "Sesión no iniciada.")
    limite = func.now() - timedelta(minutes=MINUTOS_INACTIVIDAD)
    sesion = db.scalar(select(Sesion).where(Sesion.token_hash == _hash_token(token), Sesion.estado_activo))
    if sesion is None:
        raise ErrorNegocio(401, "Sesión no válida o expirada.")
    vigente = db.scalar(select(sesion.ultimo_acceso > limite))
    usuario = sesion.usuario
    if not vigente or not usuario.estado_activo:  # RN-01.3
        sesion.estado_activo = False
        sesion.fecha_hora_cierre = func.now()
        auditoria.registrar(db, accion="SESION_EXPIRADA", tabla="sesion", registro_id=sesion.id,
                            usuario_id=usuario.id, resultado="denegado", ip=ip_cliente(request))
        db.commit()
        raise ErrorNegocio(401, "Su sesión expiró por inactividad. Inicie sesión nuevamente.")
    sesion.ultimo_acceso = func.now()
    db.commit()
    return Actor(usuario=usuario, ip=ip_cliente(request), sesion_id=sesion.id)


def requiere_roles(*roles: str):
    """Dependencia RBAC: valida el rol en el servidor en cada endpoint (RNF-08)."""

    def _dependencia(request: Request, actor: Actor = Depends(actor_actual)) -> Actor:
        if actor.rol not in roles:
            auditoria.registrar_aparte(
                accion="ACCESO_DENEGADO", tabla="sistema", usuario_id=actor.id, resultado="denegado",
                nuevo={"metodo": request.method, "ruta": request.url.path, "rol": actor.rol}, ip=actor.ip)
            raise ErrorNegocio(403, "No tiene permisos para realizar esta operación.")
        return actor

    return _dependencia
