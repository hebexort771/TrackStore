"""Esquemas de entrada (validación) de la API."""
import re
from datetime import date
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

Monto = Annotated[Decimal, Field(max_digits=12, decimal_places=2)]


def _texto(v: str | None) -> str | None:
    if v is None:
        return None
    v = v.strip()
    return v or None


class Entrada(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


def _validar_contrasena(v: str) -> str:
    if len(v) < 8:
        raise ValueError("La contraseña debe tener al menos 8 caracteres.")
    if len(v.encode("utf-8")) > 72:
        raise ValueError("La contraseña es demasiado larga (máximo 72 bytes).")
    if not (re.search(r"[A-Za-z]", v) and re.search(r"\d", v)):
        raise ValueError("La contraseña debe combinar letras y números.")
    return v


# ------------------------------------------------------------------ sesión y perfil
class LoginEntrada(Entrada):
    usuario: str = Field(min_length=1, max_length=100)
    contrasena: str = Field(min_length=1, max_length=200)


class CambioContrasena(Entrada):
    contrasena_actual: str = Field(min_length=1, max_length=200)
    contrasena_nueva: str

    _v = field_validator("contrasena_nueva")(_validar_contrasena)


# ------------------------------------------------------------------ usuarios
class UsuarioCrear(Entrada):
    username: str = Field(pattern=r"^[A-Za-z0-9_.]{4,30}$")
    email: str = Field(max_length=100, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    nombre_completo: str = Field(min_length=3, max_length=100)
    rol: Literal["administrador", "almacenero", "cajero"]
    contrasena: str

    _v = field_validator("contrasena")(_validar_contrasena)


class UsuarioEditar(Entrada):
    email: str = Field(max_length=100, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    nombre_completo: str = Field(min_length=3, max_length=100)
    rol: Literal["administrador", "almacenero", "cajero"]
    contrasena_nueva: str | None = None

    @field_validator("contrasena_nueva")
    @classmethod
    def _vc(cls, v: str | None) -> str | None:
        if v in (None, ""):
            return None
        return _validar_contrasena(v)


class CambioEstado(Entrada):
    estado_activo: bool


# ------------------------------------------------------------------ catálogo
class CategoriaEntrada(Entrada):
    nombre: str = Field(min_length=3, max_length=50)
    descripcion: str | None = Field(default=None, max_length=200)

    _d = field_validator("descripcion")(_texto)


class ProductoEntrada(Entrada):
    categoria_id: int = Field(gt=0)
    codigo_barras: str = Field(pattern=r"^[A-Za-z0-9]{1,50}$")
    sku: str = Field(min_length=1, max_length=40)
    nombre: str = Field(min_length=3, max_length=100)
    descripcion: str | None = Field(default=None, max_length=255)
    precio_unitario: Monto = Field(gt=0)
    stock_minimo: int = Field(gt=0, le=1_000_000)

    _d = field_validator("descripcion")(_texto)

    @field_validator("sku")
    @classmethod
    def _sku(cls, v: str) -> str:
        v = v.upper()
        if not re.fullmatch(r"[A-Z0-9-]{1,40}", v):
            raise ValueError("El SKU solo admite letras, números y guiones.")
        return v


class CajaEntrada(Entrada):
    codigo_caja: str = Field(min_length=3, max_length=20)
    descripcion: str | None = Field(default=None, max_length=100)

    _d = field_validator("descripcion")(_texto)

    @field_validator("codigo_caja")
    @classmethod
    def _codigo(cls, v: str) -> str:
        v = v.upper()
        if not re.fullmatch(r"[A-Z0-9-]{3,20}", v):
            raise ValueError("El código de caja solo admite letras, números y guiones (ej. CAJA-03).")
        return v


# ------------------------------------------------------------------ clientes
class ClienteEntrada(Entrada):
    tipo_documento: Literal["DNI", "RUC", "CE", "PASAPORTE"]
    numero_documento: str = Field(min_length=4, max_length=12)
    nombres_razon_social: str = Field(min_length=3, max_length=150)
    telefono: str | None = Field(default=None, max_length=15)
    email: str | None = Field(default=None, max_length=100)
    direccion: str | None = Field(default=None, max_length=200)

    _t = field_validator("telefono", "email", "direccion")(_texto)

    @field_validator("numero_documento")
    @classmethod
    def _num(cls, v: str) -> str:
        return v.upper()

    @model_validator(mode="after")
    def _documento(self) -> "ClienteEntrada":  # RN-16.1
        reglas = {"DNI": r"\d{8}", "RUC": r"\d{11}", "CE": r"[A-Z0-9]{4,12}", "PASAPORTE": r"[A-Z0-9]{4,12}"}
        if not re.fullmatch(reglas[self.tipo_documento], self.numero_documento):
            mensajes = {"DNI": "El DNI debe tener 8 dígitos.", "RUC": "El RUC debe tener 11 dígitos.",
                        "CE": "El CE debe tener de 4 a 12 caracteres alfanuméricos.",
                        "PASAPORTE": "El pasaporte debe tener de 4 a 12 caracteres alfanuméricos."}
            raise ValueError(mensajes[self.tipo_documento])
        if self.telefono and not re.fullmatch(r"\d{7,15}", self.telefono):
            raise ValueError("El teléfono debe tener de 7 a 15 dígitos.")
        if self.email and not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", self.email):
            raise ValueError("El correo electrónico no es válido.")
        return self


# ------------------------------------------------------------------ lotes y mermas
class LoteCrear(Entrada):
    producto_id: int = Field(gt=0)
    codigo_lote: str = Field(min_length=3, max_length=40)
    fecha_fabricacion: date | None = None
    fecha_vencimiento: date
    cantidad: int = Field(gt=0, le=1_000_000)
    costo_unitario: Monto = Field(gt=0)


class LoteEditar(Entrada):
    codigo_lote: str = Field(min_length=3, max_length=40)
    fecha_fabricacion: date | None = None
    fecha_vencimiento: date
    costo_unitario: Monto = Field(gt=0)
    estado_activo: bool


class MermaEntrada(Entrada):
    lote_id: int = Field(gt=0)
    cantidad: int = Field(gt=0, le=1_000_000)
    motivo: Literal["vencimiento", "rotura", "deterioro"]
    justificacion: str = Field(min_length=10, max_length=255)


# ------------------------------------------------------------------ caja
class TurnoAbrir(Entrada):
    caja_id: int = Field(gt=0)
    monto_inicial: Monto = Field(ge=0)


class TurnoCerrar(Entrada):
    monto_declarado: Monto = Field(ge=0)


# ------------------------------------------------------------------ ventas
class ItemVenta(Entrada):
    producto_id: int = Field(gt=0)
    cantidad: int = Field(gt=0, le=10_000)
    lote_id: int | None = Field(default=None, gt=0)   # selección manual (RF-08)


class PagoEntrada(Entrada):
    metodo_pago: Literal["efectivo", "tarjeta_debito", "tarjeta_credito", "transferencia"]
    monto: Monto = Field(gt=0)
    referencia: str | None = Field(default=None, max_length=60)

    _r = field_validator("referencia")(_texto)


class VentaCrear(Entrada):
    cliente_id: int | None = Field(default=None, gt=0)
    items: list[ItemVenta] = Field(min_length=1, max_length=200)
    pagos: list[PagoEntrada] = Field(min_length=1, max_length=10)


class AnulacionEntrada(Entrada):
    motivo: str = Field(min_length=5, max_length=255)
