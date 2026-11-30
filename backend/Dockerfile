# TrackStore — imagen de la aplicación (backend FastAPI + frontend estático)
# Construir desde la raíz del repositorio:  docker compose build
FROM python:3.12-slim-trixie

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    TZ=America/Lima \
    FRONTEND_DIR=/app/frontend \
    RESPALDOS_DIR=/app/respaldos

# postgresql-client: pg_dump para respaldos en caliente (RNF-04)
RUN apt-get update \
 && apt-get install -y --no-install-recommends postgresql-client tzdata \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY backend/requirements.txt backend/requirements.txt
RUN pip install --no-cache-dir -r backend/requirements.txt

COPY backend/app backend/app
COPY frontend frontend

# Usuario sin privilegios
# chmod: el código debe ser legible aunque en el equipo anfitrión tenga permisos 600
RUN useradd --system --uid 1001 --home /app trackstore \
 && chmod -R a+rX /app/backend /app/frontend \
 && mkdir -p /app/respaldos && chown trackstore /app/respaldos
USER trackstore

WORKDIR /app/backend
EXPOSE 8000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/salud', timeout=4)"
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "2"]
