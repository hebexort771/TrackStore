"""Servicios de catálogo: productos (RF-03, RF-04), categorías (RF-17) y cajas (RF-18)."""
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .. import auditoria
from ..errores import conflicto, no_encontrado, traducir_integridad
from ..esquemas import CajaEntrada, CategoriaEntrada, ProductoEntrada
from ..modelos import Caja, Categoria, Lote, Producto, TurnoCaja
from ..seguridad import Actor


# ============================================================ stock consolidado (RN-00.5)
def condicion_lote_vendible():
    """RN-00.4: activo, con stock y con vencimiento estrictamente posterior a hoy."""
    return (Lote.estado_activo.is_(True), Lote.stock_actual > 0, Lote.fecha_vencimiento > func.current_date())


def subconsulta_stock():
    return (select(Lote.producto_id, func.sum(Lote.stock_actual).label("stock"))
            .where(*condicion_lote_vendible())
            .group_by(Lote.producto_id)
            .subquery())


def _estado_stock(stock: int, minimo: int) -> str:
    if stock <= 0:
        return "agotado"
    return "critico" if stock <= minimo else "normal"


def producto_dict(p: Producto, stock: int | None) -> dict:
    stock = int(stock or 0)
    return {
        "id": p.id, "categoria_id": p.categoria_id, "categoria": p.categoria.nombre,
        "codigo_barras": p.codigo_barras, "sku": p.sku, "nombre": p.nombre, "descripcion": p.descripcion,
        "precio_unitario": p.precio_unitario, "stock_minimo": p.stock_minimo, "estado_activo": p.estado_activo,
        "stock": stock, "estado_stock": _estado_stock(stock, p.stock_minimo),
    }


# ============================================================ productos
def listar_productos(db: Session, *, q: str | None = None, categoria_id: int | None = None,
                     estado_stock: str | None = None, incluir_inactivos: bool = False, limite: int = 200) -> list[dict]:
    st = subconsulta_stock()
    stock = func.coalesce(st.c.stock, 0)
    consulta = (select(Producto, stock.label("stock"))
                .outerjoin(st, st.c.producto_id == Producto.id)
                .order_by(Producto.nombre))
    if not incluir_inactivos:
        consulta = consulta.where(Producto.estado_activo.is_(True))
    if q:
        patron = f"%{q.strip()}%"
        consulta = consulta.where(or_(Producto.nombre.ilike(patron), Producto.sku.ilike(patron),
                                      Producto.codigo_barras == q.strip()))
    if categoria_id:
        consulta = consulta.where(Producto.categoria_id == categoria_id)
    if estado_stock == "agotado":
        consulta = consulta.where(stock == 0)
    elif estado_stock == "critico":
        consulta = consulta.where(stock > 0, stock <= Producto.stock_minimo)
    elif estado_stock == "normal":
        consulta = consulta.where(stock > Producto.stock_minimo)
    return [producto_dict(p, s) for p, s in db.execute(consulta.limit(min(limite, 500))).all()]


def producto_por_codigo(db: Session, codigo: str) -> dict:
    """RF-04 / RNF-01: búsqueda exacta por escáner (índice único en codigo_barras)."""
    st = subconsulta_stock()
    fila = db.execute(
        select(Producto, func.coalesce(st.c.stock, 0))
        .outerjoin(st, st.c.producto_id == Producto.id)
        .where(Producto.codigo_barras == codigo.strip(), Producto.estado_activo.is_(True))
    ).first()
    if fila is None:
        raise no_encontrado("Producto")
    return producto_dict(fila[0], fila[1])


def obtener_producto(db: Session, producto_id: int) -> dict:
    st = subconsulta_stock()
    fila = db.execute(select(Producto, func.coalesce(st.c.stock, 0))
                      .outerjoin(st, st.c.producto_id == Producto.id)
                      .where(Producto.id == producto_id)).first()
    if fila is None:
        raise no_encontrado("Producto")
    return producto_dict(fila[0], fila[1])


def _categoria_activa(db: Session, categoria_id: int) -> Categoria:
    categoria = db.get(Categoria, categoria_id)
    if categoria is None or not categoria.estado_activo:
        raise conflicto("La categoría no existe o está deshabilitada.")
    return categoria


def _campos_producto(p: Producto) -> dict:
    return {"categoria_id": p.categoria_id, "codigo_barras": p.codigo_barras, "sku": p.sku, "nombre": p.nombre,
            "descripcion": p.descripcion, "precio_unitario": p.precio_unitario, "stock_minimo": p.stock_minimo,
            "estado_activo": p.estado_activo}


def crear_producto(db: Session, actor: Actor, datos: ProductoEntrada) -> dict:
    _categoria_activa(db, datos.categoria_id)
    producto = Producto(**datos.model_dump())
    db.add(producto)
    try:
        db.flush()
    except IntegrityError as e:
        db.rollback()
        raise traducir_integridad(e) from e
    auditoria.registrar(db, accion="CREAR_PRODUCTO", tabla="producto", registro_id=producto.id,
                        usuario_id=actor.id, nuevo=_campos_producto(producto), ip=actor.ip)
    db.commit()
    return obtener_producto(db, producto.id)


def editar_producto(db: Session, actor: Actor, producto_id: int, datos: ProductoEntrada) -> dict:
    producto = db.get(Producto, producto_id, with_for_update={"of": Producto}, populate_existing=True)
    if producto is None:
        raise no_encontrado("Producto")
    if datos.categoria_id != producto.categoria_id:
        _categoria_activa(db, datos.categoria_id)
    anterior = _campos_producto(producto)
    for campo, valor in datos.model_dump().items():
        setattr(producto, campo, valor)
    try:
        db.flush()
    except IntegrityError as e:
        db.rollback()
        raise traducir_integridad(e) from e
    auditoria.registrar(db, accion="ACTUALIZAR_PRODUCTO", tabla="producto", registro_id=producto.id,
                        usuario_id=actor.id, anterior=anterior, nuevo=_campos_producto(producto), ip=actor.ip)
    db.commit()
    return obtener_producto(db, producto.id)


def cambiar_estado_producto(db: Session, actor: Actor, producto_id: int, activo: bool) -> dict:
    producto = db.get(Producto, producto_id, with_for_update={"of": Producto}, populate_existing=True)
    if producto is None:
        raise no_encontrado("Producto")
    if activo and not producto.categoria.estado_activo:
        raise conflicto("Reactive primero la categoría del producto.")
    anterior = producto.estado_activo
    producto.estado_activo = activo
    auditoria.registrar(db, accion="ESTADO_PRODUCTO", tabla="producto", registro_id=producto.id,
                        usuario_id=actor.id, anterior={"estado_activo": anterior},
                        nuevo={"estado_activo": activo}, ip=actor.ip)
    db.commit()
    return obtener_producto(db, producto.id)


# ============================================================ categorías (RF-17)
def categoria_dict(c: Categoria, productos_activos: int = 0) -> dict:
    return {"id": c.id, "nombre": c.nombre, "descripcion": c.descripcion,
            "estado_activo": c.estado_activo, "productos_activos": int(productos_activos or 0)}


def listar_categorias(db: Session, incluir_inactivas: bool = False) -> list[dict]:
    conteo = (select(Producto.categoria_id, func.count().label("n"))
              .where(Producto.estado_activo.is_(True)).group_by(Producto.categoria_id).subquery())
    consulta = (select(Categoria, conteo.c.n).outerjoin(conteo, conteo.c.categoria_id == Categoria.id)
                .order_by(Categoria.nombre))
    if not incluir_inactivas:
        consulta = consulta.where(Categoria.estado_activo.is_(True))
    return [categoria_dict(c, n) for c, n in db.execute(consulta).all()]


def guardar_categoria(db: Session, actor: Actor, datos: CategoriaEntrada, categoria_id: int | None = None) -> dict:
    if categoria_id is None:
        categoria = Categoria(**datos.model_dump())
        db.add(categoria)
        accion, anterior = "CREAR_CATEGORIA", None
    else:
        categoria = db.get(Categoria, categoria_id, with_for_update={"of": Categoria}, populate_existing=True)
        if categoria is None:
            raise no_encontrado("Categoría")
        anterior = {"nombre": categoria.nombre, "descripcion": categoria.descripcion}
        categoria.nombre, categoria.descripcion = datos.nombre, datos.descripcion
        accion = "ACTUALIZAR_CATEGORIA"
    try:
        db.flush()
    except IntegrityError as e:
        db.rollback()
        raise traducir_integridad(e) from e
    auditoria.registrar(db, accion=accion, tabla="categoria", registro_id=categoria.id, usuario_id=actor.id,
                        anterior=anterior, nuevo=datos.model_dump(), ip=actor.ip)
    db.commit()
    return categoria_dict(categoria)


def cambiar_estado_categoria(db: Session, actor: Actor, categoria_id: int, activo: bool) -> dict:
    categoria = db.get(Categoria, categoria_id, with_for_update={"of": Categoria}, populate_existing=True)
    if categoria is None:
        raise no_encontrado("Categoría")
    if not activo:  # RN-17.2
        n = db.scalar(select(func.count()).select_from(Producto)
                      .where(Producto.categoria_id == categoria_id, Producto.estado_activo.is_(True)))
        if n:
            raise conflicto(f"No se puede deshabilitar: {n} producto(s) activo(s) dependen de esta categoría (RN-17.2).")
    categoria.estado_activo = activo
    auditoria.registrar(db, accion="ESTADO_CATEGORIA", tabla="categoria", registro_id=categoria.id,
                        usuario_id=actor.id, nuevo={"estado_activo": activo}, ip=actor.ip)
    db.commit()
    return categoria_dict(categoria)


# ============================================================ cajas (RF-18)
def caja_dict(c: Caja, turno: TurnoCaja | None = None) -> dict:
    return {"id": c.id, "codigo_caja": c.codigo_caja, "descripcion": c.descripcion, "estado_activo": c.estado_activo,
            "turno_abierto_por": turno.usuario.nombre_completo if turno else None}


def listar_cajas(db: Session, incluir_inactivas: bool = False) -> list[dict]:
    consulta = select(Caja).order_by(Caja.codigo_caja)
    if not incluir_inactivas:
        consulta = consulta.where(Caja.estado_activo.is_(True))
    abiertos = {t.caja_id: t for t in db.scalars(select(TurnoCaja).where(TurnoCaja.estado == "abierto")).all()}
    return [caja_dict(c, abiertos.get(c.id)) for c in db.scalars(consulta).all()]


def guardar_caja(db: Session, actor: Actor, datos: CajaEntrada, caja_id: int | None = None) -> dict:
    if caja_id is None:
        caja = Caja(**datos.model_dump())
        db.add(caja)
        accion, anterior = "CREAR_CAJA", None
    else:
        caja = db.get(Caja, caja_id, with_for_update={"of": Caja}, populate_existing=True)
        if caja is None:
            raise no_encontrado("Caja")
        anterior = {"codigo_caja": caja.codigo_caja, "descripcion": caja.descripcion}
        caja.codigo_caja, caja.descripcion = datos.codigo_caja, datos.descripcion
        accion = "ACTUALIZAR_CAJA"
    try:
        db.flush()
    except IntegrityError as e:
        db.rollback()
        raise traducir_integridad(e) from e
    auditoria.registrar(db, accion=accion, tabla="caja", registro_id=caja.id, usuario_id=actor.id,
                        anterior=anterior, nuevo=datos.model_dump(), ip=actor.ip)
    db.commit()
    return caja_dict(caja)


def cambiar_estado_caja(db: Session, actor: Actor, caja_id: int, activo: bool) -> dict:
    caja = db.get(Caja, caja_id, with_for_update={"of": Caja}, populate_existing=True)
    if caja is None:
        raise no_encontrado("Caja")
    if not activo:  # RN-18.2
        abierto = db.scalar(select(TurnoCaja.id).where(TurnoCaja.caja_id == caja_id, TurnoCaja.estado == "abierto"))
        if abierto:
            raise conflicto("No se puede deshabilitar una caja con un turno abierto (RN-18.2).")
    caja.estado_activo = activo
    auditoria.registrar(db, accion="ESTADO_CAJA", tabla="caja", registro_id=caja.id, usuario_id=actor.id,
                        nuevo={"estado_activo": activo}, ip=actor.ip)
    db.commit()
    return caja_dict(caja)
