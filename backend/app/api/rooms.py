from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.core.security import decode_access_token
from app.api.deps import bearer_scheme, get_current_user
from app.schemas.room import RoomCreate, RoomJoin, RoomOut
from app.services import room_service
from app.services.room_service import RoomNotFoundError, GuestNotAllowedError
from app.models import User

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
def get_room(code: str, db: Session = Depends(get_db)) -> RoomOut:
    """Retorna os dados de uma sala a partir do seu código."""
    room = room_service.get_room_by_code(db, code)
    if not room:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Sala não encontrada",
        )
    return room


@router.post(
    "/{code}/join",
    response_model=RoomOut,
    status_code=status.HTTP_200_OK,
    summary="Entrar em uma sala",
)
def join_room(
    code: str,
    payload: RoomJoin,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> RoomOut:
    """Entra na sala.

    - Com token (autenticado): entra em QUALQUER sala (pública ou privada).
    - Sem token (convidado): usa guest_name e SÓ entra em salas públicas —
      mesmo tendo o código, sala privada é bloqueada (403).
    """
    user = None
    if credentials is not None:
        decoded = decode_access_token(credentials.credentials)
        if not decoded:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Token inválido ou expirado",
            )
        user = db.query(User).filter(User.id == int(decoded["sub"])).first()
        if not user:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Usuário não encontrado",
            )

    try:
        if user:
            room = room_service.join_room(db, code, user=user)
        else:
            room = room_service.join_room(db, code, guest_name=payload.guest_name)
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
    return room