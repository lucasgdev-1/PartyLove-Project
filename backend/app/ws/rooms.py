import asyncio
import logging
import math
import time
from uuid import uuid4
from datetime import datetime, timedelta, timezone
from typing import Dict, Set, Tuple
from fastapi import APIRouter, Depends, HTTPException, WebSocket, WebSocketDisconnect
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.core.config import settings
from app.models import DriveMediaImport, GoogleDriveConnection, Media, PlaybackState, QueueVote, Room, RoomGovernance, RoomParticipant, User
from app.core.security import decode_access_token
from app.services.chat_service import create_chat_message, get_chat_history, serialize_message
from app.services import google_drive_service
from app.services.moderation_service import get_blocked_participants, get_restriction, set_restriction
from app.services.media_url import normalize_media_url

ws_router = APIRouter()
logger = logging.getLogger(__name__)

# Janela de "graça" para reconexão (F5, HMR, StrictMode no dev):
# se o MESMO usuário reconectar dentro deste tempo, a troca de socket é
# SILENCIOSA — nenhum "saiu"/"entrou" duplicado é emitido no chat dos outros.
LEAVE_GRACE_SECONDS = 15.0


class ConnectionManager:
    """Gerencia conexões WebSocket ativas, agrupadas por código de sala."""

    def __init__(self) -> None:
        # Cada identidade de sessão mantém o nome canônico usado na interface.
        self._rooms: Dict[str, Set[Tuple[WebSocket, str, str]]] = {}
        # (código, identidade) -> tarefa pendente do broadcast de "saiu da sala"
        self._leave_tasks: Dict[Tuple[str, str], asyncio.Task] = {}
        # pares (código, identidade) cuja presença já foi anunciada aos demais
        self._announced: Set[Tuple[str, str]] = set()
        self._participants: Dict[Tuple[str, str], dict] = {}
        self._reaction_times: Dict[Tuple[str, str], float] = {}

    async def connect(
        self,
        room_code: str,
        websocket: WebSocket,
        username: str,
        identity_id: str | None = None,
        participant: dict | None = None,
    ) -> bool:
        """Aceita a conexão e registra o cliente na sala.

        Se já existir outra conexão com o mesmo nome (recarregamento de página,
        HMR ou StrictMode no dev), a antiga é descartada e a troca é SILENCIOSA:
        retorna False para o handler NÃO anunciar "entrou" de novo.

        Retorna True apenas quando é uma presença NOVA (deve anunciar "entrou").
        """
        await websocket.accept()
        room = self._rooms.setdefault(room_code, set())
        identity = identity_id or username
        for conn, name, connected_identity in list(room):
            if connected_identity == identity:
                room.discard((conn, name, connected_identity))
                try:
                    # A page refresh replaces the socket identity. Close the
                    # old connection too, or its still-running receive loop
                    # can publish stale playback after the replacement joined.
                    await conn.close(code=4001, reason="Sessão substituída por uma reconexão")
                except Exception:
                    pass
        room.add((websocket, username, identity))
        if participant:
            self._participants[(room_code, identity)] = participant

        key = (room_code, identity)

        # Usuário reconectou antes da janela expirar → cancela o "saiu" pendente
        task = self._leave_tasks.pop(key, None)
        if task is not None and not task.done():
            task.cancel()

        if key in self._announced:
            # Já estava presente (reconexão rápida) → troca silenciosa
            return False

        self._announced.add(key)
        return True

    def disconnect(self, room_code: str, websocket: WebSocket) -> tuple[str, str] | None:
        """Remove a conexão e devolve (nome, identidade), se ela estava na sala."""
        room = self._rooms.get(room_code)
        if not room:
            return None
        for conn, username, identity in list(room):
            if conn is websocket:
                room.discard((conn, username, identity))
                self._participants.pop((room_code, identity), None)
                if not any(active_identity == identity for _, _, active_identity in room):
                    self._reaction_times.pop((room_code, identity), None)
                return username, identity
        return None

    def schedule_leave(
        self, room_code: str, username: str, identity_id: str | None = None
    ) -> None:
        """Agenda o broadcast de "saiu da sala" APÓS a janela de graça.

        Se o usuário reconectar dentro da janela (F5/HMR/StrictMode), a tarefa
        é cancelada pelo connect() e nenhum "saiu"/"entrou" duplicado é emitido.
        Se ainda houver outra conexão ativa com o mesmo nome, não agenda saída.
        """
        identity = identity_id or username
        key = (room_code, identity)

        room = self._rooms.get(room_code)
        if room and any(
            connected_identity == identity
            for _, _, connected_identity in room
        ):
            return  # ainda tem conexão ativa com esse nome (ex.: 2 abas)

        # Não duplica tarefa pendente
        existing = self._leave_tasks.get(key)
        if existing is not None and not existing.done():
            return

        async def _announce_later() -> None:
            try:
                await asyncio.sleep(LEAVE_GRACE_SECONDS)
            except asyncio.CancelledError:
                return  # reconectou dentro da janela: não anuncia nada

            # Defesa: se a presença foi reanunciada enquanto isso, aborta
            if key not in self._announced:
                self._leave_tasks.pop(key, None)
                return

            self._announced.discard(key)
            self._leave_tasks.pop(key, None)

            online = self.online_usernames(room_code)
            await self.broadcast_to_room(
                room_code,
                {"type": "user_left", "username": username, "online": online},
            )
            await self.broadcast_to_room(
                room_code,
                {"type": "chat_system", "username": username, "content": f"{username} saiu da sala"},
            )

        self._leave_tasks[key] = asyncio.create_task(_announce_later())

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
        for conn, username, identity in list(room):
            if exclude is not None and conn is exclude:
                continue
            try:
                await conn.send_json(payload)
            except Exception:
                # Conexão morreu no meio do envio: remove sem quebrar o broadcast
                room.discard((conn, username, identity))
                self._participants.pop((room_code, identity), None)

    def online_usernames(self, room_code: str) -> list[str]:
        """Retorna a lista de nomes atualmente conectados na sala."""
        room = self._rooms.get(room_code)
        if not room:
            return []
        return [username for _, username, _ in room]

    def is_current_connection(self, room_code: str, websocket: WebSocket, identity: str) -> bool:
        room = self._rooms.get(room_code, set())
        return any(conn is websocket and connected_identity == identity for conn, _, connected_identity in room)

    def online_participants(self, room_code: str) -> list[dict]:
        return [
            self._participants[(room_code, identity)]
            for _, _, identity in self._rooms.get(room_code, set())
            if (room_code, identity) in self._participants
        ]

    def online_room_codes(self) -> list[str]:
        """Room codes with at least one active WebSocket identity."""
        return [code for code, sockets in self._rooms.items() if sockets]

    async def disconnect_identity(self, room_code: str, identity: str, reason: str) -> str | None:
        room = self._rooms.get(room_code, set())
        removed_name = None
        for connection, name, active_identity in list(room):
            if active_identity != identity:
                continue
            removed_name = name
            room.discard((connection, name, active_identity))
            try:
                await connection.close(code=4403, reason=reason)
            except Exception:
                pass
        if removed_name is not None:
            self._participants.pop((room_code, identity), None)
            self._reaction_times.pop((room_code, identity), None)
            self._announced.discard((room_code, identity))
            task = self._leave_tasks.pop((room_code, identity), None)
            if task is not None and not task.done():
                task.cancel()
        return removed_name


# Instância única compartilhada por toda a aplicação
manager = ConnectionManager()

# Eventos de controle e texto são reservados a participantes com conta.
GUEST_FORBIDDEN_TYPES = {
    "player_play",
    "player_pause",
    "player_seek",
    "chat_message",
    "chat_typing",
}
CLIENT_EVENT_TYPES = GUEST_FORBIDDEN_TYPES | {"player_sync", "emoji_reaction"}
GUEST_FORBIDDEN_TYPES |= {"queue_add", "queue_remove", "queue_start_next"}
GUEST_FORBIDDEN_TYPES |= {"queue_autoadvance_start", "queue_autoadvance_cancel"}
CLIENT_EVENT_TYPES |= {"queue_add", "queue_vote", "queue_remove", "queue_start_next", "queue_autoadvance_start", "queue_autoadvance_cancel"}
ADMIN_EVENT_TYPES = {"admin_transfer", "admin_remove", "admin_unblock", "admin_mute_chat", "admin_unmute_chat"}
CLIENT_EVENT_TYPES |= ADMIN_EVENT_TYPES
ALLOWED_REACTIONS = {"😂", "❤️", "🔥", "👏", "😮", "😢"}
REACTION_COOLDOWN_SECONDS = 0.8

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
    elapsed = (datetime.now(timezone.utc) - entry["updated_at"]).total_seconds()
    position = entry["position"] + max(0, elapsed) if entry["playing"] else entry["position"]
    return {
        "position": position,
        "playing": entry["playing"],
        "username": entry.get("username"),
        "role": entry.get("role"),
    }


def _serialize_media(media: Media, vote_count: int = 0) -> dict:
    return {
        "id": media.id,
        # Do not expose a Drive source ID, signed storage URL, or private object key.
        "url": None if media.type == "google_drive" else media.url,
        "type": media.type,
        "videoId": media.url.rsplit("v=", 1)[-1] if media.type == "youtube" else None,
        "title": media.title or media.url,
        "addedAt": media.added_at.isoformat() if media.added_at else None,
        "addedBy": media.added_by,
        "votes": vote_count,
    }


def _queue_snapshot(db: Session, room: Room) -> dict:
    playback = db.query(PlaybackState).filter(PlaybackState.room_id == room.id).first()
    current = db.query(Media).filter(
        Media.id == playback.media_id, Media.room_id == room.id,
    ).first() if playback and playback.media_id else None
    queued = db.query(Media).filter(
        Media.room_id == room.id,
        Media.id != (playback.media_id if playback and playback.media_id else -1),
    ).order_by(Media.added_at.asc(), Media.id.asc()).all()
    vote_counts: dict[int, int] = {}
    if queued:
        rows = db.query(QueueVote.media_id).filter(
            QueueVote.room_id == room.id,
            QueueVote.media_id.in_([item.id for item in queued]),
        ).all()
        for (media_id,) in rows:
            vote_counts[media_id] = vote_counts.get(media_id, 0) + 1
    ordered = sorted(queued, key=lambda item: (-vote_counts.get(item.id, 0), item.added_at, item.id))
    return {
        "type": "queue_state",
        "current": _serialize_media(current) if current else None,
        "items": [_serialize_media(item, vote_counts.get(item.id, 0)) for item in ordered],
    }


def _restore_playback(db: Session, room: Room) -> None:
    """Recover the persisted playhead after a backend restart."""
    if room.code in _playback_state:
        return
    playback = db.query(PlaybackState).filter(PlaybackState.room_id == room.id).first()
    if playback is None:
        return
    updated_at = playback.updated_at or datetime.now(timezone.utc)
    if updated_at.tzinfo is None:
        updated_at = updated_at.replace(tzinfo=timezone.utc)
    _playback_state[room.code] = {
        "position": max(0.0, float(playback.position or 0.0)),
        "playing": bool(playback.playing),
        "updated_at": updated_at,
        "username": None,
        "role": None,
        "controller_id": None,
    }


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
        "username": data.get("username"),
        "role": data.get("role"),
        "controller_id": data.get("controller_id"),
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

    # Compare against the server-projected playhead, not the last heartbeat's
    # stored position. Otherwise every accepted host heartbeat can reset the
    # running clock by up to the heartbeat interval and leave viewers behind.
    current_pos = _get_playback(room_code)["position"]
    # Ordinary controller heartbeats arrive every two seconds; allowing a
    # 1.5s regression on each one visibly drifts viewers behind the host.
    # Tighten only active playback heartbeats. Explicit seeks still bypass this
    # function, so intentional backward jumps remain available.
    tolerance = 0.35 if data.get("type") == "player_sync" and current["playing"] else CLAMP_TOLERANCE_SECONDS
    if current_pos - sent_pos > tolerance:
        # Cliente está bem atrás do grupo → usa a posição atual do grupo
        data = dict(data)
        data["position"] = current_pos

    return data


async def _close_for_access_denied(websocket: WebSocket, reason: str) -> None:
    """Tell the browser to stop reconnecting when this session lost room access."""
    await websocket.accept()
    await websocket.send_json({"type": "room_access_revoked", "reason": reason})
    await websocket.close(code=4403, reason=reason)


@ws_router.websocket("/ws/rooms/{code}")
async def ws_room(
    websocket: WebSocket,
    code: str,
    token: str = "",
    db: Session = Depends(get_db),
) -> None:
    """Endpoint WebSocket de uma sala.

    - `token` é uma credencial assinada: da conta ou limitada à sessão/sala.
    - O nome exibido e a função vêm do banco, nunca dos parâmetros enviados.
    - Convidados recebem reprodução e chat; play/pause/seek e mensagens são
      exclusivos de participantes autenticados. Heartbeats de convidados são
      ignorados para não alterar o estado oficial da sala.
    """
    payload = decode_access_token(token) if token else None
    if not payload:
        await websocket.close(code=4401, reason="Credencial inválida ou expirada")
        return

    try:
        user_id = int(payload["sub"])
    except Exception:
        await websocket.close(code=4401, reason="Credencial inválida")
        return

    user = db.query(User).filter(User.id == user_id).first()
    if user is None:
        await websocket.close(code=4401, reason="Participante não encontrado")
        return

    room = db.query(Room).filter(Room.code == code.upper()).first()
    if room is None:
        await websocket.close(code=4404, reason="Sala não encontrada")
        return

    membership = (
        db.query(RoomParticipant)
        .filter(RoomParticipant.room_id == room.id, RoomParticipant.user_id == user.id)
        .first()
    )
    if room.visibility == "friends":
        from app.services.social_service import can_access_friends_room
        if user.password_hash is None:
            await _close_for_access_denied(websocket, "Esta sala é exclusiva para amigos. Entre com sua conta e peça ao anfitrião para adicionar você.")
            return
        if not can_access_friends_room(db, user.id, room.host_id):
            await _close_for_access_denied(websocket, "Você ainda não faz parte da lista de amigos do anfitrião. Envie uma solicitação de amizade para entrar nesta sala.")
            return
    if membership is None:
        await _close_for_access_denied(websocket, "Você não tem mais acesso a esta sala.")
        return

    is_guest = user.password_hash is None
    is_guest_ticket = payload.get("actor") == "guest"
    if is_guest:
        if (
            not is_guest_ticket
            or payload.get("room") != room.code
            or not isinstance(payload.get("jti"), str)
        ):
            await websocket.close(code=4401, reason="Credencial de convidado inválida")
            return
    elif is_guest_ticket or payload.get("actor") not in (None, "user"):
        await websocket.close(code=4401, reason="Credencial de convidado inválida")
        return

    username = user.username
    identity_id = (
        f"guest:{payload['jti']}" if is_guest else f"user:{user.id}"
    )
    participant = {
        "id": identity_id,
        "userId": user.id,
        "username": username,
        "role": membership.role,
        "is_guest": is_guest,
    }

    session_id = payload.get("jti") if is_guest else None
    restriction = get_restriction(db, room.id, user_id=user.id) if not is_guest else get_restriction(db, room.id, session_id=session_id)
    if restriction and restriction.is_blocked:
        await _close_for_access_denied(websocket, "Você foi removido desta sala pelo anfitrião.")
        return
    participant["chat_muted"] = bool(restriction and restriction.chat_muted)

    # connect() retorna True apenas para presença NOVA (anunciar "entrou")
    announce_join = await manager.connect(code, websocket, username, identity_id, participant)
    _restore_playback(db, room)

    # ── Presença + estado de reprodução para o novo cliente ────
    online = manager.online_usernames(code)
    await manager.send_json(
        websocket,
        {
            "type": "room_state",
            "online": online,
            "playback": _get_playback(code),
            "participant": participant,
            "participants": manager.online_participants(code),
            "blockedParticipants": get_blocked_participants(db, room.id),
            "queue": _queue_snapshot(db, room),
        },
    )
    try:
        history = get_chat_history(db, room.id, user.id)
    except Exception:
        db.rollback()
        history = []
        await manager.send_json(websocket, {
            "type": "chat_error", "message": "Não foi possível carregar o histórico. Reconecte para tentar novamente.",
        })
    await manager.send_json(websocket, {"type": "chat_history", "messages": history})
    await manager.broadcast_to_room(code, {
        "type": "participants_updated", "online": online,
        "participants": manager.online_participants(code),
    }, exclude=websocket)

    # ── Presença e chat: anuncia "entrou na sala" SÓ p/ presença nova ──
    # Reconexões rápidas (F5/HMR/StrictMode) trocam de socket de forma
    # silenciosa, sem duplicar "saiu"/"entrou" no chat dos outros.
    if announce_join:
        await manager.broadcast_to_room(
            code,
            {"type": "user_joined", "username": username, "online": online},
            exclude=websocket,
        )
        await manager.broadcast_to_room(
            code,
            {
                "type": "chat_system",
                "username": username,
                "content": f"{username} entrou na sala",
            },
            exclude=websocket,
        )

    last_typing = 0.0
    try:
        while True:
            data = await websocket.receive_json()
            if not manager.is_current_connection(code, websocket, identity_id):
                break
            if not isinstance(data, dict):
                continue

            msg_type = data.get("type")

            # Clients can send only these commands; identity and time are
            # supplied by the server below.
            if msg_type not in CLIENT_EVENT_TYPES:
                continue

            # ── Regra do convidado (defesa no servidor) ──────────────
            if is_guest and msg_type in GUEST_FORBIDDEN_TYPES:
                continue

            if msg_type in ADMIN_EVENT_TYPES:
                fresh_room = db.query(Room).filter(Room.id == room.id).populate_existing().first()
                fresh_membership = db.query(RoomParticipant).filter(
                    RoomParticipant.room_id == room.id,
                    RoomParticipant.user_id == user.id,
                ).populate_existing().first()
                if is_guest or not fresh_room or fresh_room.host_id != user.id or not fresh_membership or fresh_membership.role != "host":
                    await manager.send_json(websocket, {"type": "admin_error", "message": "Somente o anfitrião atual pode administrar a sala."})
                    continue

                target_id = data.get("targetId")
                target = None
                if isinstance(target_id, str) and msg_type == "admin_unblock":
                    if target_id.startswith("user:") and target_id[5:].isdigit():
                        target_user_id = int(target_id[5:])
                        restriction = get_restriction(db, room.id, user_id=target_user_id)
                    elif target_id.startswith("guest:"):
                        target_user_id = None
                        target_session_id = target_id[6:]
                        restriction = get_restriction(db, room.id, session_id=target_session_id)
                    else:
                        restriction = None
                    if restriction and restriction.is_blocked:
                        target = {
                            "id": target_id,
                            "userId": restriction.target_user_id,
                            "username": restriction.target_username or "Participante",
                            "is_guest": restriction.target_user_id is None,
                        }
                else:
                    target = next((p for p in manager.online_participants(code) if p.get("id") == target_id), None)
                if not isinstance(target_id, str) or target is None or target_id == identity_id:
                    await manager.send_json(websocket, {"type": "admin_error", "message": "Essa pessoa não está mais online na sala."})
                    continue

                target_user_id = target.get("userId") if not target.get("is_guest") else None
                target_session_id = target_id.removeprefix("guest:") if target.get("is_guest") else None
                if msg_type == "admin_unblock":
                    set_restriction(
                        db, room.id, user.id, user_id=target_user_id,
                        session_id=target_session_id, username=target["username"],
                        blocked=False, chat_muted=False,
                    )
                    db.commit()
                    notice = f"{username} desbloqueou {target['username']} para voltar à sala"
                elif msg_type == "admin_transfer":
                    if target_user_id is None:
                        await manager.send_json(websocket, {"type": "admin_error", "message": "A coroa só pode ser transferida para uma pessoa com conta."})
                        continue
                    target_member = db.query(RoomParticipant).filter(
                        RoomParticipant.room_id == room.id,
                        RoomParticipant.user_id == target_user_id,
                    ).populate_existing().first()
                    target_user = db.query(User).filter(User.id == target_user_id).first()
                    if not target_member or not target_user or not target_user.password_hash:
                        await manager.send_json(websocket, {"type": "admin_error", "message": "A pessoa escolhida não pode ser anfitriã."})
                        continue
                    governance = db.query(RoomGovernance).filter(RoomGovernance.room_id == room.id).first()
                    if governance is None:
                        governance = RoomGovernance(
                            room_id=room.id, creator_user_id=fresh_room.host_id,
                            host_user_id=fresh_room.host_id,
                        )
                        db.add(governance)
                    governance.host_user_id = target_user_id
                    fresh_room.host_id = target_user_id
                    fresh_membership.role = "guest"
                    target_member.role = "host"
                    db.commit()
                    for person in manager.online_participants(code):
                        person["role"] = "host" if person.get("userId") == target_user_id else ("guest" if person.get("role") == "host" else person.get("role", "guest"))
                    notice = f"{username} transferiu a coroa para {target['username']}"
                    await manager.broadcast_to_room(code, {"type": "admin_updated", "admin_username": target["username"], "host_id": target_user_id})
                elif msg_type == "admin_remove":
                    set_restriction(
                        db, room.id, user.id, user_id=target_user_id,
                        session_id=target_session_id, username=target["username"], blocked=True,
                    )
                    if target_user_id is not None:
                        db.query(RoomParticipant).filter(
                            RoomParticipant.room_id == room.id,
                            RoomParticipant.user_id == target_user_id,
                        ).delete(synchronize_session=False)
                    db.commit()
                    await manager.disconnect_identity(code, target_id, "Você foi removido desta sala pelo anfitrião")
                    notice = f"{target['username']} foi removido da sala por {username}"
                else:
                    if target_user_id is None:
                        await manager.send_json(websocket, {"type": "admin_error", "message": "Convidados não enviam mensagens no chat."})
                        continue
                    muted = msg_type == "admin_mute_chat"
                    set_restriction(db, room.id, user.id, user_id=target_user_id, chat_muted=muted)
                    db.commit()
                    target["chat_muted"] = muted
                    notice = f"{target['username']} foi silenciado no chat" if muted else f"{username} retirou o silêncio de {target['username']}"

                await manager.broadcast_to_room(code, {
                    "type": "participants_updated", "online": manager.online_usernames(code),
                    "participants": manager.online_participants(code),
                    "blockedParticipants": get_blocked_participants(db, room.id),
                })
                await manager.broadcast_to_room(code, {
                    "type": "chat_system", "username": username, "content": notice,
                })
                continue

            if msg_type == "emoji_reaction":
                emoji = data.get("emoji")
                if not isinstance(emoji, str) or emoji not in ALLOWED_REACTIONS:
                    continue
                now = time.monotonic()
                reaction_key = (code, identity_id)
                last_reaction = manager._reaction_times.get(reaction_key)
                if last_reaction is not None and now - last_reaction < REACTION_COOLDOWN_SECONDS:
                    continue
                manager._reaction_times[reaction_key] = now
                await manager.broadcast_to_room(code, {
                    "type": "emoji_reaction",
                    "id": str(uuid4()),
                    "emoji": emoji,
                    "username": username,
                })
                continue

            if msg_type in {"queue_add", "queue_vote", "queue_remove", "queue_start_next"}:
                if msg_type in {"queue_remove", "queue_start_next"}:
                    fresh_room = db.query(Room).filter(Room.id == room.id).populate_existing().first()
                    fresh_membership = db.query(RoomParticipant).filter(
                        RoomParticipant.room_id == room.id,
                        RoomParticipant.user_id == user.id,
                    ).populate_existing().first()
                    if is_guest or not fresh_room or fresh_room.host_id != user.id or not fresh_membership or fresh_membership.role != "host":
                        await manager.send_json(websocket, {
                            "type": "queue_error",
                            "message": "Somente o anfitrião atual pode alterar a fila.",
                        })
                        continue

                media_id = data.get("mediaId")
                if msg_type == "queue_add":
                    if room.media_provider == "google_drive":
                        file_id = data.get("fileId")
                        if data.get("googleDriveConsent") is not True:
                            await manager.send_json(websocket, {
                                "type": "queue_error",
                                "message": "Autorize a cópia temporária do vídeo para adicioná-lo à fila.",
                            })
                            continue
                        if not isinstance(file_id, str):
                            await manager.send_json(websocket, {
                                "type": "queue_error",
                                "message": "Selecione um vídeo do Google Drive para adicioná-lo à fila.",
                            })
                            continue
                        connection = db.query(GoogleDriveConnection).filter(
                            GoogleDriveConnection.user_id == user.id,
                            GoogleDriveConnection.revoked_at.is_(None),
                        ).first()
                        if connection is None:
                            await manager.send_json(websocket, {
                                "type": "queue_error",
                                "message": "Conecte sua conta Google para selecionar vídeos do Drive.",
                            })
                            continue
                        try:
                            google_drive_service.require_integration_config()
                            access_token = await google_drive_service.refresh_access_token(connection)
                            drive_file = await google_drive_service.fetch_drive_file(file_id, access_token)
                            media = Media(
                                room_id=room.id,
                                type="google_drive",
                                url="pending",
                                title=drive_file["name"][:200],
                                added_by=username,
                            )
                            db.add(media)
                            db.flush()
                            db.add(DriveMediaImport(
                                room_id=room.id,
                                media_id=media.id,
                                selected_by_user_id=user.id,
                                source_file_id=drive_file["id"],
                                source_filename=drive_file["name"],
                                mime_type=drive_file["mime_type"],
                                size_bytes=drive_file["size_bytes"],
                                status="queued",
                                expires_at=datetime.now(timezone.utc) + timedelta(hours=settings.MEDIA_TEMP_TTL_HOURS),
                            ))
                            db.commit()
                        except HTTPException as exc:
                            db.rollback()
                            detail = exc.detail
                            message = detail.get("message") if isinstance(detail, dict) else detail
                            await manager.send_json(websocket, {
                                "type": "queue_error",
                                "message": message if isinstance(message, str) else "Não foi possível adicionar este vídeo do Google Drive.",
                            })
                            continue
                        except Exception:
                            db.rollback()
                            logger.warning("Google Drive video could not be added to room queue")
                            await manager.send_json(websocket, {
                                "type": "queue_error",
                                "message": "Não foi possível adicionar este vídeo do Google Drive. Verifique a conexão da conta e tente novamente.",
                            })
                            continue
                    else:
                        url = data.get("url")
                        title = data.get("title")
                        try:
                            media_type, media_url, default_title = normalize_media_url(url)
                        except ValueError as exc:
                            await manager.send_json(websocket, {
                                "type": "queue_error",
                                "message": str(exc),
                            })
                            continue
                        if media_type != room.media_provider:
                            provider_name = {"youtube": "YouTube", "vimeo": "Vimeo", "google_drive": "Google Drive"}.get(room.media_provider, "MP4")
                            accepted = {"youtube": "links do YouTube", "vimeo": "links de vídeo do Vimeo", "google_drive": "vídeos do Google Drive"}.get(room.media_provider, "URLs diretas de MP4")
                            await manager.send_json(websocket, {
                                "type": "queue_error",
                                "message": f"Esta sala usa o player {provider_name}. Adicione somente {accepted}.",
                            })
                            continue
                        media = Media(
                            room_id=room.id,
                            type=media_type,
                            url=media_url,
                            title=title.strip()[:200] if isinstance(title, str) and title.strip() else default_title,
                            added_by=username,
                        )
                        db.add(media)
                        db.commit()
                elif msg_type == "queue_vote":
                    if not isinstance(media_id, int) or isinstance(media_id, bool):
                        continue
                    playback = db.query(PlaybackState).filter(PlaybackState.room_id == room.id).first()
                    if playback and playback.media_id == media_id:
                        continue
                    media = db.query(Media).filter(Media.id == media_id, Media.room_id == room.id).first()
                    if not media:
                        continue
                    if media.type != room.media_provider:
                        await manager.send_json(websocket, {
                            "type": "queue_error",
                            "message": "Este vídeo não é compatível com o player escolhido para a sala.",
                        })
                        continue
                    vote = db.query(QueueVote).filter(
                        QueueVote.room_id == room.id,
                        QueueVote.voter_key == identity_id,
                    ).first()
                    if vote:
                        vote.media_id = media.id
                        vote.username = username
                    else:
                        db.add(QueueVote(
                            room_id=room.id,
                            media_id=media.id,
                            voter_key=identity_id,
                            username=username,
                        ))
                    db.commit()
                elif msg_type == "queue_remove":
                    if not isinstance(media_id, int) or isinstance(media_id, bool):
                        continue
                    playback = db.query(PlaybackState).filter(PlaybackState.room_id == room.id).first()
                    if playback and playback.media_id == media_id:
                        continue
                    media = db.query(Media).filter(Media.id == media_id, Media.room_id == room.id).first()
                    if not media:
                        continue
                    db.query(QueueVote).filter(QueueVote.room_id == room.id, QueueVote.media_id == media.id).delete(synchronize_session=False)
                    db.delete(media)
                    db.commit()
                else:  # queue_start_next
                    if not isinstance(media_id, int) or isinstance(media_id, bool):
                        continue
                    media = db.query(Media).filter(Media.id == media_id, Media.room_id == room.id).first()
                    if not media:
                        continue
                    if media.type != room.media_provider:
                        await manager.send_json(websocket, {
                            "type": "queue_error",
                            "message": "Este vídeo não é compatível com o player escolhido para a sala.",
                        })
                        continue
                    playback = db.query(PlaybackState).filter(PlaybackState.room_id == room.id).first()
                    if playback is None:
                        playback = PlaybackState(room_id=room.id, position=0.0, playing=False)
                        db.add(playback)
                    previous_media_id = playback.media_id
                    # Move the FK before deleting the previous media; otherwise
                    # its ORM relationship can clear the new playback.media_id.
                    playback.media_id = media.id
                    db.flush()
                    if previous_media_id and previous_media_id != media.id:
                        db.query(QueueVote).filter(
                            QueueVote.room_id == room.id,
                            QueueVote.media_id == previous_media_id,
                        ).delete(synchronize_session=False)
                        previous_media = db.query(Media).filter(
                            Media.id == previous_media_id,
                            Media.room_id == room.id,
                        ).first()
                        if previous_media:
                            db.delete(previous_media)
                    playback.position = 0.0
                    playback.playing = True
                    playback.updated_at = datetime.now(timezone.utc)
                    db.commit()
                    _playback_state[code] = {
                        "position": 0.0,
                        "playing": True,
                        "updated_at": datetime.now(timezone.utc),
                        "username": username,
                        "role": "host",
                        "controller_id": identity_id,
                    }
                    await manager.broadcast_to_room(code, {
                        "type": "media_changed",
                        "media": _serialize_media(media),
                        "position": 0,
                        "playing": True,
                        "username": username,
                        "role": "host",
                    })

                await manager.broadcast_to_room(code, _queue_snapshot(db, room))
                continue

            if msg_type in {"queue_autoadvance_start", "queue_autoadvance_cancel"}:
                fresh_room = db.query(Room).filter(Room.id == room.id).populate_existing().first()
                fresh_membership = db.query(RoomParticipant).filter(
                    RoomParticipant.room_id == room.id,
                    RoomParticipant.user_id == user.id,
                ).populate_existing().first()
                if is_guest or not fresh_room or fresh_room.host_id != user.id or not fresh_membership or fresh_membership.role != "host":
                    await manager.send_json(websocket, {"type": "queue_error", "message": "Somente o anfitrião atual pode controlar o avanço automático."})
                    continue
                if msg_type == "queue_autoadvance_start":
                    media_id = data.get("mediaId")
                    media = db.query(Media).filter(Media.id == media_id, Media.room_id == room.id).first() if isinstance(media_id, int) and not isinstance(media_id, bool) else None
                    playback = db.query(PlaybackState).filter(PlaybackState.room_id == room.id).first()
                    if not media or (playback and playback.media_id == media.id):
                        continue
                    await manager.broadcast_to_room(code, {
                        "type": "queue_autoadvance_countdown",
                        "mediaId": media.id,
                        "title": media.title or "Próximo vídeo",
                        "endsAt": int(time.time() * 1000) + 5000,
                    })
                else:
                    await manager.broadcast_to_room(code, {"type": "queue_autoadvance_cancelled"})
                continue

            if msg_type == "chat_typing":
                active = data.get("active")
                if not isinstance(active, bool):
                    continue
                restriction = get_restriction(db, room.id, user_id=user.id)
                if active and restriction and restriction.chat_muted:
                    continue
                now = time.monotonic()
                if active and now - last_typing < 1.0:
                    continue
                if active:
                    last_typing = now
                await manager.broadcast_to_room(code, {
                    "type": "chat_typing", "userId": user.id,
                    "username": username, "active": active,
                }, exclude=websocket)
                continue

            # ── Mensagem de chat: enriquece com o remetente ──────────
            # O cliente envia só {type, content}. O servidor adiciona o
            # username (e createdAt) para que QUEM RECEBE consiga renderizar
            # a mensagem sem quebrar (username ausente = tela em branco).
            if msg_type == "chat_message":
                content = data.get("content")
                if (
                    not isinstance(content, str)
                    or not content.strip()
                    or len(content) > 500
                ):
                    continue
                restriction = get_restriction(db, room.id, user_id=user.id)
                if restriction and restriction.chat_muted:
                    await manager.send_json(websocket, {"type": "chat_error", "message": "Você foi silenciado pelo anfitrião."})
                    continue
                try:
                    message = create_chat_message(db, room.id, user.id, username, content.strip())
                    data = serialize_message(message)
                except Exception:
                    db.rollback()
                    await manager.send_json(websocket, {
                        "type": "chat_error", "message": "Não foi possível enviar a mensagem. Tente novamente.",
                        "content": content,
                    })
                    continue
                await manager.broadcast_to_room(code, {
                    "type": "chat_typing", "userId": user.id,
                    "username": username, "active": False,
                }, exclude=websocket)
                # A confirmação do servidor também chega ao remetente.
                await manager.broadcast_to_room(code, data)
                continue

            # ── Atualiza o estado de reprodução (com anti-puxão) ─────
            if msg_type in ("player_play", "player_pause", "player_seek", "player_sync"):
                data = dict(data)
                try:
                    position = float(data.get("position", 0))
                except (TypeError, ValueError):
                    continue
                if not math.isfinite(position) or position < 0:
                    continue
                if msg_type == "player_sync" and not isinstance(
                    data.get("playing"), bool
                ):
                    continue
                # Guest position reports are neither authoritative nor needed
                # for watching. A paused room remains paused for everyone.
                if is_guest and msg_type == "player_sync":
                    continue
                persisted = db.query(PlaybackState).filter(
                    PlaybackState.room_id == room.id,
                ).populate_existing().first()
                # A delayed event from a previous iframe/video must never move
                # the new media. Media IDs are supplied by the room state.
                if not persisted or persisted.media_id is None or data.get("mediaId") != persisted.media_id:
                    continue
                data["mediaId"] = persisted.media_id
                data["position"] = position
                data["username"] = username
                # Usernames are display data and are not unique for guests (or
                # even guaranteed unique across different sessions). Include
                # the server-verified socket identity so each client can tell
                # its own echoed control from another participant's control.
                data["actorId"] = identity_id
                current_host_id = db.query(Room.host_id).filter(Room.id == room.id).scalar()
                data["role"] = "host" if current_host_id == user.id else "guest"
                data["sentAt"] = int(datetime.now(timezone.utc).timestamp() * 1000)
                if msg_type == "player_sync":
                    current_controller = _playback_state.get(code, {}).get("controller_id")
                    # Heartbeats from another client can be in flight when a
                    # pause arrives. They must not undo that explicit control.
                    if current_controller and current_controller != identity_id:
                        continue
                # Route subsequent heartbeats only from the participant whose
                # latest explicit play/pause/seek established the room state.
                data["controller_id"] = identity_id
                # Play e heartbeat NÃO podem puxar o grupo para trás.
                # Seek não passa por isso (busca para trás é intencional).
                if msg_type in ("player_play", "player_sync"):
                    data = _clamp_stale_position(code, data)
                _update_playback(code, msg_type, data)
                state = _get_playback(code)
                persisted.position = state["position"]
                persisted.playing = state["playing"]
                persisted.updated_at = datetime.now(timezone.utc)
                db.commit()
                # Relay the authoritative playhead at server receipt time.
                # The sender's position predates network transit; using it raw
                # makes every viewer start that much behind after reconnect.
                data["position"] = state["position"]
                data["playing"] = state["playing"]
                data["sentAt"] = int(datetime.now(timezone.utc).timestamp() * 1000)

            # ── Repasse para os demais ───────────────────────────────
            # Playback confirmations also go to the sender so its room clock
            # and reference marker update from the same authoritative event.
            await manager.broadcast_to_room(code, data)

    except WebSocketDisconnect:
        pass
    except Exception:
        logger.exception("WebSocket room handler failed for room %s", code)
    finally:
        disconnected = manager.disconnect(code, websocket)
        if disconnected:
            name, disconnected_identity = disconnected
            await manager.broadcast_to_room(code, {
                "type": "chat_typing", "userId": user.id,
                "username": name, "active": False,
            })
            await manager.broadcast_to_room(code, {
                "type": "participants_updated", "online": manager.online_usernames(code),
                "participants": manager.online_participants(code),
                "blockedParticipants": get_blocked_participants(db, room.id),
            })
            # A saída é anunciada após a janela de graça, para que
            # reconexões de F5/HMR não criem "saiu"/"entrou" duplicados.
            manager.schedule_leave(code, name, disconnected_identity)
