from datetime import datetime, timezone
from sqlalchemy import Column, Integer, String, Text, DateTime
from sqlalchemy.orm import relationship
from app.core.database import Base


class User(Base):
    """Entidade representativa dos usuários do sistema.

    - Usuários com CONTA: `password_hash` preenchido (registro/login).
    - Usuários CONVIDADOS (criados automaticamente ao entrar em sala
      pública): `password_hash` fica NULL — não têm senha.
    """

    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String(50), unique=True, nullable=False, index=True)
    email = Column(String(255), unique=True, nullable=True, index=True)
    password_hash = Column(String(255), nullable=True)
    avatar_url = Column(String(255), nullable=True)
    avatar_data = Column(Text, nullable=True)
    created_at = Column(
        DateTime,
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
    )

    hosted_rooms = relationship("Room", back_populates="host", cascade="all, delete-orphan")
    room_memberships = relationship("RoomParticipant", back_populates="user", cascade="all, delete-orphan")
    chat_messages = relationship("ChatMessage", back_populates="user", cascade="all, delete-orphan")

    def __repr__(self) -> str:
        return f"<User(id={self.id}, username='{self.username}')>"
