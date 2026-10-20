from pydantic import BaseModel, Field


class UsernamePayload(BaseModel):
    username: str = Field(min_length=3, max_length=50)


class RoomInviteCreate(BaseModel):
    room_code: str = Field(min_length=4, max_length=8)
    recipient_id: int = Field(gt=0)
