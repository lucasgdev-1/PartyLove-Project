from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.core.security import create_guest_room_token, create_room_invite_token, decode_access_token, verify_room_invite_token
from app.api.deps import bearer_scheme, get_current_user
from app.schemas.room import PublicRoomOut, RoomCreate, RoomJoin, RoomJoinOut, RoomOut, RoomVisibilityUpdate
from app.services import room_service
from app.services.room_service import (
    RoomNotFoundError,
    GuestNotAllowedError,
    GuestNameUnavailableError,
    ParticipantBlockedError,
    RoomInviteRequiredError,
)
from app.models import GoogleDriveConnection, Room, RoomParticipant, User
from app.ws.rooms import manager
from app.services import google_drive_service
from app.services.social_service import can_access_friends_room

router = APIRouter(prefix="/api/rooms", tags=["rooms"])


@router.get(
    "/public",
    response_model=list[PublicRoomOut],
    summary="Listar salas públicas ao vivo",
)
def list_public_rooms(db: Session = Depends(get_db)) -> list[dict]:
    """Expose only public rooms with at least one currently connected person."""
    active_codes = manager.online_room_codes()
    if not active_codes:
        return []
    rooms = (
        db.query(Room)
        .filter(Room.visibility == "public", Room.code.in_(active_codes))
        .order_by(Room.created_at.desc())
        .limit(100)
        .all()
    )
    results = []
    for room in rooms:
        # Presence is intentionally live-only. Old public room rows remain
        # joinable by code, but do not appear as active sessions on the home page.
        participants = manager.online_participants(room.code)
        online_count = len({item.get("id") for item in participants if item.get("id")})
        if online_count == 0:
            continue

        playback = room.playback_state
        media = playback.media if playback and playback.media_id else None
        thumbnail_url = None
        if media and media.type == "youtube":
            video_id = media.url.rsplit("v=", 1)[-1].split("&", 1)[0]
            if len(video_id) == 11:
                thumbnail_url = f"https://i.ytimg.com/vi/{video_id}/mqdefault.jpg"

        results.append({
            "code": room.code,
            "name": room.name,
            "host_name": room.host.username,
            "online_count": online_count,
            "is_playing": bool(playback and playback.playing),
            "media_title": media.title if media else None,
            "media_provider": media.type if media and media.type in ("youtube", "mp4", "google_drive", "vimeo") else None,
            "thumbnail_url": thumbnail_url,
            "created_at": room.created_at,
        })
    return results


@router.post(
    "",
    response_model=RoomOut,
    status_code=status.HTTP_201_CREATED,
    summary="Criar uma nova sala",
)
async def create_room(
    payload: RoomCreate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> RoomOut:
    """Cria uma sala.

    OBRIGATÓRIO estar autenticado (token): o anfitrião é o usuário da conta.
    O campo host_name do payload é ignorado — a identidade vem do token,
    então trocar de nome não muda quem é o admin.
    """
    drive_file = None
    if payload.google_drive_file_id and payload.video_url:
        raise HTTPException(status_code=422, detail="Escolha apenas um provedor de vídeo para a sala.")
    if payload.google_drive_file_id:
        if not payload.google_drive_consent:
            raise HTTPException(status_code=422, detail="Confirme o consentimento para copiar temporariamente o vídeo selecionado para a sala.")
        google_drive_service.require_integration_config()
        connection = db.query(GoogleDriveConnection).filter_by(user_id=user.id, revoked_at=None).first()
        if connection is None:
            raise HTTPException(status_code=409, detail="Conecte sua conta Google novamente para usar este vídeo.")
        from app.services.google_drive_service import refresh_access_token, fetch_drive_file
        try:
            token = await refresh_access_token(connection)
            drive_file = await fetch_drive_file(payload.google_drive_file_id, token)
        except RuntimeError as exc:
            raise HTTPException(status_code=503, detail="Não foi possível validar o vídeo do Google Drive.") from exc
    elif payload.google_drive_consent:
        raise HTTPException(status_code=422, detail="Selecione um vídeo do Google Drive antes de confirmar o consentimento.")
    try:
        room = room_service.create_room(db, payload, user, drive_file=drive_file)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return room


@router.get(
    "/{code}",
    response_model=RoomOut,
    summary="Buscar sala pelo código",
)
def get_room(
    code: str,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> RoomOut:
    """Retorna os dados de uma sala a partir do seu código."""
    room = room_service.get_room_by_code(db, code)
    if not room:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Sala não encontrada",
        )
    if room.visibility == "friends":
        payload = decode_access_token(credentials.credentials) if credentials else None
        try:
            user_id = int(payload["sub"]) if payload and payload.get("actor") != "guest" else None
        except (KeyError, TypeError, ValueError):
            user_id = None
        user = db.query(User).filter(User.id == user_id).first() if user_id is not None else None
        if not user or not user.password_hash:
            raise HTTPException(status_code=403, detail="Esta sala é exclusiva para amigos. Entre com sua conta e peça ao anfitrião para adicionar você.")
        if not can_access_friends_room(db, user.id, room.host_id):
            raise HTTPException(status_code=403, detail="Você ainda não faz parte da lista de amigos do anfitrião. Envie uma solicitação de amizade para entrar nesta sala.")
    elif room.visibility != "public":
        payload = decode_access_token(credentials.credentials) if credentials else None
        if not payload or payload.get("actor") == "guest":
            raise HTTPException(status_code=403, detail="Acesso restrito aos participantes da sala")
        try:
            user_id = int(payload["sub"])
        except (KeyError, TypeError, ValueError):
            raise HTTPException(status_code=401, detail="Token inválido ou expirado")
        user = db.query(User).filter(User.id == user_id).first()
        if not user or not user.password_hash:
            raise HTTPException(status_code=401, detail="Conta inválida")
        participant = (
            db.query(RoomParticipant)
            .filter(
                RoomParticipant.room_id == room.id,
                RoomParticipant.user_id == user.id,
            )
            .first()
        )
        if participant is None:
            raise HTTPException(status_code=403, detail="Entre na sala para ver seus detalhes")
    return room


@router.patch(
    "/{code}/visibility",
    response_model=RoomOut,
    summary="Alterar a visibilidade da sala",
)
async def update_room_visibility(
    code: str,
    payload: RoomVisibilityUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> RoomOut:
    room = room_service.get_room_by_code(db, code)
    if not room:
        raise HTTPException(status_code=404, detail="Sala não encontrada")
    participant = db.query(RoomParticipant).filter(
        RoomParticipant.room_id == room.id,
        RoomParticipant.user_id == user.id,
    ).first()
    if room.host_id != user.id or participant is None or participant.role != "host":
        raise HTTPException(status_code=403, detail="Somente o anfitrião pode alterar a privacidade")
    room.visibility = payload.visibility
    room.is_private = payload.visibility != "public"
    db.commit()
    db.refresh(room)
    await manager.broadcast_to_room(code.upper(), {
        "type": "room_visibility_updated",
        "visibility": room.visibility,
        "is_private": room.is_private,
    })
    return room


@router.post(
    "/{code}/invite",
    summary="Criar convite para uma sala privada",
)
def create_room_invite(
    code: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, str]:
    room = room_service.get_room_by_code(db, code)
    if not room:
        raise HTTPException(status_code=404, detail="Sala não encontrada")
    participant = db.query(RoomParticipant).filter(
        RoomParticipant.room_id == room.id,
        RoomParticipant.user_id == user.id,
    ).first()
    if room.host_id != user.id or participant is None or participant.role != "host":
        raise HTTPException(status_code=403, detail="Somente o anfitrião pode criar convites")
    if room.visibility != "private":
        raise HTTPException(status_code=409, detail="Convites restritos estão disponíveis apenas para salas privadas")
    return {"invite_token": create_room_invite_token(room.code)}


@router.post(
    "/{code}/join",
    response_model=RoomJoinOut,
    status_code=status.HTTP_200_OK,
    summary="Entrar em uma sala",
)
def join_room(
    code: str,
    payload: RoomJoin,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> RoomJoinOut:
    """Entra na sala.

    - Com token (autenticado): entra em salas públicas, ou privadas com
      participação prévia/convite válido.
    - Sem token (convidado): usa guest_name e SÓ entra em salas públicas —
      mesmo tendo o código, sala privada é bloqueada (403).
    """
    user = None
    if credentials is not None:
        decoded = decode_access_token(credentials.credentials)
        if not decoded or decoded.get("actor") == "guest":
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Token inválido ou expirado",
            )
        try:
            user_id = int(decoded["sub"])
        except (KeyError, TypeError, ValueError):
            raise HTTPException(status_code=401, detail="Token inválido ou expirado")
        user = db.query(User).filter(User.id == user_id).first()
        if not user:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Usuário não encontrado",
            )
        if not user.password_hash:
            raise HTTPException(status_code=401, detail="Conta inválida")

    try:
        if user:
            if payload.invite_token and not verify_room_invite_token(payload.invite_token, code):
                raise HTTPException(status_code=403, detail="Convite inválido ou expirado para esta sala")
            room = room_service.join_room(
                db, code, user=user, invite_authorized=bool(payload.invite_token),
            )
        else:
            guest_username = (payload.guest_name or "Anônimo").strip()[:50]
            if not guest_username:
                raise HTTPException(status_code=422, detail="Informe um nome de convidado")
            room = room_service.join_room(db, code, guest_name=guest_username)
            # Guest creation happens inside join_room; resolve that exact row
            # before issuing its room-scoped session token.
            user = db.query(User).filter(User.username == guest_username).first()
            if user is None or user.password_hash is not None:
                raise HTTPException(
                    status_code=500,
                    detail="Não foi possível criar a sessão de convidado",
                )
    except RoomNotFoundError:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Sala não encontrada",
        )
    except GuestNotAllowedError as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=str(exc),
        )
    except GuestNameUnavailableError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    except ParticipantBlockedError as exc:
        raise HTTPException(status_code=403, detail=str(exc))
    except RoomInviteRequiredError as exc:
        raise HTTPException(status_code=403, detail=str(exc))

    guest_token = create_guest_room_token(user.id, room.code) if credentials is None else None
    return RoomJoinOut.model_validate(room).model_copy(update={"guest_token": guest_token})
