"""Servicio de usuarios (RF-02) y perfil propio (RF-01)."""
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .. import auditoria
from ..errores import ErrorNegocio, conflicto, no_encontrado, traducir_integridad
from ..esquemas import CambioContrasena, UsuarioCrear, UsuarioEditar
from ..modelos import Rol, Usuario
from ..seguridad import ADMIN, Actor, hashear_contrasena, revocar_sesiones_de, verificar_contrasena


def usuario_dict(u: Usuario) -> dict:
    return {"id": u.id, "username": u.username, "email": u.email, "nombre_completo": u.nombre_completo,
            "rol": u.rol.nombre, "estado_activo": u.estado_activo, "bloqueado_hasta": u.bloqueado_hasta,
            "fecha_hora_creacion": u.fecha_hora_creacion}


def _rol(db: Session, nombre: str) -> Rol:
    rol = db.scalar(select(Rol).where(Rol.nombre == nombre, Rol.estado_activo.is_(True)))
    if rol is None:
        raise conflicto("El rol indicado no existe o está deshabilitado.")
    return rol


def _admins_activos(db: Session) -> int:
    return db.scalar(select(func.count()).select_from(Usuario).join(Rol, Rol.id == Usuario.rol_id)
                     .where(Rol.nombre == ADMIN, Usuario.estado_activo.is_(True)))


def listar_usuarios(db: Session) -> list[dict]:
    return [usuario_dict(u) for u in db.scalars(select(Usuario).order_by(Usuario.username)).all()]


def crear_usuario(db: Session, actor: Actor, datos: UsuarioCrear) -> dict:
    usuario = Usuario(rol_id=_rol(db, datos.rol).id, username=datos.username, email=datos.email.lower(),
                      nombre_completo=datos.nombre_completo, password_hash=hashear_contrasena(datos.contrasena))
    db.add(usuario)
    try:
        db.flush()
    except IntegrityError as e:
        db.rollback()
        raise traducir_integridad(e) from e
    auditoria.registrar(db, accion="CREAR_USUARIO", tabla="usuario", registro_id=usuario.id, usuario_id=actor.id,
                        nuevo={"username": usuario.username, "email": usuario.email, "rol": datos.rol}, ip=actor.ip)
    db.commit()
    db.refresh(usuario)
    return usuario_dict(usuario)


def editar_usuario(db: Session, actor: Actor, usuario_id: int, datos: UsuarioEditar) -> dict:
    usuario = db.get(Usuario, usuario_id, with_for_update={"of": Usuario}, populate_existing=True)
    if usuario is None:
        raise no_encontrado("Usuario")
    anterior = {"email": usuario.email, "nombre_completo": usuario.nombre_completo, "rol": usuario.rol.nombre}
    if usuario.rol.nombre == ADMIN and datos.rol != ADMIN and usuario.estado_activo and _admins_activos(db) <= 1:
        raise conflicto("Debe existir al menos un Administrador activo (RN-02.2).")
    usuario.email = datos.email.lower()
    usuario.nombre_completo = datos.nombre_completo
    usuario.rol_id = _rol(db, datos.rol).id
    cambios = {"email": usuario.email, "nombre_completo": usuario.nombre_completo, "rol": datos.rol}
    if datos.contrasena_nueva:
        usuario.password_hash = hashear_contrasena(datos.contrasena_nueva)
        usuario.intentos_fallidos = 0
        usuario.bloqueado_hasta = None
        revocar_sesiones_de(db, usuario.id)
        cambios["credencial_restablecida"] = True
    try:
        db.flush()
    except IntegrityError as e:
        db.rollback()
        raise traducir_integridad(e) from e
    if anterior["rol"] != datos.rol:
        revocar_sesiones_de(db, usuario.id)  # el nuevo rol aplica desde el próximo inicio de sesión
    auditoria.registrar(db, accion="ACTUALIZAR_USUARIO", tabla="usuario", registro_id=usuario.id,
                        usuario_id=actor.id, anterior=anterior, nuevo=cambios, ip=actor.ip)
    db.commit()
    db.expire_all()
    return usuario_dict(db.get(Usuario, usuario.id))


def cambiar_estado_usuario(db: Session, actor: Actor, usuario_id: int, activo: bool) -> dict:
    usuario = db.get(Usuario, usuario_id, with_for_update={"of": Usuario}, populate_existing=True)
    if usuario is None:
        raise no_encontrado("Usuario")
    if not activo and usuario.rol.nombre == ADMIN and usuario.estado_activo and _admins_activos(db) <= 1:
        raise conflicto("No puede deshabilitar al último Administrador activo (RN-02.2).")
    usuario.estado_activo = activo
    if activo:  # reactivar también desbloquea
        usuario.intentos_fallidos = 0
        usuario.bloqueado_hasta = None
    else:
        revocar_sesiones_de(db, usuario.id)
    auditoria.registrar(db, accion="ESTADO_USUARIO", tabla="usuario", registro_id=usuario.id, usuario_id=actor.id,
                        nuevo={"estado_activo": activo}, ip=actor.ip)
    db.commit()
    return usuario_dict(usuario)


def cambiar_contrasena_propia(db: Session, actor: Actor, datos: CambioContrasena) -> None:
    usuario = db.get(Usuario, actor.id, with_for_update={"of": Usuario}, populate_existing=True)
    if not verificar_contrasena(datos.contrasena_actual, usuario.password_hash):
        db.rollback()
        auditoria.registrar_aparte(accion="CAMBIO_CONTRASENA", tabla="usuario", registro_id=actor.id,
                                   usuario_id=actor.id, resultado="denegado", ip=actor.ip)
        raise ErrorNegocio(400, "La contraseña actual no es correcta.")
    if datos.contrasena_actual == datos.contrasena_nueva:
        raise ErrorNegocio(400, "La nueva contraseña debe ser distinta de la actual.")
    usuario.password_hash = hashear_contrasena(datos.contrasena_nueva)
    auditoria.registrar(db, accion="CAMBIO_CONTRASENA", tabla="usuario", registro_id=actor.id,
                        usuario_id=actor.id, ip=actor.ip)
    db.commit()
