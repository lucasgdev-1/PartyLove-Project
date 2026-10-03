from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.core.security import decode_access_token
from app.models import User

bearer_scheme = HTTPBearer(auto_error=False)


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    """Dependência que autentica o usuário pelo token JWT (Bearer)."""

    if credentials is None:
        raise HTTPException(status_code=401, detail="Autenticação necessária")

    payload = decode_access_token(credentials.credentials)
    if not payload or payload.get("actor") == "guest":
        raise HTTPException(status_code=401, detail="Token inválido ou expirado")

    try:
        user_id = int(payload["sub"])
    except (KeyError, TypeError, ValueError):
        raise HTTPException(status_code=401, detail="Token inválido ou expirado")

    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=401, detail="Usuário não encontrado")
    if not user.password_hash:
        raise HTTPException(status_code=401, detail="Conta inválida")

    return user
