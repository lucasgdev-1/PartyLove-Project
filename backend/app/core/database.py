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
        if inspector.has_table("users"):
            columns = {column["name"] for column in inspector.get_columns("users")}
            if "avatar_data" not in columns:
                connection.execute(text("ALTER TABLE users ADD COLUMN avatar_data TEXT"))
        if inspector.has_table("room_moderation"):
            columns = {column["name"] for column in inspector.get_columns("room_moderation")}
            if "target_username" not in columns:
                column_type = Base.metadata.tables["room_moderation"].c.target_username.type
                compiled_type = column_type.compile(dialect=connection.dialect)
                connection.execute(
                    text(f"ALTER TABLE room_moderation ADD COLUMN target_username {compiled_type}")
                )
        if inspector.has_table("rooms"):
            columns = {column["name"] for column in inspector.get_columns("rooms")}
            if "visibility" not in columns:
                connection.execute(
                    text("ALTER TABLE rooms ADD COLUMN visibility VARCHAR(20) NOT NULL DEFAULT 'public'")
                )
                connection.execute(
                    text("UPDATE rooms SET visibility = CASE WHEN is_private THEN 'private' ELSE 'public' END")
                )
            if "media_provider" not in columns:
                connection.execute(
                    text("ALTER TABLE rooms ADD COLUMN media_provider VARCHAR(20) NOT NULL DEFAULT 'mp4'")
                )
                if inspector.has_table("media"):
                    connection.execute(text(
                        "UPDATE rooms SET media_provider = COALESCE(("
                        "SELECT media.type FROM media WHERE media.room_id = rooms.id ORDER BY media.id LIMIT 1"
                        "), 'mp4')"
                    ))
        if inspector.has_table("media"):
            columns = {column["name"] for column in inspector.get_columns("media")}
            if "added_by" not in columns:
                column_type = Base.metadata.tables["media"].c.added_by.type
                compiled_type = column_type.compile(dialect=connection.dialect)
                connection.execute(text(f"ALTER TABLE media ADD COLUMN added_by {compiled_type}"))
