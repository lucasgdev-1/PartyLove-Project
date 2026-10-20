from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
import time
from threading import Lock

from app.api.deps import get_current_user
from app.core.database import get_db
from app.models import User
from app.schemas.social import RoomInviteCreate, UsernamePayload
from app.services import social_service
from app.services.social_service import SocialError

router = APIRouter(prefix="/api/social", tags=["social"])
_presence_seen: dict[int, float] = {}
_presence_lock = Lock()
PRESENCE_TTL_SECONDS = 90


def active_presence_ids() -> set[int]:
    now = time.monotonic()
    with _presence_lock:
        active = {user_id for user_id, seen_at in _presence_seen.items() if now - seen_at < PRESENCE_TTL_SECONDS}
        for user_id in list(_presence_seen):
            if user_id not in active:
                _presence_seen.pop(user_id, None)
        return active


def get_social_user(user: User = Depends(get_current_user)) -> User:
    """Defesa explícita: funcionalidades sociais são exclusivas de contas cadastradas."""
    if not user.password_hash:
        raise HTTPException(status_code=403, detail="Crie uma conta para usar os recursos sociais")
    return user


def _run(action, *args):
    try:
        return action(*args)
    except SocialError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.get("/friends")
def get_friends(db: Session = Depends(get_db), user: User = Depends(get_social_user)) -> dict:
    from app.ws.rooms import manager

    friends = social_service.list_friends(db, user.id)
    online_ids = active_presence_ids() | {
        int(participant["id"].split(":", 1)[1])
        for code in manager.online_room_codes()
        for participant in manager.online_participants(code)
        if isinstance(participant.get("id"), str)
        and participant["id"].startswith("user:")
        and participant["id"].split(":", 1)[1].isdigit()
    }
    return {"friends": [{**friend, "online": friend["user_id"] in online_ids} for friend in friends]}


@router.post("/presence", status_code=status.HTTP_204_NO_CONTENT)
def touch_presence(user: User = Depends(get_social_user)) -> None:
    """Registra atividade recente para mostrar presença entre amigos no app."""
    with _presence_lock:
        _presence_seen[user.id] = time.monotonic()


@router.delete("/presence", status_code=status.HTTP_204_NO_CONTENT)
def clear_presence(user: User = Depends(get_social_user)) -> None:
    with _presence_lock:
        _presence_seen.pop(user.id, None)


@router.delete("/friends/{friend_user_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_friend(friend_user_id: int, db: Session = Depends(get_db), user: User = Depends(get_social_user)) -> None:
    _run(social_service.remove_friend, db, user.id, friend_user_id)


@router.get("/requests")
def get_friend_requests(db: Session = Depends(get_db), user: User = Depends(get_social_user)) -> dict:
    return _run(social_service.list_friend_requests, db, user.id)


@router.post("/requests", status_code=status.HTTP_201_CREATED)
def post_friend_request(payload: UsernamePayload, db: Session = Depends(get_db), user: User = Depends(get_social_user)) -> dict:
    return _run(social_service.send_friend_request, db, user, payload.username)


@router.post("/requests/{request_id}/accept")
def post_accept_friend_request(request_id: int, db: Session = Depends(get_db), user: User = Depends(get_social_user)) -> dict:
    return _run(social_service.accept_friend_request, db, user, request_id)


@router.delete("/requests/{request_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_friend_request(request_id: int, db: Session = Depends(get_db), user: User = Depends(get_social_user)) -> None:
    _run(social_service.remove_friend_request, db, user.id, request_id)


@router.get("/blocks")
def get_blocks(db: Session = Depends(get_db), user: User = Depends(get_social_user)) -> dict:
    return {"blocked": social_service.list_blocks(db, user.id)}


@router.post("/blocks")
def post_block(payload: UsernamePayload, db: Session = Depends(get_db), user: User = Depends(get_social_user)) -> dict:
    return _run(social_service.block_user, db, user, payload.username)


@router.delete("/blocks/{blocked_user_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_block(blocked_user_id: int, db: Session = Depends(get_db), user: User = Depends(get_social_user)) -> None:
    _run(social_service.unblock_user, db, user.id, blocked_user_id)


@router.get("/room-invites")
def get_room_invites(db: Session = Depends(get_db), user: User = Depends(get_social_user)) -> dict:
    return {"incoming": _run(social_service.list_room_invites, db, user.id)}


@router.post("/room-invites", status_code=status.HTTP_201_CREATED)
def post_room_invite(payload: RoomInviteCreate, db: Session = Depends(get_db), user: User = Depends(get_social_user)) -> dict:
    return _run(social_service.create_room_invite, db, user, payload.room_code, payload.recipient_id)


@router.post("/room-invites/{invite_id}/accept")
def post_accept_room_invite(invite_id: int, db: Session = Depends(get_db), user: User = Depends(get_social_user)) -> dict:
    return _run(social_service.accept_room_invite, db, user, invite_id)


@router.delete("/room-invites/{invite_id}")
def delete_room_invite(invite_id: int, db: Session = Depends(get_db), user: User = Depends(get_social_user)) -> dict:
    return _run(social_service.dismiss_or_revoke_room_invite, db, user.id, invite_id)
