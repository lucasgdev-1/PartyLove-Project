from datetime import datetime, timezone
from sqlalchemy import Column, Integer, String, DateTime, ForeignKey
from sqlalchemy.orm import relationship
from app.core.database import Base

class ChatMessage(Base):
    """Entidade representativa de mensagens textuais enviadas na sala."""

    __tablename__ = "chat_messages"

    id = Column(Integer, primary_key=True, index=True)
    room_id = Column(Integer, ForeignKey("rooms.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    username = Column(String(50), nullable=False)
    content = Column(String(1000), nullable=False)
    timestamp = Column(
        DateTime,
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
        index=True,
    )

    room = relationship("Room", back_populates="messages")
    user = relationship("User", back_populates="chat_messages")
    mentions = relationship("ChatMention", cascade="all, delete-orphan", order_by="ChatMention.start")

    def __repr__(self) -> str:
        return f"<ChatMessage(id={self.id}, room_id={self.room_id}, user_id={self.user_id})>"


class ChatMention(Base):
    """Guarda o alvo e o texto original da menção, mesmo se o nome mudar."""

    __tablename__ = "chat_mentions"

    id = Column(Integer, primary_key=True)
    message_id = Column(Integer, ForeignKey("chat_messages.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    label = Column(String(50), nullable=False)
    start = Column(Integer, nullable=False)
    end = Column(Integer, nullable=False)
