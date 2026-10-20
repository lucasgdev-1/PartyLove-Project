from datetime import datetime, timezone
from sqlalchemy import Column, Integer, String, DateTime, ForeignKey
from sqlalchemy.orm import relationship
from app.core.database import Base

class Media(Base):
    """Entidade representativa do recurso de mídia carregado para consumo compartilhado."""

    __tablename__ = "media"

    id = Column(Integer, primary_key=True, index=True)
    room_id = Column(Integer, ForeignKey("rooms.id", ondelete="CASCADE"), nullable=False, index=True)
    type = Column(String(20), nullable=False)  # mp4, hls, dash, embed
    url = Column(String(500), nullable=False)
    title = Column(String(200), nullable=True)
    added_by = Column(String(50), nullable=True)
    added_at = Column(
        DateTime,
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
    )

    room = relationship("Room", back_populates="media_items")
    playback_states = relationship("PlaybackState", back_populates="media")

    def __repr__(self) -> str:
        return f"<Media(id={self.id}, room_id={self.room_id}, type='{self.type}', url='{self.url}')>"
