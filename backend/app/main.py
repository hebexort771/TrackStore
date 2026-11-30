"""Punto de entrada de TrackStore (FastAPI)."""
import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy.exc import DBAPIError, IntegrityError, OperationalError

from .config import FRONTEND_DIR
from .errores import ErrorNegocio, traducir_integridad
from .rutas.endpoints import api

log = logging.getLogger("trackstore")

app = FastAPI(title="TrackStore API", version="1.0.0",
              description="Inventario con trazabilidad por lotes, FEFO, POS y arqueo de caja.",
              docs_url="/api/docs", redoc_url=None, openapi_url="/api/openapi.json")


@app.middleware("http")
async def cabeceras_seguridad(request: Request, call_next):
    respuesta = await call_next(request)
    respuesta.headers["X-Content-Type-Options"] = "nosniff"
    respuesta.headers["X-Frame-Options"] = "DENY"
    respuesta.headers["Referrer-Policy"] = "no-referrer"
    if request.url.path.startswith("/api/docs"):
        return respuesta
    respuesta.headers["Content-Security-Policy"] = (
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; "
        "connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'")
    if request.url.path.startswith("/api/"):
        respuesta.headers["Cache-Control"] = "no-store"
    return respuesta


@app.exception_handler(ErrorNegocio)
async def manejar_error_negocio(_: Request, exc: ErrorNegocio):
    return JSONResponse(status_code=exc.codigo_http, content={"detail": exc.mensaje})


@app.exception_handler(RequestValidationError)
async def manejar_validacion(_: Request, exc: RequestValidationError):
    errores = []
    for e in exc.errors()[:5]:
        campo = ".".join(str(p) for p in e.get("loc", []) if p not in ("body", "query", "path"))
        mensaje = str(e.get("msg", "valor inválido")).removeprefix("Value error, ")
        errores.append(f"{campo}: {mensaje}" if campo else mensaje)
    return JSONResponse(status_code=422, content={"detail": "Datos inválidos — " + "; ".join(errores)})


@app.exception_handler(IntegrityError)
async def manejar_integridad(_: Request, exc: IntegrityError):
    error = traducir_integridad(exc)
    return JSONResponse(status_code=error.codigo_http, content={"detail": error.mensaje})


@app.exception_handler(OperationalError)
async def manejar_bd_caida(_: Request, exc: OperationalError):
    log.error("Error de base de datos: %s", exc)
    return JSONResponse(status_code=503, content={"detail": "Base de datos no disponible. Intente nuevamente."})


@app.exception_handler(DBAPIError)
async def manejar_bd(_: Request, exc: DBAPIError):
    log.exception("Error de base de datos")
    return JSONResponse(status_code=500, content={"detail": "Error interno de base de datos; la operación se revirtió."})


app.include_router(api)


@app.get("/api/salud")
def salud():
    return {"estado": "ok"}


if FRONTEND_DIR.is_dir():
    app.mount("/", StaticFiles(directory=FRONTEND_DIR, html=True), name="frontend")
