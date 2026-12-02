"""Capa de presentación: endpoints REST bajo /api (matriz RBAC de REQUISITOS_NO_FUNCIONALES.md §6).

Los endpoints no contienen lógica de negocio ni SQL (RNF-11): validan, autorizan y delegan.
"""
from datetime import date
from typing import Literal

from fastapi import APIRouter, Depends, Query, Request, Response
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from ..config import MINUTOS_INACTIVIDAD, NOMBRE_COOKIE, MARCA_SESION, COOKIE_SEGURA
from ..db import obtener_db
from ..esquemas import (AnulacionEntrada, CajaEntrada, CambioContrasena, CambioEstado, CategoriaEntrada,
                        ClienteEntrada, LoginEntrada, LoteCrear, LoteEditar, MermaEntrada, ProductoEntrada,
                        TurnoAbrir, TurnoCerrar, UsuarioCrear, UsuarioEditar, VentaCrear)
from ..seguridad import (ADMIN, ALMACENERO, CAJERO, TODOS, Actor, actor_actual, cerrar_sesion, iniciar_sesion,
                         ip_cliente, requiere_roles)
from ..servicios import caja, catalogo, clientes, inventario, metricas, respaldos, usuarios, ventas

api = APIRouter(prefix="/api")

Db = Depends(obtener_db)
CualquierRol = Depends(requiere_roles(*TODOS))
AdminAlmacen = Depends(requiere_roles(ADMIN, ALMACENERO))
AdminCajero = Depends(requiere_roles(ADMIN, CAJERO))
SoloAdmin = Depends(requiere_roles(ADMIN))


def _perfil(actor_usuario) -> dict:
    return {"id": actor_usuario.id, "username": actor_usuario.username,
            "nombre_completo": actor_usuario.nombre_completo, "email": actor_usuario.email,
            "rol": actor_usuario.rol.nombre, "minutos_inactividad": MINUTOS_INACTIVIDAD}


# ============================================================ sesión y perfil (RF-01)
@api.post("/sesion/iniciar")
def sesion_iniciar(datos: LoginEntrada, request: Request, response: Response, db: Session = Db):
    token, usuario = iniciar_sesion(db, datos.usuario, datos.contrasena, ip_cliente(request))
    response.set_cookie(NOMBRE_COOKIE, token, httponly=True, samesite="strict", secure=COOKIE_SEGURA, path="/")
    # Marca sin secretos para que el frontend sepa si vale la pena consultar /sesion/yo (DEF-04)
    response.set_cookie(MARCA_SESION, "1", httponly=False, samesite="strict", secure=COOKIE_SEGURA, path="/")
    return _perfil(usuario)


@api.post("/sesion/cerrar")
def sesion_cerrar(response: Response, actor: Actor = Depends(actor_actual), db: Session = Db):
    cerrar_sesion(db, actor)
    response.delete_cookie(NOMBRE_COOKIE, path="/")
    response.delete_cookie(MARCA_SESION, path="/")
    return {"mensaje": "Sesión cerrada."}


@api.get("/sesion/yo")
def sesion_yo(actor: Actor = CualquierRol):
    return _perfil(actor.usuario)


@api.put("/perfil/contrasena")
def perfil_contrasena(datos: CambioContrasena, actor: Actor = CualquierRol, db: Session = Db):
    usuarios.cambiar_contrasena_propia(db, actor, datos)
    return {"mensaje": "Contraseña actualizada."}


# ============================================================ productos (RF-03, RF-04)
@api.get("/productos")
def productos_listar(q: str | None = Query(None, max_length=100), categoria_id: int | None = None,
                     estado_stock: Literal["agotado", "critico", "normal"] | None = None,
                     incluir_inactivos: bool = False, actor: Actor = CualquierRol, db: Session = Db):
    if actor.rol == CAJERO:
        incluir_inactivos = False
    return catalogo.listar_productos(db, q=q, categoria_id=categoria_id, estado_stock=estado_stock,
                                     incluir_inactivos=incluir_inactivos)


@api.get("/productos/codigo_barras/{codigo}")
def productos_por_codigo(codigo: str, actor: Actor = CualquierRol, db: Session = Db):
    return catalogo.producto_por_codigo(db, codigo)


@api.get("/productos/{producto_id}")
def productos_obtener(producto_id: int, actor: Actor = CualquierRol, db: Session = Db):
    return catalogo.obtener_producto(db, producto_id)


@api.get("/productos/{producto_id}/lotes_vendibles")
def productos_lotes_vendibles(producto_id: int, actor: Actor = CualquierRol, db: Session = Db):
    return inventario.lotes_vendibles(db, producto_id)


@api.post("/productos", status_code=201)
def productos_crear(datos: ProductoEntrada, actor: Actor = AdminAlmacen, db: Session = Db):
    return catalogo.crear_producto(db, actor, datos)


@api.put("/productos/{producto_id}")
def productos_editar(producto_id: int, datos: ProductoEntrada, actor: Actor = AdminAlmacen, db: Session = Db):
    return catalogo.editar_producto(db, actor, producto_id, datos)


@api.patch("/productos/{producto_id}/estado")
def productos_estado(producto_id: int, datos: CambioEstado, actor: Actor = AdminAlmacen, db: Session = Db):
    return catalogo.cambiar_estado_producto(db, actor, producto_id, datos.estado_activo)


# ============================================================ categorías (RF-17)
@api.get("/categorias")
def categorias_listar(incluir_inactivas: bool = False, actor: Actor = CualquierRol, db: Session = Db):
    return catalogo.listar_categorias(db, incluir_inactivas and actor.rol != CAJERO)


@api.post("/categorias", status_code=201)
def categorias_crear(datos: CategoriaEntrada, actor: Actor = AdminAlmacen, db: Session = Db):
    return catalogo.guardar_categoria(db, actor, datos)


@api.put("/categorias/{categoria_id}")
def categorias_editar(categoria_id: int, datos: CategoriaEntrada, actor: Actor = AdminAlmacen, db: Session = Db):
    return catalogo.guardar_categoria(db, actor, datos, categoria_id)


@api.patch("/categorias/{categoria_id}/estado")
def categorias_estado(categoria_id: int, datos: CambioEstado, actor: Actor = AdminAlmacen, db: Session = Db):
    return catalogo.cambiar_estado_categoria(db, actor, categoria_id, datos.estado_activo)


# ============================================================ lotes (RF-05) y mermas (RF-13)
@api.get("/lotes")
def lotes_listar(producto_id: int | None = None, q: str | None = Query(None, max_length=100),
                 semaforo: Literal["verde", "amarillo", "rojo"] | None = None, solo_con_stock: bool = False,
                 actor: Actor = Depends(requiere_roles(ADMIN, ALMACENERO)), db: Session = Db):
    return inventario.listar_lotes(db, producto_id=producto_id, q=q, semaforo_filtro=semaforo,
                                   solo_con_stock=solo_con_stock)


@api.post("/lotes", status_code=201)
def lotes_crear(datos: LoteCrear, actor: Actor = AdminAlmacen, db: Session = Db):
    return inventario.crear_lote(db, actor, datos)


@api.put("/lotes/{lote_id}")
def lotes_editar(lote_id: int, datos: LoteEditar, actor: Actor = AdminAlmacen, db: Session = Db):
    return inventario.editar_lote(db, actor, lote_id, datos)


@api.get("/mermas")
def mermas_listar(actor: Actor = SoloAdmin, db: Session = Db):
    return inventario.listar_mermas(db)


@api.post("/mermas", status_code=201)
def mermas_crear(datos: MermaEntrada, actor: Actor = SoloAdmin, db: Session = Db):
    return inventario.registrar_merma(db, actor, datos)


# ============================================================ cajas (RF-18) y turnos (RF-06)
@api.get("/cajas")
def cajas_listar(incluir_inactivas: bool = False, actor: Actor = AdminCajero, db: Session = Db):
    return catalogo.listar_cajas(db, incluir_inactivas and actor.es_admin)


@api.post("/cajas", status_code=201)
def cajas_crear(datos: CajaEntrada, actor: Actor = SoloAdmin, db: Session = Db):
    return catalogo.guardar_caja(db, actor, datos)


@api.put("/cajas/{caja_id}")
def cajas_editar(caja_id: int, datos: CajaEntrada, actor: Actor = SoloAdmin, db: Session = Db):
    return catalogo.guardar_caja(db, actor, datos, caja_id)


@api.patch("/cajas/{caja_id}/estado")
def cajas_estado(caja_id: int, datos: CambioEstado, actor: Actor = SoloAdmin, db: Session = Db):
    return catalogo.cambiar_estado_caja(db, actor, caja_id, datos.estado_activo)


@api.get("/turnos_caja/actual")
def turnos_actual(actor: Actor = AdminCajero, db: Session = Db):
    return {"turno": caja.turno_actual(db, actor)}


@api.post("/turnos_caja", status_code=201)
def turnos_abrir(datos: TurnoAbrir, actor: Actor = AdminCajero, db: Session = Db):
    return caja.abrir_turno(db, actor, datos)


@api.post("/turnos_caja/{turno_id}/cerrar")
def turnos_cerrar(turno_id: int, datos: TurnoCerrar, actor: Actor = AdminCajero, db: Session = Db):
    return caja.cerrar_turno(db, actor, turno_id, datos)


@api.get("/turnos_caja")
def turnos_listar(estado: Literal["abierto", "cerrado"] | None = None, actor: Actor = SoloAdmin, db: Session = Db):
    return caja.listar_turnos(db, estado=estado)


# ============================================================ clientes (RF-16)
@api.get("/clientes")
def clientes_listar(q: str | None = Query(None, max_length=100), incluir_inactivos: bool = False,
                    actor: Actor = AdminCajero, db: Session = Db):
    return clientes.listar_clientes(db, q, incluir_inactivos and actor.es_admin)


@api.post("/clientes", status_code=201)
def clientes_crear(datos: ClienteEntrada, actor: Actor = AdminCajero, db: Session = Db):
    return clientes.guardar_cliente(db, actor, datos)


@api.put("/clientes/{cliente_id}")
def clientes_editar(cliente_id: int, datos: ClienteEntrada, actor: Actor = AdminCajero, db: Session = Db):
    return clientes.guardar_cliente(db, actor, datos, cliente_id)


@api.patch("/clientes/{cliente_id}/estado")
def clientes_estado(cliente_id: int, datos: CambioEstado, actor: Actor = SoloAdmin, db: Session = Db):
    return clientes.cambiar_estado_cliente(db, actor, cliente_id, datos.estado_activo)


# ============================================================ ventas (RF-09 a RF-12)
@api.post("/ventas", status_code=201)
def ventas_registrar(datos: VentaCrear, actor: Actor = AdminCajero, db: Session = Db):
    return ventas.registrar_venta(db, actor, datos)


@api.get("/ventas")
def ventas_listar(desde: date | None = None, hasta: date | None = None,
                  estado: Literal["emitida", "anulada"] | None = None, numero: str | None = Query(None, max_length=20),
                  actor: Actor = AdminCajero, db: Session = Db):
    return ventas.listar_ventas(db, actor, desde=desde, hasta=hasta, estado=estado, numero=numero)


@api.get("/ventas/{venta_id}")
@api.get("/ventas/{venta_id}/ticket")
def ventas_ticket(venta_id: int, actor: Actor = AdminCajero, db: Session = Db):
    return ventas.obtener_ticket(db, venta_id, actor)


@api.post("/ventas/{venta_id}/anular")
def ventas_anular(venta_id: int, datos: AnulacionEntrada, actor: Actor = SoloAdmin, db: Session = Db):
    return ventas.anular_venta(db, actor, venta_id, datos.motivo)


# ============================================================ usuarios (RF-02)
@api.get("/usuarios")
def usuarios_listar(actor: Actor = SoloAdmin, db: Session = Db):
    return usuarios.listar_usuarios(db)


@api.post("/usuarios", status_code=201)
def usuarios_crear(datos: UsuarioCrear, actor: Actor = SoloAdmin, db: Session = Db):
    return usuarios.crear_usuario(db, actor, datos)


@api.put("/usuarios/{usuario_id}")
def usuarios_editar(usuario_id: int, datos: UsuarioEditar, actor: Actor = SoloAdmin, db: Session = Db):
    return usuarios.editar_usuario(db, actor, usuario_id, datos)


@api.patch("/usuarios/{usuario_id}/estado")
def usuarios_estado(usuario_id: int, datos: CambioEstado, actor: Actor = SoloAdmin, db: Session = Db):
    return usuarios.cambiar_estado_usuario(db, actor, usuario_id, datos.estado_activo)


# ============================================================ auditoría, métricas y respaldo
@api.get("/auditoria")
def auditoria_listar(accion: str | None = Query(None, max_length=40), usuario_id: int | None = None,
                     resultado: Literal["exitoso", "denegado", "error"] | None = None,
                     desde: date | None = None, hasta: date | None = None,
                     limite: int = Query(100, ge=1, le=500), desplazamiento: int = Query(0, ge=0),
                     actor: Actor = SoloAdmin, db: Session = Db):
    return metricas.listar_auditoria(db, accion=accion, usuario_id=usuario_id, resultado=resultado,
                                     desde=desde, hasta=hasta, limite=limite, desplazamiento=desplazamiento)


@api.get("/metricas/dashboard")
def metricas_dashboard(dias: int = Query(30, ge=7, le=90), actor: Actor = SoloAdmin, db: Session = Db):
    return metricas.dashboard(db, dias)


@api.post("/respaldos")
def respaldos_generar(actor: Actor = SoloAdmin, db: Session = Db):
    ruta = respaldos.generar_respaldo(db, actor)
    return FileResponse(ruta, media_type="application/sql", filename=ruta.name)
