from datetime import datetime, timedelta, timezone

from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.models import FriendRequest, Friendship, Room, RoomInvite, RoomParticipant, User, UserBlock

ROOM_INVITE_TTL = timedelta(days=7)


class SocialError(Exception):
    def __init__(self, message: str, status_code: int = 409):
        self.message = message
        self.status_code = status_code
        super().__init__(message)


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _is_expired(value: datetime) -> bool:
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value <= _now()


def _pair(first_id: int, second_id: int) -> tuple[int, int]:
    return (first_id, second_id) if first_id < second_id else (second_id, first_id)


def is_blocked(db: Session, first_id: int, second_id: int) -> bool:
    return db.query(UserBlock.id).filter(
        or_(
            (UserBlock.blocker_id == first_id) & (UserBlock.blocked_id == second_id),
            (UserBlock.blocker_id == second_id) & (UserBlock.blocked_id == first_id),
        )
    ).first() is not None


def are_friends(db: Session, first_id: int, second_id: int) -> bool:
    if first_id == second_id:
        return True
    low_id, high_id = _pair(first_id, second_id)
    return db.query(Friendship.id).filter_by(user_low_id=low_id, user_high_id=high_id).first() is not None


def can_access_friends_room(db: Session, user_id: int, host_id: int) -> bool:
    return user_id == host_id or (are_friends(db, user_id, host_id) and not is_blocked(db, user_id, host_id))


def require_friendship(db: Session, first_id: int, second_id: int) -> None:
    if is_blocked(db, first_id, second_id) or not are_friends(db, first_id, second_id):
        raise SocialError("Usuário indisponível para esta ação", 404)


def _account_by_username(db: Session, username: str, *, exclude_id: int | None = None) -> User:
    normalized = username.strip()
    query = db.query(User).filter(User.username == normalized, User.password_hash.is_not(None))
    if exclude_id is not None:
        query = query.filter(User.id != exclude_id)
    user = query.first()
    if user is None:
        raise SocialError("Usuário não encontrado ou indisponível", 404)
    return user


def _public_user(user: User) -> dict:
    return {
        "user_id": user.id,
        "username": user.username,
        "avatar_data": user.avatar_data,
        "created_at": user.created_at,
    }


def list_friends(db: Session, user_id: int) -> list[dict]:
    rows = db.query(Friendship).filter(
        or_(Friendship.user_low_id == user_id, Friendship.user_high_id == user_id)
    ).order_by(Friendship.created_at.desc()).all()
    other_ids = [row.user_high_id if row.user_low_id == user_id else row.user_low_id for row in rows]
    users = db.query(User).filter(User.id.in_(other_ids), User.password_hash.is_not(None)).all() if other_ids else []
    by_id = {user.id: user for user in users}
    results = []
    for row in rows:
        friend_id = row.user_high_id if row.user_low_id == user_id else row.user_low_id
        friend = by_id.get(friend_id)
        if friend:
            results.append({**_public_user(friend), "created_at": row.created_at})
    return results


def list_friend_requests(db: Session, user_id: int) -> dict[str, list[dict]]:
    incoming_rows = db.query(FriendRequest).filter_by(recipient_id=user_id).order_by(FriendRequest.created_at.desc()).all()
    outgoing_rows = db.query(FriendRequest).filter_by(sender_id=user_id).order_by(FriendRequest.created_at.desc()).all()
    account_ids = {row.sender_id for row in incoming_rows} | {row.recipient_id for row in outgoing_rows}
    accounts = db.query(User).filter(User.id.in_(account_ids), User.password_hash.is_not(None)).all() if account_ids else []
    by_id = {account.id: account for account in accounts}
    return {
        "incoming": [dict(_public_user(by_id[row.sender_id]), id=row.id, user_id=row.sender_id, created_at=row.created_at)
                     for row in incoming_rows if row.sender_id in by_id],
        "outgoing": [dict(_public_user(by_id[row.recipient_id]), id=row.id, user_id=row.recipient_id, created_at=row.created_at)
                     for row in outgoing_rows if row.recipient_id in by_id],
    }


def send_friend_request(db: Session, requester: User, username: str) -> dict:
    target = _account_by_username(db, username, exclude_id=requester.id)
    if is_blocked(db, requester.id, target.id):
        raise SocialError("Usuário não encontrado ou indisponível", 404)
    if are_friends(db, requester.id, target.id):
        raise SocialError("Vocês já são amigos")

    incoming = db.query(FriendRequest).filter_by(sender_id=target.id, recipient_id=requester.id).first()
    if incoming:
        low_id, high_id = _pair(requester.id, target.id)
        db.delete(incoming)
        db.add(Friendship(user_low_id=low_id, user_high_id=high_id))
        db.commit()
        return {"status": "accepted", "user": _public_user(target)}

    outgoing = db.query(FriendRequest).filter_by(sender_id=requester.id, recipient_id=target.id).first()
    if outgoing:
        raise SocialError("Já existe uma solicitação pendente")
    outgoing = FriendRequest(sender_id=requester.id, recipient_id=target.id)
    db.add(outgoing)
    db.commit()
    return {"request_id": outgoing.id, "status": "pending"}


def accept_friend_request(db: Session, recipient: User, request_id: int) -> dict:
    request = db.query(FriendRequest).filter_by(id=request_id, recipient_id=recipient.id).first()
    if request is None:
        raise SocialError("Solicitação não encontrada", 404)
    if is_blocked(db, recipient.id, request.sender_id):
        raise SocialError("Usuário indisponível para esta ação", 404)
    sender_id = request.sender_id
    low_id, high_id = _pair(sender_id, request.recipient_id)
    db.delete(request)
    if not are_friends(db, low_id, high_id):
        db.add(Friendship(user_low_id=low_id, user_high_id=high_id))
    db.commit()
    friend = db.query(User).filter_by(id=sender_id).first()
    return {"status": "accepted", "user": _public_user(friend)}


def remove_friend_request(db: Session, user_id: int, request_id: int) -> None:
    request = db.query(FriendRequest).filter(
        FriendRequest.id == request_id,
        or_(FriendRequest.sender_id == user_id, FriendRequest.recipient_id == user_id),
    ).first()
    if request is None:
        raise SocialError("Solicitação não encontrada", 404)
    db.delete(request)
    db.commit()


def remove_friend(db: Session, user_id: int, friend_id: int) -> None:
    low_id, high_id = _pair(user_id, friend_id)
    friendship = db.query(Friendship).filter_by(user_low_id=low_id, user_high_id=high_id).first()
    if friendship is None:
        raise SocialError("Amizade não encontrada", 404)
    db.delete(friendship)
    db.query(RoomInvite).filter(
        RoomInvite.sender_id.in_([user_id, friend_id]),
        RoomInvite.recipient_id.in_([user_id, friend_id]),
        RoomInvite.status == "pending",
    ).update({RoomInvite.status: "revoked"}, synchronize_session=False)
    db.commit()


def list_blocks(db: Session, user_id: int) -> list[dict]:
    rows = db.query(UserBlock).filter_by(blocker_id=user_id).order_by(UserBlock.created_at.desc()).all()
    target_ids = [row.blocked_id for row in rows]
    users = db.query(User).filter(User.id.in_(target_ids), User.password_hash.is_not(None)).all() if target_ids else []
    by_id = {user.id: user for user in users}
    return [dict(_public_user(by_id[row.blocked_id]), blocked_at=row.created_at)
            for row in rows if row.blocked_id in by_id]


def block_user(db: Session, blocker: User, username: str) -> dict:
    target = _account_by_username(db, username, exclude_id=blocker.id)
    existing = db.query(UserBlock).filter_by(blocker_id=blocker.id, blocked_id=target.id).first()
    if existing is None:
        db.add(UserBlock(blocker_id=blocker.id, blocked_id=target.id))
    low_id, high_id = _pair(blocker.id, target.id)
    friendship = db.query(Friendship).filter_by(user_low_id=low_id, user_high_id=high_id).first()
    if friendship:
        db.delete(friendship)
    db.query(FriendRequest).filter(or_(
        (FriendRequest.sender_id == blocker.id) & (FriendRequest.recipient_id == target.id),
        (FriendRequest.sender_id == target.id) & (FriendRequest.recipient_id == blocker.id),
    )).delete(synchronize_session=False)
    db.query(RoomInvite).filter(or_(
        (RoomInvite.sender_id == blocker.id) & (RoomInvite.recipient_id == target.id),
        (RoomInvite.sender_id == target.id) & (RoomInvite.recipient_id == blocker.id),
    )).filter(RoomInvite.status == "pending").update({RoomInvite.status: "revoked"}, synchronize_session=False)
    db.commit()
    return {"status": "blocked", "user": _public_user(target)}


def unblock_user(db: Session, blocker_id: int, blocked_id: int) -> None:
    block = db.query(UserBlock).filter_by(blocker_id=blocker_id, blocked_id=blocked_id).first()
    if block is None:
        raise SocialError("Bloqueio não encontrado", 404)
    db.delete(block)
    db.commit()


def list_room_invites(db: Session, recipient_id: int) -> list[dict]:
    now = _now()
    rows = db.query(RoomInvite).filter_by(recipient_id=recipient_id, status="pending").order_by(RoomInvite.created_at.desc()).all()
    results = []
    for invite in rows:
        if _is_expired(invite.expires_at):
            invite.status = "expired"
            continue
        room = db.query(Room).filter_by(id=invite.room_id).first()
        sender = db.query(User).filter_by(id=invite.sender_id).first()
        if room is None or sender is None or is_blocked(db, recipient_id, sender.id):
            invite.status = "revoked"
            continue
        results.append({
            "id": invite.id,
            "room_code": room.code,
            "room_name": room.name,
            "visibility": room.visibility,
            "inviter": _public_user(sender),
            "created_at": invite.created_at,
            "expires_at": invite.expires_at,
        })
    db.commit()
    return results


def create_room_invite(db: Session, sender: User, room_code: str, recipient_id: int) -> dict:
    room = db.query(Room).filter(Room.code == room_code.strip().upper()).first()
    if room is None:
        raise SocialError("Sala não encontrada", 404)
    if room.host_id != sender.id:
        raise SocialError("Somente o anfitrião pode convidar pessoas", 403)
    membership = db.query(RoomParticipant).filter_by(room_id=room.id, user_id=sender.id, role="host").first()
    if membership is None:
        raise SocialError("Somente o anfitrião pode convidar pessoas", 403)
    recipient = db.query(User).filter_by(id=recipient_id).first()
    if recipient is None or recipient.password_hash is None:
        raise SocialError("Usuário indisponível para esta ação", 404)
    if recipient.id == sender.id:
        raise SocialError("Não é possível convidar sua própria conta")
    require_friendship(db, sender.id, recipient.id)
    participant = db.query(RoomParticipant).filter_by(room_id=room.id, user_id=recipient.id).first()
    if participant:
        raise SocialError("Essa pessoa já participa da sala")

    invite = db.query(RoomInvite).filter_by(room_id=room.id, sender_id=sender.id, recipient_id=recipient.id).first()
    if invite and invite.status == "pending" and not _is_expired(invite.expires_at):
        raise SocialError("Já existe um convite pendente para essa pessoa")
    now = _now()
    if invite is None:
        invite = RoomInvite(room_id=room.id, sender_id=sender.id, recipient_id=recipient.id,
                            status="pending", created_at=now, expires_at=now + ROOM_INVITE_TTL)
        db.add(invite)
    else:
        invite.status = "pending"
        invite.created_at = now
        invite.expires_at = now + ROOM_INVITE_TTL
    db.commit()
    return {"id": invite.id, "status": invite.status, "expires_at": invite.expires_at}


def accept_room_invite(db: Session, recipient: User, invite_id: int) -> dict:
    invite = db.query(RoomInvite).filter_by(id=invite_id, recipient_id=recipient.id, status="pending").first()
    if invite is None:
        raise SocialError("Convite não encontrado ou indisponível", 404)
    if _is_expired(invite.expires_at):
        invite.status = "expired"
        db.commit()
        raise SocialError("Convite expirado", 410)
    if is_blocked(db, recipient.id, invite.sender_id):
        invite.status = "revoked"
        db.commit()
        raise SocialError("Convite não encontrado ou indisponível", 404)
    if are_friends(db, recipient.id, invite.sender_id) is False:
        raise SocialError("Vocês precisam ser amigos para aceitar este convite", 403)
    room = db.query(Room).filter_by(id=invite.room_id).first()
    if room is None:
        invite.status = "revoked"
        db.commit()
        raise SocialError("Convite não encontrado ou indisponível", 404)
    if room.visibility == "friends" and not can_access_friends_room(db, recipient.id, room.host_id):
        raise SocialError("Você ainda não faz parte da lista de amigos do anfitrião. Envie uma solicitação de amizade para entrar nesta sala.", 403)

    # Reuse the established room membership rules and persistence behavior.
    from app.services.room_service import join_room
    from app.services.room_service import ParticipantBlockedError, RoomInviteRequiredError
    try:
        join_room(db, room.code, user=recipient, invite_authorized=True)
    except (ParticipantBlockedError, RoomInviteRequiredError) as exc:
        raise SocialError(str(exc), 403) from exc
    invite.status = "accepted"
    db.commit()
    return {"room_code": room.code, "status": "accepted"}


def dismiss_or_revoke_room_invite(db: Session, user_id: int, invite_id: int) -> dict:
    invite = db.query(RoomInvite).filter_by(id=invite_id, status="pending").first()
    if invite is None:
        raise SocialError("Convite não encontrado", 404)
    if invite.recipient_id == user_id:
        invite.status = "dismissed"
        action = "dismissed"
    elif invite.sender_id == user_id:
        invite.status = "revoked"
        action = "revoked"
    else:
        raise SocialError("Convite não encontrado", 404)
    db.commit()
    return {"status": action}
