"""Modelos ORM (capa de persistencia). Reflejan database/schema.sql."""
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import (BigInteger, Boolean, Date, DateTime, ForeignKey, ForeignKeyConstraint,
                        Integer, Numeric, SmallInteger, String, func)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship

Dinero = Numeric(12, 2)
FechaHora = DateTime(timezone=True)


class Base(DeclarativeBase):
    pass


class Rol(Base):
    __tablename__ = "rol"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    nombre: Mapped[str] = mapped_column(String(30))
    descripcion: Mapped[str | None] = mapped_column(String(150))
    estado_activo: Mapped[bool] = mapped_column(Boolean, server_default="true")


class Usuario(Base):
    __tablename__ = "usuario"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    rol_id: Mapped[int] = mapped_column(ForeignKey("rol.id"))
    username: Mapped[str] = mapped_column(String(30))
    email: Mapped[str] = mapped_column(String(100))
    password_hash: Mapped[str] = mapped_column(String(255))
    nombre_completo: Mapped[str] = mapped_column(String(100))
    estado_activo: Mapped[bool] = mapped_column(Boolean, server_default="true")
    intentos_fallidos: Mapped[int] = mapped_column(Integer, server_default="0")
    bloqueado_hasta: Mapped[datetime | None] = mapped_column(FechaHora)
    fecha_hora_creacion: Mapped[datetime] = mapped_column(FechaHora, server_default=func.now())

    rol: Mapped[Rol] = relationship(lazy="joined", innerjoin=True)


class Categoria(Base):
    __tablename__ = "categoria"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    nombre: Mapped[str] = mapped_column(String(50))
    descripcion: Mapped[str | None] = mapped_column(String(200))
    estado_activo: Mapped[bool] = mapped_column(Boolean, server_default="true")


class Producto(Base):
    __tablename__ = "producto"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    categoria_id: Mapped[int] = mapped_column(ForeignKey("categoria.id"))
    codigo_barras: Mapped[str] = mapped_column(String(50))
    sku: Mapped[str] = mapped_column(String(40))
    nombre: Mapped[str] = mapped_column(String(100))
    descripcion: Mapped[str | None] = mapped_column(String(255))
    precio_unitario: Mapped[Decimal] = mapped_column(Dinero)
    stock_minimo: Mapped[int] = mapped_column(Integer)
    estado_activo: Mapped[bool] = mapped_column(Boolean, server_default="true")

    categoria: Mapped[Categoria] = relationship(lazy="joined", innerjoin=True)


class Lote(Base):
    __tablename__ = "lote"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    producto_id: Mapped[int] = mapped_column(ForeignKey("producto.id"))
    usuario_id: Mapped[int] = mapped_column(ForeignKey("usuario.id"))
    codigo_lote: Mapped[str] = mapped_column(String(40))
    fecha_fabricacion: Mapped[date | None] = mapped_column(Date)
    fecha_vencimiento: Mapped[date] = mapped_column(Date)
    cantidad_ingresada: Mapped[int] = mapped_column(Integer)
    stock_actual: Mapped[int] = mapped_column(Integer)
    costo_unitario: Mapped[Decimal] = mapped_column(Dinero)
    fecha_hora_ingreso: Mapped[datetime] = mapped_column(FechaHora, server_default=func.now())
    estado_activo: Mapped[bool] = mapped_column(Boolean, server_default="true")

    producto: Mapped[Producto] = relationship(lazy="joined", innerjoin=True)


class Caja(Base):
    __tablename__ = "caja"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    codigo_caja: Mapped[str] = mapped_column(String(20))
    descripcion: Mapped[str | None] = mapped_column(String(100))
    estado_activo: Mapped[bool] = mapped_column(Boolean, server_default="true")


class TurnoCaja(Base):
    __tablename__ = "turno_caja"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    caja_id: Mapped[int] = mapped_column(ForeignKey("caja.id"))
    usuario_id: Mapped[int] = mapped_column(ForeignKey("usuario.id"))
    fecha_hora_apertura: Mapped[datetime] = mapped_column(FechaHora, server_default=func.now())
    monto_inicial: Mapped[Decimal] = mapped_column(Dinero)
    fecha_hora_cierre: Mapped[datetime | None] = mapped_column(FechaHora)
    monto_ventas_sistema: Mapped[Decimal | None] = mapped_column(Dinero)
    monto_declarado: Mapped[Decimal | None] = mapped_column(Dinero)
    diferencia: Mapped[Decimal | None] = mapped_column(Dinero)
    estado: Mapped[str] = mapped_column(String(10), server_default="abierto")

    caja: Mapped[Caja] = relationship(lazy="joined", innerjoin=True)
    usuario: Mapped[Usuario] = relationship(lazy="joined")


class Cliente(Base):
    __tablename__ = "cliente"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    tipo_documento: Mapped[str] = mapped_column(String(10))
    numero_documento: Mapped[str] = mapped_column(String(12))
    nombres_razon_social: Mapped[str] = mapped_column(String(150))
    telefono: Mapped[str | None] = mapped_column(String(15))
    email: Mapped[str | None] = mapped_column(String(100))
    direccion: Mapped[str | None] = mapped_column(String(200))
    estado_activo: Mapped[bool] = mapped_column(Boolean, server_default="true")
    fecha_hora_registro: Mapped[datetime] = mapped_column(FechaHora, server_default=func.now())


class SerieComprobante(Base):
    __tablename__ = "serie_comprobante"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    codigo_serie: Mapped[str] = mapped_column(String(4))
    ultimo_numero: Mapped[int] = mapped_column(Integer)
    longitud_numero: Mapped[int] = mapped_column(SmallInteger)
    estado_activo: Mapped[bool] = mapped_column(Boolean, server_default="true")


class Venta(Base):
    __tablename__ = "venta"
    __table_args__ = (
        ForeignKeyConstraint(["turno_caja_id", "usuario_id"], ["turno_caja.id", "turno_caja.usuario_id"]),
    )
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    turno_caja_id: Mapped[int] = mapped_column(Integer)
    usuario_id: Mapped[int] = mapped_column(Integer)
    cliente_id: Mapped[int | None] = mapped_column(ForeignKey("cliente.id"))
    numero_ticket: Mapped[str] = mapped_column(String(20))
    fecha_hora_venta: Mapped[datetime] = mapped_column(FechaHora, server_default=func.now())
    tasa_impuesto: Mapped[Decimal] = mapped_column(Numeric(5, 4))
    monto_total: Mapped[Decimal] = mapped_column(Dinero)
    monto_subtotal: Mapped[Decimal] = mapped_column(Dinero)
    monto_impuesto: Mapped[Decimal] = mapped_column(Dinero)
    estado: Mapped[str] = mapped_column(String(10), server_default="emitida")
    motivo_anulacion: Mapped[str | None] = mapped_column(String(255))
    usuario_anulacion_id: Mapped[int | None] = mapped_column(ForeignKey("usuario.id"))
    fecha_hora_anulacion: Mapped[datetime | None] = mapped_column(FechaHora)

    cliente: Mapped[Cliente | None] = relationship(lazy="joined")
    turno: Mapped[TurnoCaja] = relationship(lazy="joined", foreign_keys=[turno_caja_id],
                                            primaryjoin="Venta.turno_caja_id == TurnoCaja.id")
    detalles: Mapped[list["DetalleVenta"]] = relationship(lazy="selectin", order_by="DetalleVenta.id")
    pagos: Mapped[list["Pago"]] = relationship(lazy="selectin", order_by="Pago.id")


class DetalleVenta(Base):
    __tablename__ = "detalle_venta"
    __table_args__ = (ForeignKeyConstraint(["lote_id", "producto_id"], ["lote.id", "lote.producto_id"]),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    venta_id: Mapped[int] = mapped_column(ForeignKey("venta.id"))
    lote_id: Mapped[int] = mapped_column(Integer)
    producto_id: Mapped[int] = mapped_column(Integer)
    cantidad: Mapped[int] = mapped_column(Integer)
    precio_unitario: Mapped[Decimal] = mapped_column(Dinero)
    subtotal: Mapped[Decimal] = mapped_column(Dinero)

    lote: Mapped[Lote] = relationship(lazy="joined", foreign_keys=[lote_id],
                                      primaryjoin="DetalleVenta.lote_id == Lote.id")


class Pago(Base):
    __tablename__ = "pago"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    venta_id: Mapped[int] = mapped_column(ForeignKey("venta.id"))
    metodo_pago: Mapped[str] = mapped_column(String(20))
    monto_pagado: Mapped[Decimal] = mapped_column(Dinero)
    monto_recibido: Mapped[Decimal] = mapped_column(Dinero)
    monto_vuelto: Mapped[Decimal] = mapped_column(Dinero)
    referencia_transaccion: Mapped[str | None] = mapped_column(String(60))
    fecha_hora_pago: Mapped[datetime] = mapped_column(FechaHora, server_default=func.now())


class Merma(Base):
    __tablename__ = "merma"
    __table_args__ = (ForeignKeyConstraint(["lote_id", "producto_id"], ["lote.id", "lote.producto_id"]),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    lote_id: Mapped[int] = mapped_column(Integer)
    producto_id: Mapped[int] = mapped_column(Integer)
    usuario_id: Mapped[int] = mapped_column(ForeignKey("usuario.id"))
    cantidad: Mapped[int] = mapped_column(Integer)
    motivo: Mapped[str] = mapped_column(String(20))
    justificacion: Mapped[str] = mapped_column(String(255))
    costo_total_perdida: Mapped[Decimal] = mapped_column(Dinero)
    fecha_hora_merma: Mapped[datetime] = mapped_column(FechaHora, server_default=func.now())

    lote: Mapped[Lote] = relationship(lazy="joined", foreign_keys=[lote_id],
                                      primaryjoin="Merma.lote_id == Lote.id")
    usuario: Mapped[Usuario] = relationship(lazy="joined")


class Auditoria(Base):
    __tablename__ = "auditoria"
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    usuario_id: Mapped[int | None] = mapped_column(ForeignKey("usuario.id"))
    accion: Mapped[str] = mapped_column(String(40))
    tabla_afectada: Mapped[str] = mapped_column(String(40))
    registro_afectado_id: Mapped[int | None] = mapped_column(BigInteger)
    estado_resultado: Mapped[str] = mapped_column(String(10))
    valor_anterior: Mapped[dict | None] = mapped_column(JSONB)
    valor_nuevo: Mapped[dict | None] = mapped_column(JSONB)
    direccion_ip: Mapped[str | None] = mapped_column(String(45))
    fecha_hora_evento: Mapped[datetime] = mapped_column(FechaHora, server_default=func.clock_timestamp())


class Sesion(Base):
    __tablename__ = "sesion"
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    usuario_id: Mapped[int] = mapped_column(ForeignKey("usuario.id"))
    token_hash: Mapped[str] = mapped_column(String(64))
    direccion_ip: Mapped[str | None] = mapped_column(String(45))
    fecha_hora_inicio: Mapped[datetime] = mapped_column(FechaHora, server_default=func.now())
    ultimo_acceso: Mapped[datetime] = mapped_column(FechaHora, server_default=func.now())
    fecha_hora_cierre: Mapped[datetime | None] = mapped_column(FechaHora)
    estado_activo: Mapped[bool] = mapped_column(Boolean, server_default="true")

    usuario: Mapped[Usuario] = relationship(lazy="joined")
