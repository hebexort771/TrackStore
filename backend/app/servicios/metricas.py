"""Dashboard de métricas (RF-15) y consulta de la bitácora (RF-14)."""
from datetime import date, timedelta
from decimal import Decimal

from sqlalchemy import and_, case, func, select
from sqlalchemy.orm import Session

from ..modelos import Auditoria, DetalleVenta, Lote, Merma, Producto, TurnoCaja, Usuario, Venta
from .catalogo import condicion_lote_vendible, subconsulta_stock
from .inventario import hoy, lote_dict

CERO = Decimal("0")


def dashboard(db: Session, dias: int = 30) -> dict:
    fecha_hoy: date = hoy(db)
    desde = fecha_hoy - timedelta(days=dias - 1)
    inicio_mes = fecha_hoy.replace(day=1)
    dia_venta = func.date(Venta.fecha_hora_venta)
    emitida = Venta.estado == "emitida"

    # Ventas por día (RN-15.2: excluye anuladas)
    filas = db.execute(select(dia_venta.label("dia"), func.sum(Venta.monto_total), func.count())
                       .where(emitida, dia_venta >= desde).group_by("dia").order_by("dia")).all()
    por_dia = {f[0]: (f[1], f[2]) for f in filas}
    ventas_por_dia = [{"fecha": desde + timedelta(days=i),
                       "total": por_dia.get(desde + timedelta(days=i), (CERO, 0))[0],
                       "tickets": por_dia.get(desde + timedelta(days=i), (CERO, 0))[1]} for i in range(dias)]

    def resumen(desde_fecha: date) -> dict:
        total, tickets = db.execute(select(func.coalesce(func.sum(Venta.monto_total), 0), func.count())
                                    .where(emitida, dia_venta >= desde_fecha)).one()
        costo = db.scalar(select(func.coalesce(func.sum(DetalleVenta.cantidad * Lote.costo_unitario), 0))
                          .join(Venta, Venta.id == DetalleVenta.venta_id)
                          .join(Lote, Lote.id == DetalleVenta.lote_id)
                          .where(emitida, dia_venta >= desde_fecha))
        total = Decimal(total)
        # Margen bruto estimado (RN-15.3), sobre importes con IGV: venta − costo de adquisición
        return {"total": total, "tickets": tickets,
                "ticket_promedio": (total / tickets).quantize(Decimal("0.01")) if tickets else CERO,
                "margen_bruto": (total - Decimal(costo)).quantize(Decimal("0.01"))}

    top = db.execute(select(Producto.nombre, func.sum(DetalleVenta.cantidad).label("unidades"),
                            func.sum(DetalleVenta.subtotal).label("importe"))
                     .join(Producto, Producto.id == DetalleVenta.producto_id)
                     .join(Venta, Venta.id == DetalleVenta.venta_id)
                     .where(emitida, dia_venta >= desde)
                     .group_by(Producto.nombre).order_by(func.sum(DetalleVenta.cantidad).desc()).limit(10)).all()

    st = subconsulta_stock()
    stock = func.coalesce(st.c.stock, 0)
    vendidos_recientes = (select(DetalleVenta.producto_id).join(Venta, Venta.id == DetalleVenta.venta_id)
                          .where(emitida, dia_venta >= desde))
    estancados = db.execute(select(Producto.nombre, stock).join(st, st.c.producto_id == Producto.id)
                            .where(Producto.estado_activo.is_(True), Producto.id.not_in(vendidos_recientes))
                            .order_by(stock.desc()).limit(10)).all()
    bajo_minimo = db.execute(select(Producto.nombre, stock, Producto.stock_minimo)
                             .outerjoin(st, st.c.producto_id == Producto.id)
                             .where(Producto.estado_activo.is_(True), stock <= Producto.stock_minimo)
                             .order_by(stock).limit(20)).all()

    dias_venc = Lote.fecha_vencimiento - func.current_date()
    color = case((dias_venc <= 0, "rojo"), (dias_venc <= 30, "amarillo"), else_="verde")
    conteo_semaforo = dict(db.execute(select(color, func.count())
                                      .where(Lote.stock_actual > 0, Lote.estado_activo.is_(True))
                                      .group_by(color)).all())
    proximos = db.scalars(select(Lote).where(Lote.stock_actual > 0, Lote.estado_activo.is_(True), dias_venc <= 30)
                          .order_by(Lote.fecha_vencimiento).limit(20)).all()

    mermas_mes = db.execute(select(func.count(), func.coalesce(func.sum(Merma.costo_total_perdida), 0))
                            .where(func.date(Merma.fecha_hora_merma) >= inicio_mes)).one()

    anulaciones_post = db.execute(
        select(Venta.numero_ticket, Venta.monto_total, Venta.fecha_hora_anulacion, Venta.motivo_anulacion)
        .join(TurnoCaja, TurnoCaja.id == Venta.turno_caja_id)
        .where(Venta.estado == "anulada", TurnoCaja.fecha_hora_cierre.is_not(None),
               Venta.fecha_hora_anulacion > TurnoCaja.fecha_hora_cierre,
               func.date(Venta.fecha_hora_anulacion) >= desde)
        .order_by(Venta.fecha_hora_anulacion.desc()).limit(20)).all()

    descuadres = db.execute(select(TurnoCaja.id, Usuario.nombre_completo, TurnoCaja.fecha_hora_cierre,
                                   TurnoCaja.diferencia)
                            .join(Usuario, Usuario.id == TurnoCaja.usuario_id)
                            .where(TurnoCaja.estado == "cerrado", TurnoCaja.diferencia != 0,
                                   func.date(TurnoCaja.fecha_hora_cierre) >= desde)
                            .order_by(TurnoCaja.fecha_hora_cierre.desc()).limit(20)).all()

    return {
        "fecha": fecha_hoy, "dias": dias,
        "hoy": resumen(fecha_hoy), "mes": resumen(inicio_mes),
        "ventas_por_dia": ventas_por_dia,
        "top_productos": [{"producto": n, "unidades": int(u), "importe": i} for n, u, i in top],
        "estancados": [{"producto": n, "stock": int(s)} for n, s in estancados],
        "bajo_minimo": [{"producto": n, "stock": int(s), "stock_minimo": m} for n, s, m in bajo_minimo],
        "semaforo": {k: conteo_semaforo.get(k, 0) for k in ("verde", "amarillo", "rojo")},
        "lotes_por_vencer": [lote_dict(l, fecha_hoy) for l in proximos],
        "mermas_mes": {"cantidad": mermas_mes[0], "costo": mermas_mes[1]},
        "anulaciones_post_cierre": [{"numero_ticket": n, "monto_total": m, "fecha_hora_anulacion": f, "motivo": mo}
                                    for n, m, f, mo in anulaciones_post],
        "descuadres": [{"turno_id": i, "cajero": c, "fecha_hora_cierre": f, "diferencia": d}
                       for i, c, f, d in descuadres],
    }


def listar_auditoria(db: Session, *, accion: str | None = None, usuario_id: int | None = None,
                     resultado: str | None = None, desde: date | None = None, hasta: date | None = None,
                     limite: int = 100, desplazamiento: int = 0) -> dict:
    condiciones = []
    if accion:
        condiciones.append(Auditoria.accion == accion.upper())
    if usuario_id:
        condiciones.append(Auditoria.usuario_id == usuario_id)
    if resultado:
        condiciones.append(Auditoria.estado_resultado == resultado)
    if desde:
        condiciones.append(func.date(Auditoria.fecha_hora_evento) >= desde)
    if hasta:
        condiciones.append(func.date(Auditoria.fecha_hora_evento) <= hasta)
    filtro = and_(True, *condiciones)
    total = db.scalar(select(func.count()).select_from(Auditoria).where(filtro))
    filas = db.execute(select(Auditoria, Usuario.username).outerjoin(Usuario, Usuario.id == Auditoria.usuario_id)
                       .where(filtro).order_by(Auditoria.id.desc())
                       .limit(min(limite, 500)).offset(max(desplazamiento, 0))).all()
    acciones = db.scalars(select(Auditoria.accion).distinct().order_by(Auditoria.accion)).all()
    return {
        "total": total, "acciones": acciones,
        "registros": [{"id": a.id, "fecha_hora_evento": a.fecha_hora_evento, "usuario": u, "accion": a.accion,
                       "tabla_afectada": a.tabla_afectada, "registro_afectado_id": a.registro_afectado_id,
                       "estado_resultado": a.estado_resultado, "valor_anterior": a.valor_anterior,
                       "valor_nuevo": a.valor_nuevo, "direccion_ip": a.direccion_ip} for a, u in filas],
    }
