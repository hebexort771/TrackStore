"""Servicios de caja: apertura y cierre de turno con arqueo ciego (RF-06)."""
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .. import auditoria
from ..errores import conflicto, no_encontrado, traducir_integridad
from ..esquemas import TurnoAbrir, TurnoCerrar
from ..modelos import Caja, Pago, TurnoCaja, Venta
from ..seguridad import Actor


def turno_dict(t: TurnoCaja, completo: bool) -> dict:
    """`completo=False` oculta los montos teóricos al cajero (arqueo ciego, RN-06.2/RN-06.3)."""
    datos = {"id": t.id, "caja_id": t.caja_id, "codigo_caja": t.caja.codigo_caja, "usuario_id": t.usuario_id,
             "usuario": t.usuario.nombre_completo, "fecha_hora_apertura": t.fecha_hora_apertura,
             "monto_inicial": t.monto_inicial, "fecha_hora_cierre": t.fecha_hora_cierre, "estado": t.estado}
    if completo:
        datos.update({"monto_ventas_sistema": t.monto_ventas_sistema, "monto_declarado": t.monto_declarado,
                      "diferencia": t.diferencia})
    return datos


def turno_abierto_de(db: Session, usuario_id: int) -> TurnoCaja | None:
    return db.scalar(select(TurnoCaja).where(TurnoCaja.usuario_id == usuario_id, TurnoCaja.estado == "abierto"))


def turno_actual(db: Session, actor: Actor) -> dict | None:
    turno = turno_abierto_de(db, actor.id)
    if turno is None:
        return None
    datos = turno_dict(turno, completo=False)
    datos["tickets_emitidos"] = db.scalar(select(func.count()).select_from(Venta)
                                          .where(Venta.turno_caja_id == turno.id, Venta.estado == "emitida"))
    return datos


def abrir_turno(db: Session, actor: Actor, datos: TurnoAbrir) -> dict:
    caja = db.get(Caja, datos.caja_id)
    if caja is None or not caja.estado_activo:
        raise conflicto("La caja no existe o está deshabilitada.")
    if turno_abierto_de(db, actor.id):
        raise conflicto("Ya tiene un turno de caja abierto (RN-06.4).")
    turno = TurnoCaja(caja_id=caja.id, usuario_id=actor.id, monto_inicial=datos.monto_inicial)
    db.add(turno)
    try:
        db.flush()
    except IntegrityError as e:  # carrera: otra terminal abrió la misma caja
        db.rollback()
        raise traducir_integridad(e) from e
    auditoria.registrar(db, accion="APERTURA_TURNO", tabla="turno_caja", registro_id=turno.id, usuario_id=actor.id,
                        nuevo={"caja": caja.codigo_caja, "monto_inicial": datos.monto_inicial}, ip=actor.ip)
    db.commit()
    db.refresh(turno)
    return turno_dict(turno, completo=False)


def efectivo_neto_turno(db: Session, turno_id: int) -> Decimal:
    """RN-06.5: efectivo aplicado (ya descontado el vuelto) de ventas emitidas del turno."""
    total = db.scalar(select(func.coalesce(func.sum(Pago.monto_pagado), 0))
                      .join(Venta, Venta.id == Pago.venta_id)
                      .where(Venta.turno_caja_id == turno_id, Venta.estado == "emitida",
                             Pago.metodo_pago == "efectivo"))
    return Decimal(total).quantize(Decimal("0.01"))


def cerrar_turno(db: Session, actor: Actor, turno_id: int, datos: TurnoCerrar) -> dict:
    turno = db.get(TurnoCaja, turno_id, with_for_update={"of": TurnoCaja}, populate_existing=True)
    if turno is None:
        raise no_encontrado("Turno")
    if turno.usuario_id != actor.id:
        raise conflicto("Solo puede cerrar su propio turno de caja.")
    if turno.estado != "abierto":
        raise conflicto("El turno ya está cerrado.")
    ventas_efectivo = efectivo_neto_turno(db, turno.id)
    turno.monto_ventas_sistema = ventas_efectivo
    turno.monto_declarado = datos.monto_declarado
    turno.diferencia = datos.monto_declarado - (turno.monto_inicial + ventas_efectivo)
    turno.estado = "cerrado"
    turno.fecha_hora_cierre = func.now()
    auditoria.registrar(db, accion="CIERRE_TURNO", tabla="turno_caja", registro_id=turno.id, usuario_id=actor.id,
                        nuevo={"monto_inicial": turno.monto_inicial, "monto_ventas_sistema": ventas_efectivo,
                               "monto_declarado": datos.monto_declarado, "diferencia": turno.diferencia},
                        ip=actor.ip)
    db.commit()
    db.refresh(turno)
    return turno_dict(turno, completo=actor.es_admin)


def listar_turnos(db: Session, *, estado: str | None = None, limite: int = 200) -> list[dict]:
    consulta = select(TurnoCaja).order_by(TurnoCaja.id.desc()).limit(limite)
    if estado in ("abierto", "cerrado"):
        consulta = consulta.where(TurnoCaja.estado == estado)
    return [turno_dict(t, completo=True) for t in db.scalars(consulta).all()]
