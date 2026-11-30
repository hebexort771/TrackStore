"""Servicio de ventas POS: FEFO (RF-07), selección manual con partición (RF-08),
descuento atómico concurrente (RF-09), ticket correlativo (RF-10), pagos (RF-11)
y anulación (RF-12)."""
from collections import defaultdict
from datetime import timedelta
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .. import auditoria
from ..config import (DIAS_PLAZO_ANULACION, DIRECCION_NEGOCIO, NOMBRE_NEGOCIO, RUC_NEGOCIO, SERIE_TICKET,
                      TASA_IGV)
from ..errores import ErrorNegocio, conflicto, invalido, no_encontrado
from ..esquemas import VentaCrear
from ..modelos import Cliente, DetalleVenta, Lote, Pago, Producto, SerieComprobante, TurnoCaja, Venta
from ..seguridad import Actor
from .catalogo import condicion_lote_vendible

CENTIMO = Decimal("0.01")


def _dinero(valor: Decimal) -> Decimal:
    return valor.quantize(CENTIMO, rounding=ROUND_HALF_UP)


def soles(valor: Decimal) -> str:
    return f"S/ {_dinero(valor):,.2f}"


# ============================================================ asignación de lotes
def asignar_lotes(items, productos: dict[int, Producto], lotes: list[Lote]) -> list[tuple[Producto, Lote, int]]:
    """Asigna unidades a lotes vendibles ya bloqueados.

    - Sin lote manual: FEFO puro (RF-07, RN-07.2 fragmenta en el siguiente lote).
    - Con lote manual: toma lo que haya en ese lote y completa el saldo por FEFO (RN-08.2).
    """
    disponible = {l.id: l.stock_actual for l in lotes}
    por_id = {l.id: l for l in lotes}
    fefo: dict[int, list[Lote]] = defaultdict(list)
    for l in sorted(lotes, key=lambda x: (x.fecha_vencimiento, x.id)):
        fefo[l.producto_id].append(l)

    asignaciones: list[tuple[Producto, Lote, int]] = []
    for item in items:
        producto = productos[item.producto_id]
        restante = item.cantidad
        if item.lote_id is not None:
            lote = por_id.get(item.lote_id)
            if lote is None or lote.producto_id != item.producto_id:
                raise conflicto(f"El lote seleccionado para «{producto.nombre}» no es vendible "
                                "(vencido, sin stock, bloqueado o de otro producto) (RN-08.1).")
            tomar = min(restante, disponible[lote.id])
            if tomar:
                asignaciones.append((producto, lote, tomar))
                disponible[lote.id] -= tomar
                restante -= tomar
        for lote in fefo[item.producto_id]:
            if restante == 0:
                break
            tomar = min(restante, disponible[lote.id])
            if tomar:
                asignaciones.append((producto, lote, tomar))
                disponible[lote.id] -= tomar
                restante -= tomar
        if restante:
            raise conflicto(f"Stock insuficiente para «{producto.nombre}»: faltan {restante} unidad(es) (RN-09.1).")

    # Consolidar líneas del mismo lote
    consolidadas: dict[int, list] = {}
    for producto, lote, cantidad in asignaciones:
        if lote.id in consolidadas:
            consolidadas[lote.id][2] += cantidad
        else:
            consolidadas[lote.id] = [producto, lote, cantidad]
    return [tuple(v) for v in consolidadas.values()]


def calcular_pagos(total: Decimal, pagos) -> list[Pago]:
    """RN-11.1 a RN-11.3: medios no efectivo primero; el efectivo cubre el saldo y genera vuelto."""
    no_efectivo = [p for p in pagos if p.metodo_pago != "efectivo"]
    efectivo = [p for p in pagos if p.metodo_pago == "efectivo"]
    suma_no_efectivo = sum((p.monto for p in no_efectivo), Decimal("0"))
    if suma_no_efectivo > total:
        raise invalido("Los pagos con tarjeta o transferencia no pueden superar el total de la venta.")
    saldo = total - suma_no_efectivo
    recibido = sum((p.monto for p in efectivo), Decimal("0"))
    if recibido < saldo:
        raise invalido(f"Pago insuficiente: faltan {soles(saldo - recibido)} (RN-11.1).")
    if saldo == 0 and recibido > 0:
        raise invalido("El total ya está cubierto con otros medios; no registre efectivo.")

    resultado = [Pago(metodo_pago=p.metodo_pago, monto_pagado=p.monto, monto_recibido=p.monto,
                      monto_vuelto=Decimal("0.00"), referencia_transaccion=p.referencia) for p in no_efectivo]
    if saldo > 0:
        resultado.append(Pago(metodo_pago="efectivo", monto_pagado=saldo, monto_recibido=recibido,
                              monto_vuelto=recibido - saldo))
    return resultado


def siguiente_ticket(db: Session) -> str:
    """RN-10.1: folio correlativo sin saltos (contador bloqueado dentro de la transacción)."""
    serie = db.scalar(select(SerieComprobante)
                      .where(SerieComprobante.codigo_serie == SERIE_TICKET, SerieComprobante.estado_activo.is_(True))
                      .with_for_update()
                      .execution_options(populate_existing=True))
    if serie is None:
        raise ErrorNegocio(500, f"No existe la serie de comprobantes «{SERIE_TICKET}» activa.")
    serie.ultimo_numero += 1
    return f"{serie.codigo_serie}-{serie.ultimo_numero:0{serie.longitud_numero}d}"


# ============================================================ registrar venta
def registrar_venta(db: Session, actor: Actor, datos: VentaCrear) -> dict:
    # RN-06.1: turno abierto propio. FOR SHARE impide que se cierre durante la venta.
    turno = db.scalar(select(TurnoCaja)
                      .where(TurnoCaja.usuario_id == actor.id, TurnoCaja.estado == "abierto")
                      .with_for_update(read=True, of=TurnoCaja)
                      .execution_options(populate_existing=True))
    if turno is None:
        raise conflicto("Debe abrir un turno de caja antes de vender (RN-06.1).")

    cliente_id = None
    if datos.cliente_id is not None:
        cliente = db.get(Cliente, datos.cliente_id)
        if cliente is None or not cliente.estado_activo:
            raise conflicto("El cliente no existe o está deshabilitado.")
        cliente_id = cliente.id

    ids = {i.producto_id for i in datos.items}
    productos = {p.id: p for p in db.scalars(select(Producto).where(Producto.id.in_(ids))).all()}
    for pid in ids:
        if pid not in productos or not productos[pid].estado_activo:
            raise conflicto(f"El producto {pid} no existe o está descontinuado.")

    # RF-09 / RN-09.2: bloqueo pesimista de lotes vendibles, en orden ascendente de id.
    lotes = db.scalars(select(Lote)
                       .where(Lote.producto_id.in_(ids), *condicion_lote_vendible())
                       .order_by(Lote.id)
                       .with_for_update(of=Lote)
                       .execution_options(populate_existing=True)).all()

    asignaciones = asignar_lotes(datos.items, productos, lotes)

    total = sum((p.precio_unitario * c for p, _, c in asignaciones), Decimal("0"))
    total = _dinero(total)
    tasa = TASA_IGV
    subtotal = _dinero(total / (1 + tasa))          # RN-10.3
    impuesto = total - subtotal
    pagos = calcular_pagos(total, datos.pagos)

    numero = siguiente_ticket(db)
    venta = Venta(turno_caja_id=turno.id, usuario_id=actor.id, cliente_id=cliente_id, numero_ticket=numero,
                  tasa_impuesto=tasa, monto_total=total, monto_subtotal=subtotal, monto_impuesto=impuesto)
    db.add(venta)
    db.flush()

    lineas = []
    for producto, lote, cantidad in asignaciones:
        lote.stock_actual -= cantidad
        db.add(DetalleVenta(venta_id=venta.id, lote_id=lote.id, producto_id=producto.id, cantidad=cantidad,
                            precio_unitario=producto.precio_unitario,
                            subtotal=producto.precio_unitario * cantidad))
        lineas.append({"producto_id": producto.id, "lote_id": lote.id, "cantidad": cantidad,
                       "stock_restante_lote": lote.stock_actual})
    for pago in pagos:
        pago.venta_id = venta.id
        db.add(pago)

    auditoria.registrar(db, accion="VENTA_POS", tabla="venta", registro_id=venta.id, usuario_id=actor.id,
                        nuevo={"numero_ticket": numero, "monto_total": total, "cliente_id": cliente_id,
                               "lineas": lineas,
                               "pagos": [{"metodo": p.metodo_pago, "monto": p.monto_pagado} for p in pagos]},
                        ip=actor.ip)
    db.commit()
    return obtener_ticket(db, venta.id)


# ============================================================ consulta / ticket
def obtener_ticket(db: Session, venta_id: int, actor: Actor | None = None) -> dict:
    db.expire_all()
    venta = db.get(Venta, venta_id)
    if venta is None:
        raise no_encontrado("Venta")
    if actor is not None and not actor.es_admin and venta.usuario_id != actor.id:
        raise ErrorNegocio(403, "Solo puede consultar las ventas que usted emitió.")
    turno = venta.turno
    lineas = []
    for d in venta.detalles:
        lineas.append({"producto_id": d.producto_id, "producto": d.lote.producto.nombre, "lote_id": d.lote_id,
                       "codigo_lote": d.lote.codigo_lote, "fecha_vencimiento": d.lote.fecha_vencimiento,
                       "cantidad": d.cantidad, "precio_unitario": d.precio_unitario, "subtotal": d.subtotal})
    return {
        "id": venta.id, "numero_ticket": venta.numero_ticket, "fecha_hora_venta": venta.fecha_hora_venta,
        "estado": venta.estado, "cajero": turno.usuario.nombre_completo, "caja": turno.caja.codigo_caja,
        "turno_caja_id": venta.turno_caja_id, "turno_estado": turno.estado,
        "cliente": None if venta.cliente is None else {
            "id": venta.cliente.id, "tipo_documento": venta.cliente.tipo_documento,
            "numero_documento": venta.cliente.numero_documento,
            "nombres_razon_social": venta.cliente.nombres_razon_social},
        "lineas": lineas,
        "monto_subtotal": venta.monto_subtotal, "tasa_impuesto": venta.tasa_impuesto,
        "monto_impuesto": venta.monto_impuesto, "monto_total": venta.monto_total,
        "pagos": [{"metodo_pago": p.metodo_pago, "monto_pagado": p.monto_pagado, "monto_recibido": p.monto_recibido,
                   "monto_vuelto": p.monto_vuelto, "referencia_transaccion": p.referencia_transaccion}
                  for p in venta.pagos],
        "motivo_anulacion": venta.motivo_anulacion, "fecha_hora_anulacion": venta.fecha_hora_anulacion,
        "anulable_hasta": venta.fecha_hora_venta + timedelta(days=DIAS_PLAZO_ANULACION),
        "negocio": {"nombre": NOMBRE_NEGOCIO, "ruc": RUC_NEGOCIO, "direccion": DIRECCION_NEGOCIO},
    }


def listar_ventas(db: Session, actor: Actor, *, desde=None, hasta=None, estado: str | None = None,
                  numero: str | None = None, limite: int = 200) -> list[dict]:
    consulta = select(Venta).order_by(Venta.id.desc())
    if not actor.es_admin:  # cajero: solo ventas de su turno abierto
        turno = db.scalar(select(TurnoCaja.id).where(TurnoCaja.usuario_id == actor.id, TurnoCaja.estado == "abierto"))
        if turno is None:
            return []
        consulta = consulta.where(Venta.turno_caja_id == turno)
    if desde:
        consulta = consulta.where(func.date(Venta.fecha_hora_venta) >= desde)
    if hasta:
        consulta = consulta.where(func.date(Venta.fecha_hora_venta) <= hasta)
    if estado in ("emitida", "anulada"):
        consulta = consulta.where(Venta.estado == estado)
    if numero:
        consulta = consulta.where(Venta.numero_ticket.ilike(f"%{numero.strip()}%"))
    ahora = db.scalar(select(func.now()))
    resultado = []
    for v in db.scalars(consulta.limit(min(limite, 1000))).unique().all():
        resultado.append({
            "id": v.id, "numero_ticket": v.numero_ticket, "fecha_hora_venta": v.fecha_hora_venta,
            "cajero": v.turno.usuario.nombre_completo, "caja": v.turno.caja.codigo_caja,
            "cliente": v.cliente.nombres_razon_social if v.cliente else "Público general",
            "monto_total": v.monto_total, "estado": v.estado,
            "anulable": v.estado == "emitida" and ahora <= v.fecha_hora_venta + timedelta(days=DIAS_PLAZO_ANULACION),
        })
    return resultado


# ============================================================ anulación (RF-12)
def anular_venta(db: Session, actor: Actor, venta_id: int, motivo: str) -> dict:
    venta = db.scalar(select(Venta).where(Venta.id == venta_id).with_for_update(of=Venta)
                      .execution_options(populate_existing=True))
    if venta is None:
        raise no_encontrado("Venta")
    if venta.estado == "anulada":
        raise conflicto("La venta ya está anulada.")
    dentro_de_plazo = db.scalar(select(func.now() <= venta.fecha_hora_venta + timedelta(days=DIAS_PLAZO_ANULACION)))
    if not dentro_de_plazo:  # RN-12.4
        db.rollback()
        auditoria.registrar_aparte(accion="ANULACION_VENTA", tabla="venta", registro_id=venta_id, usuario_id=actor.id,
                                   resultado="denegado", nuevo={"motivo": "fuera_de_plazo_10_dias"}, ip=actor.ip)
        raise conflicto(f"No se puede anular: han pasado más de {DIAS_PLAZO_ANULACION} días desde la venta (RN-12.4).")

    detalles = db.scalars(select(DetalleVenta).where(DetalleVenta.venta_id == venta.id)).all()
    ids_lote = sorted({d.lote_id for d in detalles})
    lotes = {l.id: l for l in db.scalars(select(Lote).where(Lote.id.in_(ids_lote))
                                         .order_by(Lote.id).with_for_update(of=Lote)
                       .execution_options(populate_existing=True)).all()}
    reintegros = []
    for d in detalles:  # RN-12.6: el stock vuelve exactamente a su lote de origen
        lote = lotes[d.lote_id]
        lote.stock_actual += d.cantidad
        reintegros.append({"lote_id": lote.id, "cantidad": d.cantidad, "stock_actual": lote.stock_actual})

    turno = db.get(TurnoCaja, venta.turno_caja_id)
    posterior_al_cierre = turno.estado == "cerrado"   # RN-12.5: el arqueo cerrado no se modifica
    venta.estado = "anulada"
    venta.motivo_anulacion = motivo
    venta.usuario_anulacion_id = actor.id
    venta.fecha_hora_anulacion = func.now()
    auditoria.registrar(db, accion="ANULACION_VENTA", tabla="venta", registro_id=venta.id, usuario_id=actor.id,
                        anterior={"estado": "emitida"},
                        nuevo={"estado": "anulada", "numero_ticket": venta.numero_ticket, "motivo": motivo,
                               "posterior_al_cierre_de_turno": posterior_al_cierre, "reintegros": reintegros},
                        ip=actor.ip)
    db.commit()
    return obtener_ticket(db, venta.id)
