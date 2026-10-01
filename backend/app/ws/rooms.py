from datetime import datetime, timezone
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

# Eventos de CONTROLE que o convidado NÃO pode enviar (play/pause/seek e chat).
# `player_sync` (heartbeat de posição) fica DE FORA: ele não controla nada e
# mantém o estado da sala atualizado mesmo quando o anfitrião está fora.
GUEST_FORBIDDEN_TYPES = {
    "player_play",
    "player_pause",
    "player_seek",
    "chat_message",
}

# ── Estado de reprodução por sala (em memória) ─────────────────
# code -> {"position": float, "playing": bool, "updated_at": datetime}
_playback_state: Dict[str, dict] = {}

# Tolerância do anti-puxão: eventos com posição MAIS ATRÁS que isso (em relação
# ao estado recente do grupo) são ajustados para a posição atual antes de repassar.
CLAMP_TOLERANCE_SECONDS = 1.5
# Janela em que o estado é considerado "recente" (alguém tocando agora).
FRESH_STATE_SECONDS = 5.0


def _get_playback(room_code: str) -> dict:
    """Retorna o estado de reprodução atual da sala (posição e playing)."""
    entry = _playback_state.get(room_code)
    if not entry:
        return {"position": 0, "playing": False}
    return {"position": entry["position"], "playing": entry["playing"]}


def _update_playback(room_code: str, msg_type: str, data: dict) -> None:
    """Atualiza o estado de reprodução da sala conforme o evento recebido."""
    position = float(data.get("position") or 0)

    if msg_type == "player_play":
        playing = True
    elif msg_type == "player_pause":
        playing = False
    elif msg_type == "player_seek":
        # Seek não muda play/pause — preserva o estado atual
        current = _get_playback(room_code)
        playing = current["playing"]
    else:  # player_sync (heartbeat)
        playing = bool(data.get("playing", True))

    _playback_state[room_code] = {
        "position": position,
        "playing": playing,
        "updated_at": datetime.now(timezone.utc),
    }


def _clamp_stale_position(room_code: str, data: dict) -> dict:
    """ANTI-PUXÃO-PARA-TRÁS.

    Se um cliente enviar play/heartbeat com posição bem ATRÁS do estado atual
    (e esse estado for recente = alguém tocando agora), ajusta a posição para
    a posição atual do grupo. Assim, um cliente que recarregou (F5) com uma
    posição velha NÃO consegue arrastar os outros de volta.
    """
    current = _playback_state.get(room_code)
    if not current:
        return data

    age = (datetime.now(timezone.utc) - current["updated_at"]).total_seconds()
    if age > FRESH_STATE_SECONDS:
        return data

    try:
        sent_pos = float(data.get("position") or 0)
    except (TypeError, ValueError):
        return data

    current_pos = current["position"]
    if current_pos - sent_pos > CLAMP_TOLERANCE_SECONDS:
        # Cliente está bem atrás do grupo → usa a posição atual do grupo
        data = dict(data)
        data["position"] = current_pos

    return data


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
    - Convidados PODEM receber tudo (assistem e sentem play/pause dos outros)
      e PODEM enviar `player_sync` (heartbeat de posição) — que mantém o
      estado da sala atualizado e NÃO é repassado aos outros. Convidados NÃO
      podem enviar CONTROLE (play/pause/seek) nem chat.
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

    # ── Presença + estado de reprodução para o novo cliente ────
    online = manager.online_usernames(code)
    await manager.send_json(
        websocket,
        {
            "type": "room_state",
            "online": online,
            "playback": _get_playback(code),
        },
    )

    # ── Presença: avisa os demais que alguém entrou ────────────
    await manager.broadcast_to_room(
        code,
        {"type": "user_joined", "username": username, "online": online},
        exclude=websocket,
    )

    # ── Chat: mensagem de sistema "entrou na sala" para os demais ──
    await manager.broadcast_to_room(
        code,
        {
            "type": "chat_system",
            "username": username,
            "content": f"{username} entrou na sala",
        },
        exclude=websocket,
    )

    try:
        while True:
            data = await websocket.receive_json()
            if not isinstance(data, dict):
                continue

            msg_type = data.get("type")

            # ── Regra do convidado (defesa no servidor) ──────────────
            if is_guest and msg_type in GUEST_FORBIDDEN_TYPES:
                continue

            # ── Mensagem de chat: enriquece com o remetente ──────────
            # O cliente envia só {type, content}. O servidor adiciona o
            # username (e createdAt) para que QUEM RECEBE consiga renderizar
            # a mensagem sem quebrar (sem isso, o ChatPanel recebe username
            # undefined e a tela fica em branco).
            if msg_type == "chat_message":
                data = dict(data)
                data["username"] = username
                data.setdefault("createdAt", datetime.now(timezone.utc).isoformat())

            # ── Atualiza o estado de reprodução (com anti-puxão) ─────
            if msg_type in ("player_play", "player_pause", "player_seek", "player_sync"):
                # Play e heartbeat NÃO podem puxar o grupo para trás.
                # Seek não passa por isso (busca para trás é intencional).
                if msg_type in ("player_play", "player_sync"):
                    data = _clamp_stale_position(code, data)
                _update_playback(code, msg_type, data)

            # ── Repasse para os demais ───────────────────────────────
            # O player_sync de CONVIDADO atualiza o estado mas NÃO é
            # repassado aos outros (não pode puxar ninguém).
            if is_guest and msg_type == "player_sync":
                continue

            await manager.broadcast_to_room(code, data, exclude=websocket)

    except WebSocketDisconnect:
        name = manager.disconnect(code, websocket)
        if name:
            online = manager.online_usernames(code)
            await manager.broadcast_to_room(
                code,
                {"type": "user_left", "username": name, "online": online},
            )
            await manager.broadcast_to_room(
                code,
                {"type": "chat_system", "username": name, "content": f"{name} saiu da sala"},
            )
    except Exception:
        manager.disconnect(code, websocket)