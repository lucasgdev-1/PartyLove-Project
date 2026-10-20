from datetime import datetime
from typing import Optional, List, Literal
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
    video_url: Optional[str] = Field(default=None, max_length=500)
    video_title: Optional[str] = Field(default=None, max_length=200)
    # O file_id é validado novamente pelo backend e só é aceito com consentimento explícito.
    google_drive_file_id: Optional[str] = Field(default=None, min_length=1, max_length=255)
    google_drive_consent: bool = False


class RoomVisibilityUpdate(BaseModel):
    visibility: Literal["public", "private", "friends"]


class RoomJoin(BaseModel):
    """Payload para entrar numa sala como convidado (sem conta)."""

    guest_name: str = Field(..., min_length=1, max_length=50)
    invite_token: Optional[str] = Field(default=None, max_length=2048)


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
    media_provider: str = "mp4"
    visibility: str = "public"
    created_at: datetime
    expires_at: Optional[datetime] = None
    participants: List[RoomParticipantOut] = []


class PublicRoomOut(BaseModel):
    """Dados públicos mínimos para descobrir salas que estão online."""

    code: str
    name: str
    host_name: str
    online_count: int
    is_playing: bool = False
    media_title: Optional[str] = None
    media_provider: Optional[Literal["youtube", "mp4", "google_drive", "vimeo"]] = None
    thumbnail_url: Optional[str] = None
    created_at: datetime


class RoomJoinOut(RoomOut):
    """Resposta ao entrar: credencial de sessão apenas para convidados."""

    guest_token: Optional[str] = None
