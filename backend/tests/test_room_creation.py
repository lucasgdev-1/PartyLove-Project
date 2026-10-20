import unittest

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base
from app.models import Media, PlaybackState, RoomParticipant, User
from app.schemas.room import RoomCreate
from app.services.room_service import GuestNotAllowedError, RoomInviteRequiredError, create_room, join_room


class RoomCreationTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite://", poolclass=StaticPool)
        Base.metadata.create_all(self.engine)
        self.sessions = sessionmaker(bind=self.engine, autoflush=False)
        self.db = self.sessions()
        self.host = User(username="Host", password_hash="account")
        self.db.add(self.host)
        self.db.commit()

    def tearDown(self):
        self.db.close()
        self.engine.dispose()

    def test_room_starts_public_with_selected_video_paused(self):
        room = create_room(
            self.db,
            RoomCreate(
                name="Sala de Host",
                video_url="https://youtu.be/M7lc1UVf-VE",
                video_title="YouTube · M7lc1UVf-VE",
            ),
            self.host,
        )

        playback = self.db.query(PlaybackState).filter_by(room_id=room.id).one()
        media = self.db.query(Media).filter_by(room_id=room.id).one()
        participant = self.db.query(RoomParticipant).filter_by(room_id=room.id).one()
        self.assertEqual(room.visibility, "public")
        self.assertFalse(room.is_private)
        self.assertEqual(playback.media_id, media.id)
        self.assertFalse(playback.playing)
        self.assertEqual(media.url, "https://www.youtube.com/watch?v=M7lc1UVf-VE")
        self.assertEqual(media.added_by, "Host")
        self.assertEqual(participant.role, "host")

    def test_vimeo_room_uses_the_vimeo_provider_and_keeps_the_unlisted_hash(self):
        room = create_room(self.db, RoomCreate(name="Vimeo", video_url="https://vimeo.com/123456789/abcDEF12"), self.host)
        media = self.db.query(Media).filter_by(room_id=room.id).one()
        self.assertEqual(room.media_provider, "vimeo")
        self.assertEqual(media.url, "https://vimeo.com/123456789/abcDEF12")

    def test_private_room_rejects_guest_join(self):
        room = create_room(
            self.db,
            RoomCreate(name="Sala privada", is_private=True),
            self.host,
        )
        with self.assertRaises(GuestNotAllowedError):
            join_room(self.db, room.code, guest_name="Visitante")

    def test_private_room_requires_invite_for_new_account_membership(self):
        room = create_room(self.db, RoomCreate(name="Sala privada", is_private=True), self.host)
        visitor = User(username="Visitante", password_hash="account")
        self.db.add(visitor)
        self.db.commit()

        with self.assertRaises(RoomInviteRequiredError):
            join_room(self.db, room.code, user=visitor)

        joined = join_room(self.db, room.code, user=visitor, invite_authorized=True)
        self.assertEqual(joined.id, room.id)


if __name__ == "__main__":
    unittest.main()
