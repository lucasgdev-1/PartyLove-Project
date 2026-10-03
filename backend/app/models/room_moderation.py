from sqlalchemy import Boolean, Column, ForeignKey, Integer, String, UniqueConstraint
from app.core.database import Base


class RoomModeration(Base):
    """Bloqueio e silenciamento de uma conta ou de uma sessão convidada."""

    __tablename__ = "room_moderation"
    __table_args__ = (
        UniqueConstraint("room_id", "target_user_id", name="uq_room_moderation_user"),
        UniqueConstraint("room_id", "target_session_id", name="uq_room_moderation_session"),
    )

    id = Column(Integer, primary_key=True)
    room_id = Column(Integer, ForeignKey("rooms.id", ondelete="CASCADE"), nullable=False, index=True)
    target_user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True)
    target_session_id = Column(String(100), nullable=True, index=True)
    target_username = Column(String(50), nullable=True)
    actor_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    is_blocked = Column(Boolean, nullable=False, default=False)
    chat_muted = Column(Boolean, nullable=False, default=False)
