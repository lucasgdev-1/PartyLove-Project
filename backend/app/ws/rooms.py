from fastapi import APIRouter, WebSocket, WebSocketDisconnect, Depends
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.services import room_service
from app.ws.manager import manager

ws_router = APIRouter()

@ws_router.websocket("/ws/rooms/{code}")
async def room_websocket(
    websocket: WebSocket,
    code: str,
    username: str = "",
    db: Session = Depends(get_db),
) -> None:
    """Canal bidirecional de uma sala: conecta, acompanha eventos e desconecta."""
    room = room_service.get_room_by_code(db, code)
    if not room:
        await websocket.close(code=4404)  # 4404 = sala não encontrada
        return

    name = (username or "Anônimo").strip()[:50]
    await manager.connect(code, websocket, name)

    # 1. Snapshot do estado atual para quem acabou de entrar
    await manager.send_json(websocket, {
        "type": "room_state",
        "room": {"code": room.code, "name": room.name},
        "online": manager.online_usernames(code),
        "me": name,
    })

    # 2. Avisa todo mundo (inclusive o recém-chegado) que alguém entrou
    await manager.broadcast_to_room(code, {
        "type": "user_joined",
        "username": name,
        "online": manager.online_usernames(code),
    })

    try:
        while True:
            data = await websocket.receive_json()
            # Eventos futuros das ETAPAS 6 (player) e 7 (chat) entram aqui
            if data.get("type") == "ping":
                await manager.send_json(websocket, {"type": "pong"})
    except WebSocketDisconnect:
        left = manager.disconnect(code, websocket)
        if left:
            await manager.broadcast_to_room(code, {
                "type": "user_left",
                "username": left,
                "online": manager.online_usernames(code),
            })