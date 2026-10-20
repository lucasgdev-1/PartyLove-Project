from datetime import datetime, timezone

from sqlalchemy.orm import Session

from app.models import Room, RoomParticipant, RoomReport, User


class RoomReportError(Exception):
    def __init__(self, message: str, status_code: int = 409):
        self.message = message
        self.status_code = status_code
        super().__init__(message)


def create_room_report(db: Session, reporter: User, room_code: str, reason: str, details: str | None, target_user_id: int | None = None) -> RoomReport:
    if not reporter.password_hash:
        raise RoomReportError("Crie uma conta para denunciar uma sala ou participante", 403)
    room = db.query(Room).filter(Room.code == room_code.strip().upper()).first()
    if room is None:
        raise RoomReportError("Sala não encontrada", 404)
    membership = db.query(RoomParticipant.id).filter_by(room_id=room.id, user_id=reporter.id).first()
    if membership is None:
        raise RoomReportError("Entre na sala com sua conta antes de enviar uma denúncia", 403)

    target_username = None
    if target_user_id is not None:
        if target_user_id == reporter.id:
            raise RoomReportError("Não é possível denunciar sua própria conta", 422)
        target = db.query(User).join(RoomParticipant, RoomParticipant.user_id == User.id).filter(
            RoomParticipant.room_id == room.id,
            RoomParticipant.user_id == target_user_id,
        ).first()
        if target is None:
            raise RoomReportError("Participante indisponível para denúncia", 404)
        target_username = target.username

    duplicate = db.query(RoomReport.id).filter(
        RoomReport.room_id == room.id,
        RoomReport.reporter_id == reporter.id,
        RoomReport.target_user_id == target_user_id,
        RoomReport.status == "pending",
    ).first()
    if duplicate:
        raise RoomReportError("Você já enviou uma denúncia pendente para este alvo", 409)

    report = RoomReport(
        room_id=room.id,
        reporter_id=reporter.id,
        target_user_id=target_user_id,
        target_username=target_username,
        reason=reason,
        details=(details or "").strip() or None,
    )
    db.add(report)
    db.commit()
    db.refresh(report)
    return report


def list_room_reports(db: Session, host: User, room_code: str) -> list[dict]:
    room = db.query(Room).filter(Room.code == room_code.strip().upper()).first()
    if room is None:
        raise RoomReportError("Sala não encontrada", 404)
    host_member = db.query(RoomParticipant.id).filter_by(room_id=room.id, user_id=host.id, role="host").first()
    if room.host_id != host.id or host_member is None:
        raise RoomReportError("Somente o anfitrião pode consultar as denúncias desta sala", 403)
    rows = db.query(RoomReport).filter_by(room_id=room.id).order_by(RoomReport.created_at.desc()).limit(100).all()
    return [{
        "id": row.id,
        "reporter_username": row.reporter.username if row.reporter else "Conta removida",
        "target_username": row.target_username,
        "reason": row.reason,
        "details": row.details,
        "status": row.status,
        "created_at": row.created_at,
    } for row in rows]


def review_room_report(db: Session, host: User, report_id: int, status: str) -> dict:
    report = db.query(RoomReport).filter_by(id=report_id).first()
    if report is None:
        raise RoomReportError("Denúncia não encontrada", 404)
    room = db.query(Room).filter_by(id=report.room_id).first()
    host_member = db.query(RoomParticipant.id).filter_by(room_id=report.room_id, user_id=host.id, role="host").first()
    if room is None or room.host_id != host.id or host_member is None:
        raise RoomReportError("Somente o anfitrião pode revisar esta denúncia", 403)
    if report.status != "pending":
        raise RoomReportError("Esta denúncia já foi revisada", 409)
    report.status = status
    report.reviewed_by = host.id
    report.reviewed_at = datetime.now(timezone.utc)
    db.commit()
    return {"id": report.id, "status": report.status}
