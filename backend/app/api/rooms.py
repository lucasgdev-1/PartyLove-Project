from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.core.security import create_guest_room_token, decode_access_token
from app.api.deps import bearer_scheme, get_current_user
from app.schemas.room import RoomCreate, RoomJoin, RoomJoinOut, RoomOut
from app.services import room_service
from app.services.room_service import (
    RoomNotFoundError,
    GuestNotAllowedError,
    GuestNameUnavailableError,
    ParticipantBlockedError,
)
from app.models import RoomParticipant, User

router = APIRouter(prefix="/api/rooms", tags=["rooms"])


@router.post(
    "",
    response_model=RoomOut,
    status_code=status.HTTP_201_CREATED,
    summary="Criar uma nova sala",
)
def create_room(
    payload: RoomCreate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> RoomOut:
    """Cria uma sala.

    OBRIGATÓRIO estar autenticado (token): o anfitrião é o usuário da conta.
    O campo host_name do payload é ignorado — a identidade vem do token,
    então trocar de nome não muda quem é o admin.
    """
    room = room_service.create_room(db, payload, user)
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
    if room.is_private:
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

    - Com token (autenticado): entra em QUALQUER sala (pública ou privada).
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
            room = room_service.join_room(db, code, user=user)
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
    except GuestNotAllowedError:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Convidados só podem entrar em salas públicas",
        )
    except GuestNameUnavailableError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    except ParticipantBlockedError as exc:
        raise HTTPException(status_code=403, detail=str(exc))

    guest_token = create_guest_room_token(user.id, room.code) if credentials is None else None
    return RoomJoinOut.model_validate(room).model_copy(update={"guest_token": guest_token})
