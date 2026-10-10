import base64
import unittest

from pydantic import ValidationError
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.core.database import Base
from app.models import User
from app.schemas.auth import UpdateProfileRequest, UserOut


class ProfileAvatarTests(unittest.TestCase):
    def test_profile_update_accepts_jpeg_data_and_empty_value_for_removal(self):
        encoded = base64.b64encode(b"small image payload").decode("ascii")
        avatar = f"data:image/jpeg;base64,{encoded}"

        self.assertEqual(UpdateProfileRequest(avatar_data=avatar).avatar_data, avatar)
        self.assertEqual(UpdateProfileRequest(avatar_data="").avatar_data, "")

    def test_profile_update_rejects_non_jpeg_data_uri(self):
        with self.assertRaises(ValidationError):
            UpdateProfileRequest(avatar_data="data:image/svg+xml;base64,PHN2Zz4=")

    def test_avatar_is_stored_and_returned_by_profile_schema(self):
        engine = create_engine("sqlite://")
        Base.metadata.create_all(engine)
        try:
            avatar = "data:image/jpeg;base64,YXZhdGFy"
            with Session(engine) as db:
                user = User(username="camera", avatar_data=avatar)
                db.add(user)
                db.commit()
                db.refresh(user)
                self.assertEqual(UserOut.model_validate(user).avatar_data, avatar)
        finally:
            engine.dispose()


if __name__ == "__main__":
    unittest.main()
