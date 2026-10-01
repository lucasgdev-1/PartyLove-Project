from datetime import datetime, timezone
from sqlalchemy import Column, Integer, String, DateTime, ForeignKey, UniqueConstraint
from sqlalchemy.orm import relationship
from app.core.database import Base


class RoomParticipant(Base):
    """Associação com controle de permissão e presença de um usuário em uma sala."""

    __tablename__ = "room_participants"
    __table_args__ = (
        UniqueConstraint("room_id", "user_id", name="uq_room_user_membership"),
    )

    id = Column(Integer, primary_key=True, index=True)
    room_id = Column(
        Integer,
        ForeignKey("rooms.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    role = Column(String(20), nullable=False, default="guest")
    created_at = Column(
        DateTime,
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
    )

    room = relationship("Room", back_populates="participants")
    user = relationship("User", back_populates="room_memberships")

    @property
    def username(self) -> str:
        """Nome de exibição derivado do usuário relacionado (usado pela API).

        O schema de resposta (RoomParticipantOut) exige um campo `username`
        em cada participante; como o modelo não tem coluna própria para isso,
        expomos via propriedade lendo o relacionamento `user`.
        """
        return self.user.username if self.user else "Desconhecido"

    def __repr__(self) -> str:
        return (
            f"<RoomParticipant(id={self.id}, room_id={self.room_id}, "
            f"user_id={self.user_id}, role='{self.role}')>"
        )