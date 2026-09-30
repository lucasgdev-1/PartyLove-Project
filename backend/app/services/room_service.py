import secrets
import string
from datetime import datetime, timezone
from sqlalchemy.orm import Session
from app.models import User, Room, RoomParticipant, PlaybackState
from app.schemas.room import RoomCreate

class RoomNotFoundError(Exception):
    """Levantada quando o código informado não corresponde a nenhuma sala."""

def _generate_room_code(db: Session, length: int = 6) -> str:
    """Gera um código de sala único e legível (letras e números, sem ambíguos)."""
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # sem 0, O, 1, I
    while True:
        code = "".join(secrets.choice(alphabet) for _ in range(length))
        exists = db.query(Room).filter(Room.code == code).first()
        if not exists:
            return code

def _get_or_create_user(db: Session, username: str) -> User:
    """Busca um usuário pelo nome ou cria um novo (modo convidado)."""
    user = db.query(User).filter(User.username == username).first()
    if user:
        return user
    user = User(username=username)
    db.add(user)
    db.flush()
    return user

def create_room(db: Session, payload: RoomCreate) -> Room:
    """Cria uma sala, seu anfitrião, a participação e o estado de reprodução inicial."""
    code = _generate_room_code(db)
    host = _get_or_create_user(db, payload.host_name)

    room = Room(
        code=code,
        name=payload.name,
        host_id=host.id,
        is_private=payload.is_private,
    )
    db.add(room)
    db.flush()

    participant = RoomParticipant(
        room_id=room.id,
        user_id=host.id,
        role="host",
    )
    db.add(participant)

    playback = PlaybackState(
        room_id=room.id,
        position=0.0,
        playing=False,
    )
    db.add(playback)

    db.commit()
    db.refresh(room)
    return room

def get_room_by_code(db: Session, code: str) -> Room | None:
    """Busca uma sala ativa pelo código de acesso."""
    return (
        db.query(Room)
        .filter(Room.code == code.upper().strip())
        .first()
    )

def join_room(db: Session, code: str, guest_name: str) -> Room:
    """Adiciona um usuário como participante (guest) de uma sala existente.

    Idempotente: se o usuário já participa da sala, não duplica o registro.
    """
    room = get_room_by_code(db, code)
    if not room:
        raise RoomNotFoundError(f"Sala com código '{code}' não encontrada")

    user = _get_or_create_user(db, guest_name.strip())

    existing = (
        db.query(RoomParticipant)
        .filter(
            RoomParticipant.room_id == room.id,
            RoomParticipant.user_id == user.id,
        )
        .first()
    )
    if not existing:
        participant = RoomParticipant(
            room_id=room.id,
            user_id=user.id,
            role="guest",
        )
        db.add(participant)
        db.commit()
        db.refresh(room)
    return room