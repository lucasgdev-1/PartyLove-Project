from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.schemas.room import RoomCreate, RoomOut
from app.services import room_service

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