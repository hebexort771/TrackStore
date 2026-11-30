"""Errores de negocio traducibles a respuestas HTTP."""


class ErrorNegocio(Exception):
    def __init__(self, codigo_http: int, mensaje: str):
        super().__init__(mensaje)
        self.codigo_http = codigo_http
        self.mensaje = mensaje


def no_encontrado(entidad: str) -> ErrorNegocio:
    return ErrorNegocio(404, f"{entidad} no encontrado(a).")


def conflicto(mensaje: str) -> ErrorNegocio:
    return ErrorNegocio(409, mensaje)


def invalido(mensaje: str) -> ErrorNegocio:
    return ErrorNegocio(400, mensaje)


_MENSAJES_RESTRICCION = {
    "uq_usuario_username": "El nombre de usuario ya está registrado.",
    "uq_usuario_email": "El correo electrónico ya está registrado.",
    "uq_categoria_nombre": "Ya existe una categoría con ese nombre.",
    "producto_codigo_barras_key": "El código de barras ya está registrado (RN-03.1).",
    "producto_sku_key": "El SKU ya está registrado (RN-03.1).",
    "uq_lote_producto_codigo": "Ese código de lote ya existe para este producto (RN-05.4).",
    "ck_lote_vencimiento": "La fecha de vencimiento debe ser posterior a la fecha de ingreso del lote (RN-05.1).",
    "ck_lote_fabricacion": "La fecha de fabricación debe ser anterior a la de vencimiento.",
    "ck_lote_stock": "Stock insuficiente: la operación dejaría el lote en negativo (RN-09.1).",
    "caja_codigo_caja_key": "Ya existe una caja con ese código.",
    "uq_turno_abierto_usuario": "Ya tiene un turno de caja abierto (RN-06.4).",
    "uq_turno_abierto_caja": "Esa caja ya tiene un turno abierto por otro usuario (RN-06.4).",
    "uq_cliente_documento": "Ya existe un cliente con ese documento (RN-16.2).",
    "ck_cliente_documento": "El número de documento no tiene un formato válido (RN-16.1).",
    "venta_numero_ticket_key": "Conflicto de numeración de ticket; reintente la venta.",
    "ck_venta_anulacion": "La anulación no cumple las reglas (motivo o plazo de 10 días).",
}


def traducir_integridad(exc: Exception) -> ErrorNegocio:
    """Convierte una violación de restricción de PostgreSQL en un mensaje de negocio."""
    texto = str(getattr(exc, "orig", exc))
    for restriccion, mensaje in _MENSAJES_RESTRICCION.items():
        if restriccion in texto:
            return ErrorNegocio(409, mensaje)
    return ErrorNegocio(409, "La operación viola una regla de integridad de datos.")
