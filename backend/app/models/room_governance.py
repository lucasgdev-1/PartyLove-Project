from sqlalchemy import Column, ForeignKey, Integer
from app.core.database import Base


class RoomGovernance(Base):
    """Guarda o criador original separado do anfitrião atual da sala."""

    __tablename__ = "room_governance"

    room_id = Column(Integer, ForeignKey("rooms.id", ondelete="CASCADE"), primary_key=True)
    creator_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    host_user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
