from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.database import get_db
from app.models import User
from app.schemas.report import RoomReportCreate, RoomReportReview
from app.services import room_report_service
from app.services.room_report_service import RoomReportError

router = APIRouter(prefix="/api/reports", tags=["reports"])


def _run(action, *args):
    try:
        return action(*args)
    except RoomReportError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.post("", status_code=status.HTTP_201_CREATED)
def post_report(payload: RoomReportCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> dict:
    if not user.password_hash:
        raise HTTPException(status_code=403, detail="Crie uma conta para enviar uma denúncia")
    report = _run(room_report_service.create_room_report, db, user, payload.room_code, payload.reason, payload.details, payload.target_user_id)
    return {"id": report.id, "status": report.status}


@router.get("/rooms/{room_code}")
def get_reports(room_code: str, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> dict:
    if not user.password_hash:
        raise HTTPException(status_code=403, detail="Crie uma conta para consultar as denúncias")
    return {"reports": _run(room_report_service.list_room_reports, db, user, room_code)}


@router.patch("/{report_id}")
def patch_report(report_id: int, payload: RoomReportReview, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> dict:
    if not user.password_hash:
        raise HTTPException(status_code=403, detail="Crie uma conta para revisar as denúncias")
    return _run(room_report_service.review_room_report, db, user, report_id, payload.status)
