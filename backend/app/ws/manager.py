from typing import Dict, Set, Tuple
from fastapi import WebSocket

class ConnectionManager:
    """Gerencia conexões WebSocket ativas, agrupadas por código de sala."""

    def __init__(self) -> None:
        # código da sala -> conjunto de (conexão, nome do usuário)
        self._rooms: Dict[str, Set[Tuple[WebSocket, str]]] = {}

    async def connect(self, room_code: str, websocket: WebSocket, username: str) -> None:
        """Aceita a conexão e registra o cliente na sala."""
        await websocket.accept()
        self._rooms.setdefault(room_code, set()).add((websocket, username))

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
        """Envia uma mensagem JSON para um cliente específico."""
        await websocket.send_json(payload)

    async def broadcast_to_room(self, room_code: str, payload: dict) -> None:
        """Envia a mesma mensagem JSON para todos os clientes da sala."""
        room = self._rooms.get(room_code)
        if not room:
            return
        for conn, _ in list(room):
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