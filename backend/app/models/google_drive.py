from datetime import datetime, timezone

from sqlalchemy import Column, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint

from app.core.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class GoogleDriveConnection(Base):
    """Credencial Google do anfitrião, separada da autenticação LoveParty."""

    __tablename__ = "google_drive_connections"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, unique=True, index=True)
    refresh_token_encrypted = Column(Text, nullable=False)
    scopes = Column(Text, nullable=False)
    account_email = Column(String(255), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)
    revoked_at = Column(DateTime(timezone=True), nullable=True)


class GoogleOAuthState(Base):
    """Nonce de uso único e PKCE verifier para proteger o callback OAuth."""

    __tablename__ = "google_oauth_states"

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    state_hash = Column(String(64), nullable=False, unique=True, index=True)
    pkce_verifier = Column(String(128), nullable=False)
    frontend_origin = Column(String(500), nullable=False)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    expires_at = Column(DateTime(timezone=True), nullable=False)


class DriveMediaImport(Base):
    """Metadados privados e fila durável de importação Google Drive -> bucket."""

    __tablename__ = "drive_media_imports"
    __table_args__ = (UniqueConstraint("media_id", name="uq_drive_media_import_media"),)

    id = Column(Integer, primary_key=True, index=True)
    room_id = Column(Integer, ForeignKey("rooms.id", ondelete="CASCADE"), nullable=False, index=True)
    media_id = Column(Integer, ForeignKey("media.id", ondelete="CASCADE"), nullable=False, index=True)
    selected_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    # O fileId nunca é serializado para participantes. Apenas o worker o usa.
    source_file_id = Column(String(255), nullable=False)
    source_filename = Column(String(500), nullable=False)
    mime_type = Column(String(255), nullable=False)
    size_bytes = Column(Integer, nullable=False)
    status = Column(String(20), nullable=False, default="queued", index=True)
    progress_percent = Column(Integer, nullable=True)
    storage_object_key = Column(String(1000), nullable=True)
    duration_seconds = Column(Integer, nullable=True)
    error_code = Column(String(80), nullable=True)
    safe_error_message = Column(String(500), nullable=True)
    attempts = Column(Integer, nullable=False, default=0)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)
    ready_at = Column(DateTime(timezone=True), nullable=True)
    expires_at = Column(DateTime(timezone=True), nullable=True)
    deleted_at = Column(DateTime(timezone=True), nullable=True)
