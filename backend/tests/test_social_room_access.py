import unittest
from unittest.mock import AsyncMock, patch

from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.rooms import get_room, join_room as join_room_endpoint, update_room_visibility
from app.core.database import Base
from app.core.security import create_access_token, create_guest_room_token, create_room_invite_token
from app.models import Friendship, Room, RoomParticipant, User
from app.schemas.room import RoomCreate, RoomJoin, RoomVisibilityUpdate
from app.services.room_service import create_room
from app.services.social_service import _pair
from app.ws.rooms import ws_room


class FriendsRoomAccessTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.engine = create_engine("sqlite://", poolclass=StaticPool)
        Base.metadata.create_all(self.engine)
        self.db = sessionmaker(bind=self.engine, autoflush=False)()
        self.host = User(username="Host", password_hash="account")
        self.friend = User(username="Friend", password_hash="account")
        self.other = User(username="Other", password_hash="account")
        self.guest = User(username="Guest", password_hash=None)
        self.db.add_all([self.host, self.friend, self.other, self.guest])
        self.db.commit()
        low_id, high_id = _pair(self.host.id, self.friend.id)
        self.db.add(Friendship(user_low_id=low_id, user_high_id=high_id))
        self.room = create_room(self.db, RoomCreate(name="Apenas amigos"), self.host)
        self.room.visibility = "friends"
        self.room.is_private = True
        self.db.add(RoomParticipant(room_id=self.room.id, user_id=self.friend.id, role="guest"))
        # A lingering membership must not bypass the current friends-only rule.
        self.db.add(RoomParticipant(room_id=self.room.id, user_id=self.other.id, role="guest"))
        self.db.commit()

    def tearDown(self):
        self.db.close()
        self.engine.dispose()

    def credentials(self, user):
        return HTTPAuthorizationCredentials(scheme="Bearer", credentials=create_access_token(user.id, user.username))

    def test_rest_room_details_require_host_friendship(self):
        self.assertEqual(get_room(self.room.code, self.credentials(self.friend), self.db).id, self.room.id)
        with self.assertRaises(HTTPException) as error:
            get_room(self.room.code, self.credentials(self.other), self.db)
        self.assertEqual(error.exception.status_code, 403)
        with self.assertRaises(HTTPException) as guest_error:
            get_room(self.room.code, self.credentials(self.guest), self.db)
        self.assertEqual(guest_error.exception.status_code, 403)

    def test_public_private_and_friends_room_rest_access(self):
        public_room = create_room(self.db, RoomCreate(name="Pública"), self.host)
        self.assertEqual(get_room(public_room.code, None, self.db).id, public_room.id)
        public_guest_join = join_room_endpoint(
            public_room.code, RoomJoin(guest_name="Visitante"), None, self.db,
        )
        self.assertIsNotNone(public_guest_join.guest_token)

        private_room = create_room(self.db, RoomCreate(name="Privada", is_private=True), self.host)
        with self.assertRaises(HTTPException) as guest_error:
            join_room_endpoint(private_room.code, RoomJoin(guest_name="Visitante"), None, self.db)
        self.assertEqual(guest_error.exception.status_code, 403)
        with self.assertRaises(HTTPException) as account_error:
            join_room_endpoint(private_room.code, RoomJoin(guest_name="Friend"), self.credentials(self.other), self.db)
        self.assertEqual(account_error.exception.status_code, 403)
        joined = join_room_endpoint(
            private_room.code,
            RoomJoin(guest_name="Friend", invite_token=create_room_invite_token(private_room.code)),
            self.credentials(self.other),
            self.db,
        )
        self.assertEqual(joined.code, private_room.code)

        friends_room = self.room
        friends_room.visibility = "friends"
        self.db.commit()
        friend_join = join_room_endpoint(friends_room.code, RoomJoin(guest_name="Friend"), self.credentials(self.friend), self.db)
        self.assertEqual(friend_join.code, friends_room.code)
        with self.assertRaises(HTTPException) as nonfriend_error:
            join_room_endpoint(friends_room.code, RoomJoin(guest_name="Other"), self.credentials(self.other), self.db)
        self.assertEqual(nonfriend_error.exception.status_code, 403)
        self.assertIn("lista de amigos", nonfriend_error.exception.detail)
        self.assertIn("solicitação de amizade", nonfriend_error.exception.detail)

    async def test_visibility_updates_keep_legacy_private_flag_consistent(self):
        for visibility, is_private in (("private", True), ("public", False), ("friends", True)):
            updated = await update_room_visibility(
                self.room.code, RoomVisibilityUpdate(visibility=visibility), self.db, self.host,
            )
            self.assertEqual(updated.visibility, visibility)
            self.assertEqual(updated.is_private, is_private)

    async def test_host_can_change_visibility_to_friends_and_keeps_private_flag(self):
        updated = await update_room_visibility(
            self.room.code,
            RoomVisibilityUpdate(visibility="friends"),
            self.db,
            self.host,
        )
        self.assertEqual(updated.visibility, "friends")
        self.assertTrue(updated.is_private)

    async def test_websocket_rejects_nonfriend_even_with_old_membership(self):
        websocket = object()
        token = create_access_token(self.other.id, self.other.username)
        with patch("app.ws.rooms._close_for_access_denied", new_callable=AsyncMock) as deny:
            await ws_room(websocket, self.room.code, token, self.db)
        deny.assert_awaited_once()
        self.assertIn("amigos", deny.await_args.args[1])

    async def test_websocket_rejects_guest_ticket_for_friends_room(self):
        token = create_guest_room_token(self.guest.id, self.room.code)
        self.db.add(RoomParticipant(room_id=self.room.id, user_id=self.guest.id, role="guest"))
        self.db.commit()
        with patch("app.ws.rooms._close_for_access_denied", new_callable=AsyncMock) as deny:
            await ws_room(object(), self.room.code, token, self.db)
        deny.assert_awaited_once()


if __name__ == "__main__":
    unittest.main()
