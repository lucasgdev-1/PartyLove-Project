from datetime import datetime, timezone
from sqlalchemy import Column, Integer, Float, Boolean, DateTime, ForeignKey
from sqlalchemy.orm import relationship
from app.core.database import Base

class PlaybackState(Base):
    """Estado instantâneo do reprodutor compartilhado da sala."""

    __tablename__ = "playback_states"

    id = Column(Integer, primary_key=True, index=True)
    room_id = Column(Integer, ForeignKey("rooms.id", ondelete="CASCADE"), unique=True, nullable=False, index=True)
    media_id = Column(Integer, ForeignKey("media.id", ondelete="SET NULL"), nullable=True, index=True)
    position = Column(Float, nullable=False, default=0.0)
    playing = Column(Boolean, nullable=False, default=False)
    updated_at = Column(
        DateTime,
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )

    room = relationship("Room", back_populates="playback_state")
    media = relationship("Media", back_populates="playback_states")

    def __repr__(self) -> str:
        return (
            f"<PlaybackState(id={self.id}, room_id={self.room_id}, "
            f"position={self.position}, playing={self.playing})>"
        )