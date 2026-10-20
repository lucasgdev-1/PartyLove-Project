from datetime import datetime, timedelta, timezone
import secrets
from typing import Optional
import jwt
from passlib.context import CryptContext
from app.core.config import settings

# Hash de senha (bcrypt)
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")


def hash_password(password: str) -> str:
    """Gera o hash seguro da senha."""
    return pwd_context.hash(password)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Confere se a senha em texto puro bate com o hash armazenado."""
    return pwd_context.verify(plain_password, hashed_password)


def create_access_token(user_id: int, username: str) -> str:
    """Cria um token JWT assinado com o id e nome do usuário."""
    expire = datetime.now(timezone.utc) + timedelta(
        minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES
    )
    payload = {"sub": str(user_id), "username": username, "exp": expire}
    return jwt.encode(payload, settings.SECRET_KEY, algorithm="HS256")


def create_guest_room_token(user_id: int, room_code: str) -> str:
    """Cria uma credencial de convidado restrita a uma sala e sessão."""
    expire = datetime.now(timezone.utc) + timedelta(days=30)
    return jwt.encode(
        {
            "sub": str(user_id),
            "room": room_code.upper(),
            "actor": "guest",
            "jti": secrets.token_urlsafe(24),
            "exp": expire,
        },
        settings.SECRET_KEY,
        algorithm="HS256",
    )


def create_room_invite_token(room_code: str) -> str:
    """Cria convite reutilizável, limitado a uma sala e com validade de 24h."""
    expire = datetime.now(timezone.utc) + timedelta(hours=24)
    return jwt.encode(
        {
            "room": room_code.upper(),
            "actor": "room_invite",
            "exp": expire,
        },
        settings.SECRET_KEY,
        algorithm="HS256",
    )


def verify_room_invite_token(token: str, room_code: str) -> bool:
    """Valida que o JWT é um convite para esta sala, não uma sessão de usuário."""
    payload = decode_access_token(token)
    return bool(
        payload
        and payload.get("actor") == "room_invite"
        and payload.get("room") == room_code.upper()
        and "sub" not in payload
    )


def decode_access_token(token: str) -> Optional[dict]:
    """Decodifica e valida o token JWT. Retorna o payload ou None."""
    try:
        return jwt.decode(token, settings.SECRET_KEY, algorithms=["HS256"])
    except jwt.PyJWTError:
        return None
