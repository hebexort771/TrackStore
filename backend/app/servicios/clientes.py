"""Servicio de clientes (RF-16). El cliente es opcional en la venta (Decisión 5)."""
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .. import auditoria
from ..errores import no_encontrado, traducir_integridad
from ..esquemas import ClienteEntrada
from ..modelos import Cliente
from ..seguridad import Actor


def cliente_dict(c: Cliente) -> dict:
    return {"id": c.id, "tipo_documento": c.tipo_documento, "numero_documento": c.numero_documento,
            "nombres_razon_social": c.nombres_razon_social, "telefono": c.telefono, "email": c.email,
            "direccion": c.direccion, "estado_activo": c.estado_activo, "fecha_hora_registro": c.fecha_hora_registro}


def listar_clientes(db: Session, q: str | None = None, incluir_inactivos: bool = False, limite: int = 100) -> list[dict]:
    consulta = select(Cliente).order_by(Cliente.nombres_razon_social)
    if not incluir_inactivos:
        consulta = consulta.where(Cliente.estado_activo.is_(True))
    if q:
        patron = f"%{q.strip()}%"
        consulta = consulta.where(or_(Cliente.nombres_razon_social.ilike(patron),
                                      Cliente.numero_documento.startswith(q.strip().upper(), autoescape=True)))
    return [cliente_dict(c) for c in db.scalars(consulta.limit(min(limite, 500))).all()]


def guardar_cliente(db: Session, actor: Actor, datos: ClienteEntrada, cliente_id: int | None = None) -> dict:
    if cliente_id is None:
        cliente = Cliente(**datos.model_dump())
        db.add(cliente)
        accion, anterior = "CREAR_CLIENTE", None
    else:
        cliente = db.get(Cliente, cliente_id, with_for_update={"of": Cliente}, populate_existing=True)
        if cliente is None:
            raise no_encontrado("Cliente")
        anterior = cliente_dict(cliente)
        for campo, valor in datos.model_dump().items():
            setattr(cliente, campo, valor)
        accion = "ACTUALIZAR_CLIENTE"
    try:
        db.flush()
    except IntegrityError as e:
        db.rollback()
        raise traducir_integridad(e) from e
    auditoria.registrar(db, accion=accion, tabla="cliente", registro_id=cliente.id, usuario_id=actor.id,
                        anterior=anterior, nuevo=datos.model_dump(), ip=actor.ip)
    db.commit()
    db.refresh(cliente)
    return cliente_dict(cliente)


def cambiar_estado_cliente(db: Session, actor: Actor, cliente_id: int, activo: bool) -> dict:
    cliente = db.get(Cliente, cliente_id, with_for_update={"of": Cliente}, populate_existing=True)
    if cliente is None:
        raise no_encontrado("Cliente")
    cliente.estado_activo = activo
    auditoria.registrar(db, accion="ESTADO_CLIENTE", tabla="cliente", registro_id=cliente.id, usuario_id=actor.id,
                        nuevo={"estado_activo": activo}, ip=actor.ip)
    db.commit()
    return cliente_dict(cliente)
