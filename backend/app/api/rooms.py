from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.schemas.room import RoomCreate, RoomJoin, RoomOut
from app.services import room_service
from app.services.room_service import RoomNotFoundError

router = APIRouter(prefix="/api/rooms", tags=["rooms"])

@router.post(
    "",
    response_model=RoomOut,
    status_code=status.HTTP_201_CREATED,
    summary="Criar uma nova sala",
)
def create_room(payload: RoomCreate, db: Session = Depends(get_db)) -> RoomOut:
    """Cria uma sala e retorna o código de acesso para compartilhar."""
    room = room_service.create_room(db, payload)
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
def join_room(code: str, payload: RoomJoin, db: Session = Depends(get_db)) -> RoomOut:
    """Adiciona o usuário como participante e retorna a sala atualizada."""
    try:
        room = room_service.join_room(db, code, payload.guest_name)
    except RoomNotFoundError:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Sala não encontrada",
        )
    return room