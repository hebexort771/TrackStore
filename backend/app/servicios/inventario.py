"""Servicios de inventario: lotes (RF-05, RF-07) y mermas (RF-13)."""
from datetime import date

from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .. import auditoria
from ..errores import conflicto, invalido, no_encontrado, traducir_integridad
from ..esquemas import LoteCrear, LoteEditar, MermaEntrada
from ..modelos import Lote, Merma, Producto
from ..seguridad import Actor
from .catalogo import condicion_lote_vendible


def hoy(db: Session) -> date:
    return db.scalar(select(func.current_date()))


def semaforo(dias: int) -> str:
    """RN-15.1: verde > 30 días; amarillo 1–30; rojo vencido o vence hoy."""
    if dias <= 0:
        return "rojo"
    return "amarillo" if dias <= 30 else "verde"


def lote_dict(l: Lote, fecha_hoy: date) -> dict:
    dias = (l.fecha_vencimiento - fecha_hoy).days
    vendible = l.estado_activo and l.stock_actual > 0 and dias > 0
    return {
        "id": l.id, "producto_id": l.producto_id, "producto": l.producto.nombre, "sku": l.producto.sku,
        "codigo_lote": l.codigo_lote, "fecha_fabricacion": l.fecha_fabricacion,
        "fecha_vencimiento": l.fecha_vencimiento, "dias_para_vencer": dias, "semaforo": semaforo(dias),
        "cantidad_ingresada": l.cantidad_ingresada, "stock_actual": l.stock_actual,
        "costo_unitario": l.costo_unitario, "fecha_hora_ingreso": l.fecha_hora_ingreso,
        "estado_activo": l.estado_activo, "vendible": vendible,
    }


def lotes_vendibles(db: Session, producto_id: int) -> list[dict]:
    """RF-07: lotes vendibles en orden FEFO (vencimiento más próximo primero)."""
    fecha_hoy = hoy(db)
    lotes = db.scalars(select(Lote).where(Lote.producto_id == producto_id, *condicion_lote_vendible())
                       .order_by(Lote.fecha_vencimiento, Lote.id)).all()
    return [lote_dict(l, fecha_hoy) for l in lotes]


def listar_lotes(db: Session, *, producto_id: int | None = None, q: str | None = None,
                 semaforo_filtro: str | None = None, solo_con_stock: bool = False, limite: int = 300) -> list[dict]:
    fecha_hoy = hoy(db)
    consulta = select(Lote).join(Producto, Producto.id == Lote.producto_id).order_by(Lote.fecha_vencimiento, Lote.id)
    if producto_id:
        consulta = consulta.where(Lote.producto_id == producto_id)
    if q:
        patron = f"%{q.strip()}%"
        consulta = consulta.where(or_(Producto.nombre.ilike(patron), Lote.codigo_lote.ilike(patron),
                                      Producto.codigo_barras == q.strip(), Producto.sku.ilike(patron)))
    if solo_con_stock:
        consulta = consulta.where(Lote.stock_actual > 0)
    dias = Lote.fecha_vencimiento - func.current_date()
    if semaforo_filtro == "rojo":
        consulta = consulta.where(dias <= 0)
    elif semaforo_filtro == "amarillo":
        consulta = consulta.where(dias.between(1, 30))
    elif semaforo_filtro == "verde":
        consulta = consulta.where(dias > 30)
    return [lote_dict(l, fecha_hoy) for l in db.scalars(consulta.limit(min(limite, 1000))).all()]


def _campos_lote(l: Lote) -> dict:
    return {"producto_id": l.producto_id, "codigo_lote": l.codigo_lote, "fecha_fabricacion": l.fecha_fabricacion,
            "fecha_vencimiento": l.fecha_vencimiento, "cantidad_ingresada": l.cantidad_ingresada,
            "stock_actual": l.stock_actual, "costo_unitario": l.costo_unitario, "estado_activo": l.estado_activo}


def crear_lote(db: Session, actor: Actor, datos: LoteCrear) -> dict:
    producto = db.get(Producto, datos.producto_id)
    if producto is None or not producto.estado_activo:
        raise conflicto("El producto no existe o está descontinuado.")
    fecha_hoy = hoy(db)
    if datos.fecha_vencimiento <= fecha_hoy:  # RN-05.1
        raise invalido("No se admite mercadería vencida: la fecha de vencimiento debe ser posterior a hoy (RN-05.1).")
    if datos.fecha_fabricacion and datos.fecha_fabricacion > fecha_hoy:
        raise invalido("La fecha de fabricación no puede ser futura.")
    lote = Lote(producto_id=datos.producto_id, usuario_id=actor.id, codigo_lote=datos.codigo_lote.upper(),
                fecha_fabricacion=datos.fecha_fabricacion, fecha_vencimiento=datos.fecha_vencimiento,
                cantidad_ingresada=datos.cantidad, stock_actual=datos.cantidad,  # RN-05.3
                costo_unitario=datos.costo_unitario)
    db.add(lote)
    try:
        db.flush()
    except IntegrityError as e:
        db.rollback()
        raise traducir_integridad(e) from e
    auditoria.registrar(db, accion="ALTA_LOTE", tabla="lote", registro_id=lote.id, usuario_id=actor.id,
                        nuevo=_campos_lote(lote), ip=actor.ip)
    db.commit()
    db.refresh(lote)
    return lote_dict(lote, fecha_hoy)


def editar_lote(db: Session, actor: Actor, lote_id: int, datos: LoteEditar) -> dict:
    lote = db.get(Lote, lote_id, with_for_update={"of": Lote}, populate_existing=True)
    if lote is None:
        raise no_encontrado("Lote")
    anterior = _campos_lote(lote)
    lote.codigo_lote = datos.codigo_lote.upper()
    lote.fecha_fabricacion = datos.fecha_fabricacion
    lote.fecha_vencimiento = datos.fecha_vencimiento
    lote.costo_unitario = datos.costo_unitario
    lote.estado_activo = datos.estado_activo
    try:
        db.flush()
    except IntegrityError as e:
        db.rollback()
        raise traducir_integridad(e) from e
    auditoria.registrar(db, accion="ACTUALIZAR_LOTE", tabla="lote", registro_id=lote.id, usuario_id=actor.id,
                        anterior=anterior, nuevo=_campos_lote(lote), ip=actor.ip)
    db.commit()
    return lote_dict(lote, hoy(db))


# ============================================================ mermas (RF-13)
def registrar_merma(db: Session, actor: Actor, datos: MermaEntrada) -> dict:
    lote = db.get(Lote, datos.lote_id, with_for_update={"of": Lote}, populate_existing=True)  # bloqueo pesimista
    if lote is None:
        raise no_encontrado("Lote")
    if datos.cantidad > lote.stock_actual:  # RN-13.3
        raise conflicto(f"La cantidad supera el stock del lote ({lote.stock_actual} unidades).")
    costo = (lote.costo_unitario * datos.cantidad).quantize(lote.costo_unitario)
    stock_anterior = lote.stock_actual
    lote.stock_actual -= datos.cantidad
    merma = Merma(lote_id=lote.id, producto_id=lote.producto_id, usuario_id=actor.id, cantidad=datos.cantidad,
                  motivo=datos.motivo, justificacion=datos.justificacion, costo_total_perdida=costo)
    db.add(merma)
    db.flush()
    auditoria.registrar(db, accion="AJUSTE_MERMA", tabla="merma", registro_id=merma.id, usuario_id=actor.id,
                        anterior={"lote_id": lote.id, "stock_actual": stock_anterior},
                        nuevo={"lote_id": lote.id, "stock_actual": lote.stock_actual, "cantidad": datos.cantidad,
                               "motivo": datos.motivo, "costo_total_perdida": costo}, ip=actor.ip)
    db.commit()
    db.refresh(merma)
    return merma_dict(merma)


def merma_dict(m: Merma) -> dict:
    return {"id": m.id, "lote_id": m.lote_id, "codigo_lote": m.lote.codigo_lote, "producto": m.lote.producto.nombre,
            "cantidad": m.cantidad, "motivo": m.motivo, "justificacion": m.justificacion,
            "costo_total_perdida": m.costo_total_perdida, "fecha_hora_merma": m.fecha_hora_merma,
            "usuario": m.usuario.nombre_completo}


def listar_mermas(db: Session, limite: int = 300) -> list[dict]:
    return [merma_dict(m) for m in db.scalars(select(Merma).order_by(Merma.id.desc()).limit(limite)).all()]
