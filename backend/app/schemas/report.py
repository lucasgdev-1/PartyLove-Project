from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class RoomReportCreate(BaseModel):
    room_code: str = Field(min_length=1, max_length=8)
    target_user_id: int | None = None
    reason: Literal["harassment", "spam", "inappropriate", "other"]
    details: str | None = Field(default=None, max_length=500)


class RoomReportReview(BaseModel):
    status: Literal["reviewed", "dismissed"]


class RoomReportOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    room_id: int
    reporter_id: int
    target_user_id: int | None
    target_username: str | None
    reason: str
    details: str | None
    status: str
    created_at: datetime
