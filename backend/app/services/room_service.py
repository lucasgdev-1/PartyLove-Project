import secrets
import string
from sqlalchemy.orm import Session
from app.models import User, Room, RoomParticipant, PlaybackState
from app.services.moderation_service import get_restriction
from app.services.chat_service import create_chat_message, get_chat_history
from app.schemas.room import RoomCreate


class RoomNotFoundError(Exception):
    pass


class GuestNotAllowedError(Exception):
    pass


class GuestNameUnavailableError(Exception):
    pass


class ParticipantBlockedError(Exception):
    pass


def _generate_room_code(db: Session, length: int = 6) -> str:
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    while True:
        code = "".join(secrets.choice(alphabet) for _ in range(length))
        exists = db.query(Room).filter(Room.code == code).first()
        if not exists:
            return code


def get_or_create_user(db: Session, username: str) -> User:
    user = db.query(User).filter(User.username == username).first()
    if user:
        if user.password_hash:
            raise GuestNameUnavailableError(
                "Esse nome pertence a uma conta. Escolha outro nome de convidado."
            )
        return user
    user = User(username=username)
    db.add(user)
    db.flush()
    return user


def create_room(db: Session, payload: RoomCreate, host_user: User) -> Room:
    """Cria a sala com o anfitrião = usuário AUTENTICADO (conta).

    O campo host_name do payload é ignorado: a identidade do anfitrião
    vem do token, garantindo que trocar de nome não muda quem é o admin.
    """
    code = _generate_room_code(db)
    room = Room(
        code=code,
        name=payload.name,
        host_id=host_user.id,
        is_private=payload.is_private,
    )
    db.add(room)
    db.flush()

    participant = RoomParticipant(
        room_id=room.id,
        user_id=host_user.id,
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
    return (
        db.query(Room)
        .filter(Room.code == code.upper().strip())
        .first()
    )


def join_room(
    db: Session,
    code: str,
    guest_name: str | None = None,
    user: User | None = None,
) -> Room:
    """Entra na sala.

    - `user` (autenticado): pode entrar em qualquer sala (pública ou privada).
    - Sem `user`: trata como CONVIDADO usando `guest_name`; SÓ pode entrar
      em salas públicas (mesmo tendo o código, privada é bloqueada).
    """
    room = get_room_by_code(db, code)
    if not room:
        raise RoomNotFoundError(f"Sala com código '{code}' não encontrada")

    if user is not None:
        restriction = get_restriction(db, room.id, user_id=user.id)
        if restriction and restriction.is_blocked:
            raise ParticipantBlockedError("Você foi removido desta sala pelo anfitrião")

    if user is None:
        if room.is_private:
            raise GuestNotAllowedError(
                "Convidados só podem entrar em salas públicas"
            )
        username = (guest_name or "Anônimo").strip()[:50]
        user = get_or_create_user(db, username)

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


def get_or_create_participant(
    db: Session, room_id: int, user_id: int, role: str = "guest"
) -> RoomParticipant:
    """Garante a linha de participante (âncora da primeira entrada no chat)."""
    participant = (
        db.query(RoomParticipant)
        .filter(
            RoomParticipant.room_id == room_id,
            RoomParticipant.user_id == user_id,
        )
        .first()
    )
    if participant:
        return participant
    participant = RoomParticipant(room_id=room_id, user_id=user_id, role=role)
    db.add(participant)
    db.commit()
    db.refresh(participant)
    return participant


def get_or_create_playback(db: Session, room_id: int) -> PlaybackState:
    playback = (
        db.query(PlaybackState)
        .filter(PlaybackState.room_id == room_id)
        .first()
    )
    if playback:
        return playback
    playback = PlaybackState(room_id=room_id, position=0.0, playing=False)
    db.add(playback)
    db.commit()
    db.refresh(playback)
    return playback


def update_playback(
    db: Session,
    room_id: int,
    position: float,
    playing: bool | None,
) -> PlaybackState:
    playback = get_or_create_playback(db, room_id)
    playback.position = float(position or 0.0)
    if playing is not None:
        playback.playing = bool(playing)
    db.commit()
    db.refresh(playback)
    return playback


def get_playback_state(db: Session, room_id: int) -> PlaybackState | None:
    return (
        db.query(PlaybackState)
        .filter(PlaybackState.room_id == room_id)
        .first()
    )
