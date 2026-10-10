import unittest
from unittest.mock import patch

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.rooms import list_public_rooms
from app.core.database import Base
from app.models import User
from app.schemas.room import RoomCreate
from app.services.room_service import create_room


class PublicRoomListingTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite://", poolclass=StaticPool)
        Base.metadata.create_all(self.engine)
        self.db = sessionmaker(bind=self.engine, autoflush=False)()
        self.host = User(username="Host", password_hash="account")
        self.db.add(self.host)
        self.db.commit()

    def tearDown(self):
        self.db.close()
        self.engine.dispose()

    def test_lists_only_online_public_rooms_with_current_media(self):
        public_room = create_room(
            self.db,
            RoomCreate(
                name="Sessão aberta",
                video_url="https://youtu.be/M7lc1UVf-VE",
                video_title="Sessão de teste",
            ),
            self.host,
        )
        private_room = create_room(
            self.db,
            RoomCreate(name="Sessão privada", is_private=True),
            self.host,
        )
        participant = {"id": "user:1"}

        with (
            patch("app.api.rooms.manager.online_room_codes", return_value=[public_room.code, private_room.code]),
            patch("app.api.rooms.manager.online_participants", side_effect=lambda code: [participant] if code == public_room.code else []),
        ):
            result = list_public_rooms(self.db)

        self.assertEqual(len(result), 1)
        self.assertEqual(result[0]["code"], public_room.code)
        self.assertEqual(result[0]["host_name"], "Host")
        self.assertEqual(result[0]["online_count"], 1)
        self.assertEqual(result[0]["media_title"], "Sessão de teste")
        self.assertEqual(result[0]["media_provider"], "youtube")
        self.assertEqual(result[0]["thumbnail_url"], "https://i.ytimg.com/vi/M7lc1UVf-VE/mqdefault.jpg")


if __name__ == "__main__":
    unittest.main()
