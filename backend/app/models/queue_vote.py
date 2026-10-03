from datetime import datetime, timezone

from sqlalchemy import Column, DateTime, ForeignKey, Integer, String, UniqueConstraint

from app.core.database import Base


class QueueVote(Base):
    """One active vote per participant identity in a room's playback queue."""

    __tablename__ = "queue_votes"
    __table_args__ = (
        UniqueConstraint("room_id", "voter_key", name="uq_queue_vote_room_voter"),
    )

    id = Column(Integer, primary_key=True, index=True)
    room_id = Column(Integer, ForeignKey("rooms.id", ondelete="CASCADE"), nullable=False, index=True)
    media_id = Column(Integer, ForeignKey("media.id", ondelete="CASCADE"), nullable=False, index=True)
    voter_key = Column(String(100), nullable=False)
    username = Column(String(50), nullable=False)
    created_at = Column(DateTime, nullable=False, default=lambda: datetime.now(timezone.utc))
