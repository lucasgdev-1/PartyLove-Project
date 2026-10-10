import base64
import binascii
import re
from typing import Optional
from pydantic import BaseModel, Field, ConfigDict, field_validator

# Validação real de e-mail com verificação de domínio (DNS/MX).
# check_deliverability=True rejeita domínios que não existem,
# como "gmail.comaaaasdasdasdasdasdasdasdasdasdasdasd".
try:
    from email_validator import validate_email, EmailNotValidError
    _HAS_EMAIL_VALIDATOR = True
except ImportError:
    _HAS_EMAIL_VALIDATOR = False

USERNAME_RE = re.compile(r"^[a-zA-Z0-9_]{3,50}$")


def _validar_email(valor: str) -> str:
    """Normaliza e valida um e-mail, verificando se o domínio existe."""
    v = valor.strip().lower()
    if not v:
        raise ValueError("Informe um e-mail")
    if len(v) > 255:
        raise ValueError("O e-mail deve ter no máximo 255 caracteres")

    if _HAS_EMAIL_VALIDATOR:
        try:
            resultado = validate_email(v, check_deliverability=True)
        except EmailNotValidError:
            raise ValueError("Digite um e-mail válido")
        return resultado.normalized

    if not re.fullmatch(r"[^@\s]+@[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)*\.[a-zA-Z]{2,24}", v):
        raise ValueError("Digite um e-mail válido")
    return v


class RegisterRequest(BaseModel):
    username: str = Field(...)
    email: str = Field(...)
    password: str = Field(...)

    @field_validator("username")
    @classmethod
    def _validate_username(cls, v: str) -> str:
        v = v.strip()
        if len(v) < 3:
            raise ValueError("O nome de usuário deve ter no mínimo 3 caracteres")
        if len(v) > 50:
            raise ValueError("O nome de usuário deve ter no máximo 50 caracteres")
        if not USERNAME_RE.fullmatch(v):
            raise ValueError(
                "O nome de usuário só pode conter letras, números e sublinhado"
            )
        return v

    @field_validator("email")
    @classmethod
    def _validate_email(cls, v: str) -> str:
        return _validar_email(v)

    @field_validator("password")
    @classmethod
    def _validate_password(cls, v: str) -> str:
        if len(v) < 6:
            raise ValueError("A senha deve ter no mínimo 6 caracteres")
        if len(v) > 128:
            raise ValueError("A senha deve ter no máximo 128 caracteres")
        return v


class LoginRequest(BaseModel):
    identifier: str = Field(...)
    password: str = Field(...)

    @field_validator("identifier")
    @classmethod
    def _validate_identifier(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("Informe seu usuário ou e-mail")
        return v

    @field_validator("password")
    @classmethod
    def _validate_password(cls, v: str) -> str:
        if not v:
            raise ValueError("Informe sua senha")
        if len(v) < 6:
            raise ValueError("A senha deve ter no mínimo 6 caracteres")
        return v


class UpdateProfileRequest(BaseModel):
    username: Optional[str] = Field(default=None, min_length=3, max_length=50)
    email: Optional[str] = None
    current_password: Optional[str] = None
    new_password: Optional[str] = Field(default=None, max_length=128)
    avatar_data: Optional[str] = Field(default=None, max_length=500_000)

    @field_validator("avatar_data")
    @classmethod
    def _validate_avatar_data(cls, v: Optional[str]) -> Optional[str]:
        if v is None or v == "":
            return v
        prefix = "data:image/jpeg;base64,"
        if not v.startswith(prefix):
            raise ValueError("A foto de perfil deve estar no formato JPEG")
        try:
            base64.b64decode(v[len(prefix):], validate=True)
        except (binascii.Error, ValueError):
            raise ValueError("A foto de perfil está inválida")
        return v

    @field_validator("username")
    @classmethod
    def _validate_username(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return v
        v = v.strip()
        if len(v) < 3:
            raise ValueError("O nome de usuário deve ter no mínimo 3 caracteres")
        if len(v) > 50:
            raise ValueError("O nome de usuário deve ter no máximo 50 caracteres")
        if not USERNAME_RE.fullmatch(v):
            raise ValueError(
                "O nome de usuário só pode conter letras, números e sublinhado"
            )
        return v

    @field_validator("email")
    @classmethod
    def _validate_email(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return v
        return _validar_email(v)

    @field_validator("new_password")
    @classmethod
    def _validate_new_password(cls, v: Optional[str]) -> Optional[str]:
        if v is None or v == "":
            return v
        if len(v) < 6:
            raise ValueError("A senha deve ter no mínimo 6 caracteres")
        if len(v) > 128:
            raise ValueError("A senha deve ter no máximo 128 caracteres")
        return v


class ForgotPasswordRequest(BaseModel):
    """Payload para solicitar o código de redefinição (nome de usuário OU e-mail)."""

    identifier: str = Field(...)

    @field_validator("identifier")
    @classmethod
    def _validate_identifier(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("Informe seu usuário ou e-mail")
        return v


class ResetPasswordRequest(BaseModel):
    """Payload para efetivar a redefinição com o CÓDIGO de 6 letras recebido."""

    code: str = Field(...)
    new_password: str = Field(...)

    @field_validator("code")
    @classmethod
    def _validate_code(cls, v: str) -> str:
        v = v.strip().upper()
        if not v:
            raise ValueError("Informe o código recebido")
        if len(v) != 6:
            raise ValueError("O código deve ter 6 letras")
        return v

    @field_validator("new_password")
    @classmethod
    def _validate_new_password(cls, v: str) -> str:
        if len(v) < 6:
            raise ValueError("A senha deve ter no mínimo 6 caracteres")
        if len(v) > 128:
            raise ValueError("A senha deve ter no máximo 128 caracteres")
        return v


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    username: str
    user_id: int


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    username: str
    email: Optional[str] = None
    avatar_data: Optional[str] = None
