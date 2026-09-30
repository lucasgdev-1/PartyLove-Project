from typing import Optional
from datetime import datetime
from pydantic import BaseModel, Field

class RoomCreate(BaseModel):
    """Payload para criação de uma nova sala."""

    name: str = Field(..., min_length=1, max_length=100, description="Nome da sala")
    host_name: str = Field(..., min_length=1, max_length=50, description="Nome do anfitrião")
    is_private: bool = Field(default=False, description="Se a sala é privada")

class RoomJoin(BaseModel):
    """Payload para entrada de um convidado em uma sala existente."""

    guest_name: str = Field(..., min_length=1, max_length=50, description="Nome do participante")

class RoomParticipantOut(BaseModel):
    """Representação de um participante na resposta."""

    id: int
    username: str
    role: str

    model_config = {"from_attributes": True}

class RoomOut(BaseModel):
    """Resposta de criação/consulta de uma sala."""

    id: int
    code: str
    name: str
    host_id: int
    is_private: bool
    created_at: datetime
    expires_at: Optional[datetime] = None
    participants: list[RoomParticipantOut] = []

    model_config = {"from_attributes": True}