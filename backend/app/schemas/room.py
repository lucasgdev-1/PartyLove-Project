from datetime import datetime
from typing import Optional, List
from pydantic import BaseModel, Field, ConfigDict


class RoomCreate(BaseModel):
    """Payload para criar uma sala.

    `host_name` é mantido apenas por compatibilidade com versões antigas
    do cliente — o backend IGNORA esse campo: a identidade do anfitrião
    vem do token de autenticação (usuário logado), nunca do nome enviado.
    """

    name: str = Field(..., min_length=1, max_length=100)
    host_name: str = Field(default="", max_length=50)
    is_private: bool = False


class RoomJoin(BaseModel):
    """Payload para entrar numa sala como convidado (sem conta)."""

    guest_name: str = Field(..., min_length=1, max_length=50)


class RoomParticipantOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    username: str
    role: str


class RoomOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    code: str
    name: str
    host_id: int
    is_private: bool
    created_at: datetime
    expires_at: Optional[datetime] = None
    participants: List[RoomParticipantOut] = []


class RoomJoinOut(RoomOut):
    """Resposta ao entrar: credencial de sessão apenas para convidados."""

    guest_token: Optional[str] = None
