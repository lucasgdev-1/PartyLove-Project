import re
from datetime import timezone
from sqlalchemy.orm import Session, selectinload
from app.models import ChatMessage, ChatMention, RoomParticipant, User


def serialize_message(message: ChatMessage) -> dict:
    timestamp = message.timestamp
    if timestamp and timestamp.tzinfo is None:
        timestamp = timestamp.replace(tzinfo=timezone.utc)
    return {
        "type": "chat_message",
        "id": message.id,
        "userId": message.user_id,
        "username": message.username,
        "content": message.content,
        "createdAt": timestamp.isoformat() if timestamp else None,
        "mentions": [
            {"userId": m.user_id, "label": m.label, "start": m.start, "end": m.end}
            for m in message.mentions
        ],
    }


def create_chat_message(db: Session, room_id: int, user_id: int, username: str, content: str) -> ChatMessage:
    message = ChatMessage(room_id=room_id, user_id=user_id, username=username, content=content)
    # Resolve IDs on the server. Client supplied mention targets are never trusted.
    users = db.query(User).join(RoomParticipant).filter(RoomParticipant.room_id == room_id).all()
    occupied: list[tuple[int, int]] = []
    for user in sorted(users, key=lambda u: len(u.username), reverse=True):
        pattern = rf"(?<![\w@])@{re.escape(user.username)}(?!\w)"
        for match in re.finditer(pattern, content):
            start, end = match.span()
            if any(start < previous_end and end > previous_start for previous_start, previous_end in occupied):
                continue
            occupied.append((start, end))
            message.mentions.append(ChatMention(user_id=user.id, label=user.username, start=start, end=end))
    db.add(message)
    db.commit()
    db.refresh(message)
    return message


def get_chat_history(db: Session, room_id: int, user_id: int) -> list[dict]:
    participant = db.query(RoomParticipant).filter(
        RoomParticipant.room_id == room_id, RoomParticipant.user_id == user_id,
    ).first()
    if not participant:
        return []
    rows = db.query(ChatMessage).options(selectinload(ChatMessage.mentions)).filter(
        ChatMessage.room_id == room_id,
        ChatMessage.timestamp >= participant.created_at,
    ).order_by(ChatMessage.id.desc()).limit(500).all()
    return [serialize_message(message) for message in reversed(rows)]
