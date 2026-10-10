from datetime import datetime, timezone
from sqlalchemy import Column, Integer, String, Boolean, DateTime, ForeignKey
from sqlalchemy.orm import relationship
from app.core.database import Base

class Room(Base):
    """Entidade representativa das salas virtuais de reprodução sincronizada."""

    __tablename__ = "rooms"

    id = Column(Integer, primary_key=True, index=True)
    code = Column(String(8), unique=True, nullable=False, index=True)
    name = Column(String(100), nullable=False)
    host_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    is_private = Column(Boolean, nullable=False, default=False)
    media_provider = Column(String(20), nullable=False, default="mp4")
    # Extensible visibility values support the future friends system.
    visibility = Column(String(20), nullable=False, default="public")
    created_at = Column(
        DateTime,
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
    )
    expires_at = Column(DateTime, nullable=True)

    host = relationship("User", back_populates="hosted_rooms")
    participants = relationship("RoomParticipant", back_populates="room", cascade="all, delete-orphan")
    media_items = relationship("Media", back_populates="room", cascade="all, delete-orphan")
    playback_state = relationship("PlaybackState", back_populates="room", uselist=False, cascade="all, delete-orphan")
    messages = relationship("ChatMessage", back_populates="room", cascade="all, delete-orphan")

    def __repr__(self) -> str:
        return f"<Room(id={self.id}, code='{self.code}', name='{self.name}', host_id={self.host_id})>"
