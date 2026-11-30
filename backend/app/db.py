"""Capa de persistencia: motor y sesiones SQLAlchemy (RNF-11)."""
from collections.abc import Iterator

from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from .config import DATABASE_URL

motor = create_engine(
    DATABASE_URL,
    pool_pre_ping=True,
    pool_size=10,
    max_overflow=10,
    connect_args={"options": "-c timezone=America/Lima"},
)

FabricaSesion = sessionmaker(bind=motor, expire_on_commit=False, autoflush=False)


def obtener_db() -> Iterator[Session]:
    db = FabricaSesion()
    try:
        yield db
    finally:
        db.close()
