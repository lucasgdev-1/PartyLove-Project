import secrets
import string
from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import or_
from sqlalchemy.orm import Session
from app.core.config import settings
from app.core.login_rate_limit import LoginAttemptLimiter
from app.core.database import get_db
from app.core.security import hash_password, verify_password, create_access_token
from app.api.deps import get_current_user
from app.models import User
from app.schemas.auth import (
    RegisterRequest,
    LoginRequest,
    TokenResponse,
    UpdateProfileRequest,
    UserOut,
    ForgotPasswordRequest,
    ResetPasswordRequest,
)

router = APIRouter(prefix="/api/auth", tags=["auth"])
_login_limiter = LoginAttemptLimiter(
    max_attempts=settings.LOGIN_RATE_LIMIT_ATTEMPTS,
    window_seconds=settings.LOGIN_RATE_LIMIT_WINDOW_SECONDS,
)

# ── Códigos de redefinição (modo dev: sem SMTP) ────────────────
# Em produção, este dicionário em memória seria substituído por um
# armazenamento persistente + envio real de e-mail via SMTP.
RESET_CODE_EXPIRE_MINUTES = 10
RESET_CODE_LENGTH = 6
# user_id -> {"code": "...", "expires_at": datetime}
_reset_codes: dict[int, dict] = {}


def _generate_reset_code() -> str:
    alphabet = string.ascii_uppercase
    return "".join(secrets.choice(alphabet) for _ in range(RESET_CODE_LENGTH))


def _store_reset_code(user_id: int) -> str:
    code = _generate_reset_code()
    _reset_codes[user_id] = {
        "code": code,
        "expires_at": datetime.now(timezone.utc)
        + timedelta(minutes=RESET_CODE_EXPIRE_MINUTES),
    }
    return code


def _find_reset_entry(code: str) -> tuple[int, dict] | None:
    """Localiza um código SEM consumi-lo. Retorna (user_id, entry) ou None."""
    code = code.strip().upper()
    now = datetime.now(timezone.utc)
    for user_id, entry in list(_reset_codes.items()):
        if entry["code"] == code:
            if entry["expires_at"] < now:
                return None
            return user_id, entry
    return None


def _mask_email(email: str) -> str:
    if "@" not in email:
        return email
    local, domain = email.split("@", 1)
    if len(local) <= 2:
        masked_local = local[0] + "*" * max(len(local) - 1, 1)
    else:
        masked_local = local[:2] + "*" * (len(local) - 2)
    return f"{masked_local}@{domain}"


@router.post(
    "/register",
    response_model=TokenResponse,
    status_code=status.HTTP_201_CREATED,
)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    username = payload.username.strip()
    email = payload.email.strip().lower()

    existing_username = db.query(User).filter(User.username == username).first()
    if existing_username:
        raise HTTPException(
            status_code=409,
            detail="Nome de usuário já está em uso",
        )

    existing_email = db.query(User).filter(User.email == email).first()
    if existing_email:
        raise HTTPException(
            status_code=409,
            detail="E-mail já cadastrado",
        )

    user = User(
        username=username,
        email=email,
        password_hash=hash_password(payload.password),
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    token = create_access_token(user.id, user.username)
    return TokenResponse(
        access_token=token,
        username=user.username,
        user_id=user.id,
    )


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, request: Request, db: Session = Depends(get_db)):
    client_key = request.client.host if request.client else "unknown"
    retry_after = _login_limiter.check(client_key)
    if retry_after:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Muitas tentativas de login. Aguarde antes de tentar novamente.",
            headers={"Retry-After": str(retry_after)},
        )

    identifier = payload.identifier.strip()
    is_email = "@" in identifier

    user = (
        db.query(User)
        .filter(
            or_(
                User.username == identifier,
                User.email == identifier.lower(),
            )
        )
        .first()
    )

    if not user or not user.password_hash or not verify_password(
        payload.password, user.password_hash
    ):
        detail = (
            "E-mail ou senha inválidos" if is_email else "Usuário ou senha inválidos"
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=detail,
        )

    token = create_access_token(user.id, user.username)
    return TokenResponse(
        access_token=token,
        username=user.username,
        user_id=user.id,
    )


@router.get("/me", response_model=UserOut)
def get_me(user: User = Depends(get_current_user)) -> UserOut:
    """Retorna os dados do usuário autenticado (para preencher o perfil)."""
    return user


@router.put("/me", response_model=TokenResponse)
def update_profile(
    payload: UpdateProfileRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> TokenResponse:
    """Atualiza nome de usuário, e-mail e/ou senha do usuário autenticado."""

    # ── Validação da senha atual ────────────────────────────────
    if payload.current_password:
        if not user.password_hash:
            raise HTTPException(
                status_code=400,
                detail="Conta de convidado não possui senha",
            )
        if not verify_password(payload.current_password, user.password_hash):
            raise HTTPException(
                status_code=400,
                detail="Senha atual incorreta",
            )

    # ── Nome de usuário ─────────────────────────────────────────
    if payload.username is not None:
        username = payload.username.strip()
        existing = db.query(User).filter(
            User.username == username, User.id != user.id
        ).first()
        if existing:
            raise HTTPException(
                status_code=409,
                detail="Nome de usuário já está em uso",
            )
        user.username = username

    # ── E-mail ──────────────────────────────────────────────────
    if payload.email is not None:
        email = payload.email.strip().lower()
        existing = db.query(User).filter(
            User.email == email, User.id != user.id
        ).first()
        if existing:
            raise HTTPException(
                status_code=409,
                detail="E-mail já cadastrado",
            )
        user.email = email

    # ── Nova senha ──────────────────────────────────────────────
    if payload.new_password:
        # Bloqueia trocar para a MESMA senha atual
        if user.password_hash and verify_password(
            payload.new_password, user.password_hash
        ):
            raise HTTPException(
                status_code=400,
                detail="A nova senha não pode ser igual à senha atual",
            )
        user.password_hash = hash_password(payload.new_password)

    if payload.avatar_data is not None:
        user.avatar_data = payload.avatar_data or None

    db.commit()
    db.refresh(user)

    token = create_access_token(user.id, user.username)
    return TokenResponse(
        access_token=token,
        username=user.username,
        user_id=user.id,
    )


@router.post("/forgot-password", status_code=status.HTTP_200_OK)
def forgot_password(
    payload: ForgotPasswordRequest,
    db: Session = Depends(get_db),
):
    """Gera um código de redefinição apenas no modo de desenvolvimento.

    O envio de e-mail ainda não está configurado; em produção, desativa a rota
    para não expor códigos de recuperação na resposta ou nos logs.
    """
    if not settings.DEBUG:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Recuperação de senha indisponível neste ambiente",
        )

    identifier = payload.identifier.strip()

    user = (
        db.query(User)
        .filter(
            or_(
                User.username == identifier,
                User.email == identifier.lower(),
            )
        )
        .first()
    )
    if not user or not user.password_hash:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Usuário ou e-mail não encontrado",
        )
    if not user.email:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Este usuário não possui e-mail cadastrado para redefinição",
        )

    code = _store_reset_code(user.id)
    # flush=True: garante que o print apareça IMEDIATAMENTE no terminal.
    # O uvicorn --reload roda o servidor num subprocesso com stdout em pipe,
    # que fica em buffer e pode segurar (ou nunca mostrar) o print sem flush.
    print(
        f"\n[RESET] Código de redefinição para {user.email}: {code}\n",
        flush=True,
    )

    return {
        "message": "Código de redefinição enviado para o e-mail cadastrado",
        "email_masked": _mask_email(user.email),
        "expires_in": RESET_CODE_EXPIRE_MINUTES * 60,
        # MODO DEV: devolve o código na resposta para o teste funcionar
        # sem depender do terminal. ⚠️ REMOVER ao implementar SMTP.
        "dev_code": code,
    }


@router.post("/reset-password", status_code=status.HTTP_200_OK)
def reset_password(
    payload: ResetPasswordRequest,
    db: Session = Depends(get_db),
):
    """Valida o código de 6 letras e redefine a senha (código é de uso único)."""
    entry = _find_reset_entry(payload.code)
    if entry is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Código inválido ou expirado",
        )

    user_id, _ = entry
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Código inválido ou expirado",
        )

    # Bloqueia redefinir para a MESMA senha atual — SEM consumir o código,
    # para o usuário poder tentar de novo com o mesmo código.
    if user.password_hash and verify_password(
        payload.new_password, user.password_hash
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A nova senha não pode ser igual à senha anterior",
        )

    # Só agora consome o código (uso único) e redefine
    del _reset_codes[user_id]
    user.password_hash = hash_password(payload.new_password)
    db.commit()

    return {"message": "Senha redefinida com sucesso"}
