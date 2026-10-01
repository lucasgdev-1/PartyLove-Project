from typing import Dict, Set, Tuple
from fastapi import APIRouter, Depends, WebSocket, WebSocketDisconnect
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.models import User

ws_router = APIRouter()


class ConnectionManager:
    """Gerencia conexões WebSocket ativas, agrupadas por código de sala."""

    def __init__(self) -> None:
        # código da sala -> conjunto de (conexão, nome do usuário)
        self._rooms: Dict[str, Set[Tuple[WebSocket, str]]] = {}

    async def connect(self, room_code: str, websocket: WebSocket, username: str) -> None:
        """Aceita a conexão e registra o cliente na sala.

        Se já existir outra conexão com o mesmo nome (ex.: recarregamento de
        página ou conexão duplicada), a antiga é descartada — evita "usuários
        fantasma" e mensagens órfãs após um F5.
        """
        await websocket.accept()
        room = self._rooms.setdefault(room_code, set())
        for conn, name in list(room):
            if name == username:
                room.discard((conn, name))
        room.add((websocket, username))

    def disconnect(self, room_code: str, websocket: WebSocket) -> str | None:
        """Remove o cliente da sala e devolve o nome dele (ou None se não estava)."""
        room = self._rooms.get(room_code)
        if not room:
            return None
        for conn, username in list(room):
            if conn is websocket:
                room.discard((conn, username))
                return username
        return None

    async def send_json(self, websocket: WebSocket, payload: dict) -> None:
        await websocket.send_json(payload)

    async def broadcast_to_room(
        self,
        room_code: str,
        payload: dict,
        exclude: WebSocket | None = None,
    ) -> None:
        """Envia a mesma mensagem para todos da sala, exceto `exclude` (se informado)."""
        room = self._rooms.get(room_code)
        if not room:
            return
        for conn, _ in list(room):
            if exclude is not None and conn is exclude:
                continue
            try:
                await conn.send_json(payload)
            except Exception:
                # Conexão morreu no meio do envio: remove sem quebrar o broadcast
                room.discard((conn, _))

    def online_usernames(self, room_code: str) -> list[str]:
        """Retorna a lista de nomes atualmente conectados na sala."""
        room = self._rooms.get(room_code)
        if not room:
            return []
        return [username for _, username in room]


# Instância única compartilhada por toda a aplicação
manager = ConnectionManager()

# Tipos de evento que um CONVIDADO NÃO pode enviar (controle de reprodução e chat)
GUEST_FORBIDDEN_TYPES = {
    "player_play",
    "player_pause",
    "player_seek",
    "player_sync",
    "chat_message",
}


@ws_router.websocket("/ws/rooms/{code}")
async def ws_room(
    websocket: WebSocket,
    code: str,
    username: str = "Anônimo",
    db: Session = Depends(get_db),
) -> None:
    """Endpoint WebSocket de uma sala.

    - `username` vem como query param (?username=...).
    - Um usuário é considerado CONVIDADO quando o nome não corresponde a
      nenhuma conta cadastrada no banco.
    - Convidados PODEM receber tudo (assistem e sentem play/pause dos outros),
      mas NÃO podem ENVIAR eventos de controle de reprodução nem chat.
    """
    # Detecta se é convidado: não existe conta com esse nome de usuário
    is_guest = True
    try:
        user = db.query(User).filter(User.username == username).first()
        if user is not None:
            is_guest = False
    except Exception:
        is_guest = True

    await manager.connect(code, websocket, username)

    try:
        while True:
            data = await websocket.receive_json()
            if not isinstance(data, dict):
                continue

            msg_type = data.get("type")

            # ── Regra do convidado (defesa no servidor) ──────────────
            # Convidado não controla a reprodução nem envia chat.
            # Ele apenas RECEBE o que os outros fazem.
            if is_guest and msg_type in GUEST_FORBIDDEN_TYPES:
                continue

            # Repassa para os demais conectados na sala (exceto o remetente)
            await manager.broadcast_to_room(code, data, exclude=websocket)

    except WebSocketDisconnect:
        name = manager.disconnect(code, websocket)
        if name:
            await manager.broadcast_to_room(
                code,
                {"type": "chat_system", "username": name, "content": f"{name} saiu da sala"},
            )
    except Exception:
        manager.disconnect(code, websocket)