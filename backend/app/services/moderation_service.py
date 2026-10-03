from sqlalchemy.orm import Session
from app.models import RoomModeration, User


def get_restriction(db: Session, room_id: int, user_id: int | None = None, session_id: str | None = None) -> RoomModeration | None:
    query = db.query(RoomModeration).filter(RoomModeration.room_id == room_id)
    if user_id is not None:
        return query.filter(RoomModeration.target_user_id == user_id).first()
    if session_id is not None:
        return query.filter(RoomModeration.target_session_id == session_id).first()
    return None


def set_restriction(
    db: Session,
    room_id: int,
    actor_id: int,
    user_id: int | None = None,
    session_id: str | None = None,
    username: str | None = None,
    blocked: bool | None = None,
    chat_muted: bool | None = None,
) -> RoomModeration:
    record = get_restriction(db, room_id, user_id, session_id)
    if record is None:
        record = RoomModeration(
            room_id=room_id,
            target_user_id=user_id,
            target_session_id=session_id,
            actor_user_id=actor_id,
        )
        db.add(record)
    record.actor_user_id = actor_id
    if username:
        record.target_username = username
    if blocked is not None:
        record.is_blocked = blocked
    if chat_muted is not None:
        record.chat_muted = chat_muted
    return record


def get_blocked_participants(db: Session, room_id: int) -> list[dict]:
    records = db.query(RoomModeration).filter(
        RoomModeration.room_id == room_id,
        RoomModeration.is_blocked.is_(True),
    ).all()
    blocked = []
    for record in records:
        if record.target_user_id is not None:
            user = db.query(User).filter(User.id == record.target_user_id).first()
            if user:
                blocked.append({
                    "id": f"user:{user.id}", "userId": user.id,
                    "username": user.username, "is_guest": False,
                })
        elif record.target_session_id:
            blocked.append({
                "id": f"guest:{record.target_session_id}",
                "username": record.target_username or "Convidado removido",
                "is_guest": True,
            })
    return blocked
