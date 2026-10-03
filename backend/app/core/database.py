from typing import Generator
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import declarative_base, sessionmaker, Session
from app.core.config import settings

is_sqlite = settings.DATABASE_URL.startswith("sqlite")
connect_args = {"check_same_thread": False} if is_sqlite else {}

engine = create_engine(
    settings.DATABASE_URL,
    connect_args=connect_args,
    pool_pre_ping=True,
    echo=settings.DEBUG,
)

SessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=engine,
)

Base = declarative_base()

def get_db() -> Generator[Session, None, None]:
    """Provedor gerador de sessão de banco de dados para injeção de dependência."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

def init_db() -> None:
    """Carrega os metadados relacionais e provisiona as tabelas no banco de dados."""
    import app.models  # noqa: F401
    Base.metadata.create_all(bind=engine)

    # create_all() cria tabelas novas, mas não atualiza tabelas existentes.
    # Esta coluna foi adicionada depois da criação da tabela em instalações
    # locais já existentes e é consultada durante todo handshake WebSocket.
    with engine.begin() as connection:
        inspector = inspect(connection)
        if inspector.has_table("room_moderation"):
            columns = {column["name"] for column in inspector.get_columns("room_moderation")}
            if "target_username" not in columns:
                column_type = Base.metadata.tables["room_moderation"].c.target_username.type
                compiled_type = column_type.compile(dialect=connection.dialect)
                connection.execute(
                    text(f"ALTER TABLE room_moderation ADD COLUMN target_username {compiled_type}")
                )
