import unittest
from datetime import datetime, timedelta, timezone

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base
from app.models import FriendRequest, Friendship, RoomInvite, RoomParticipant, User, UserBlock
from app.api.social import get_social_user
from app.schemas.room import RoomCreate
from app.services.room_service import GuestNotAllowedError, create_room, join_room
from app.services.social_service import (
    SocialError,
    accept_friend_request,
    accept_room_invite,
    block_user,
    create_room_invite,
    dismiss_or_revoke_room_invite,
    is_blocked,
    list_friend_requests,
    list_friends,
    list_room_invites,
    send_friend_request,
)


class SocialServiceTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite://", poolclass=StaticPool)
        Base.metadata.create_all(self.engine)
        self.db = sessionmaker(bind=self.engine, autoflush=False)()
        self.alice = User(username="Alice", password_hash="account")
        self.bob = User(username="Bob", password_hash="account")
        self.carol = User(username="Carol", password_hash="account")
        self.guest = User(username="Guest", password_hash=None)
        self.db.add_all([self.alice, self.bob, self.carol, self.guest])
        self.db.commit()

    def tearDown(self):
        self.db.close()
        self.engine.dispose()

    def make_friends(self, first=None, second=None):
        first = first or self.alice
        second = second or self.bob
        result = send_friend_request(self.db, first, second.username)
        pending = list_friend_requests(self.db, second.id)["incoming"]
        return accept_friend_request(self.db, second, pending[0]["id"])

    def test_friend_request_acceptance_and_reciprocal_request(self):
        created = send_friend_request(self.db, self.alice, "Bob")
        self.assertEqual(created["status"], "pending")
        self.assertIn("request_id", created)
        incoming = list_friend_requests(self.db, self.bob.id)["incoming"]
        self.assertEqual(incoming[0]["id"], created["request_id"])
        self.assertEqual(incoming[0]["user_id"], self.alice.id)

        accepted = accept_friend_request(self.db, self.bob, created["request_id"])
        self.assertEqual(accepted["status"], "accepted")
        self.assertEqual([friend["user_id"] for friend in list_friends(self.db, self.alice.id)], [self.bob.id])
        self.assertEqual(self.db.query(FriendRequest).count(), 0)

        auto_accepted = send_friend_request(self.db, self.carol, "Alice")
        self.assertEqual(auto_accepted["status"], "pending")
        reverse = send_friend_request(self.db, self.alice, "Carol")
        self.assertEqual(reverse["status"], "accepted")
        self.assertTrue(any(friend["user_id"] == self.carol.id for friend in list_friends(self.db, self.alice.id)))

    def test_guest_self_and_unknown_accounts_cannot_be_friend_targets(self):
        with self.assertRaises(SocialError):
            send_friend_request(self.db, self.alice, "Guest")
        with self.assertRaises(SocialError):
            send_friend_request(self.db, self.alice, "Alice")
        with self.assertRaises(SocialError):
            send_friend_request(self.db, self.alice, "Nobody")

    def test_social_dependency_rejects_guest_accounts(self):
        self.assertIs(get_social_user(self.alice), self.alice)
        from fastapi import HTTPException
        with self.assertRaises(HTTPException) as error:
            get_social_user(self.guest)
        self.assertEqual(error.exception.status_code, 403)

    def test_block_cancels_friendship_and_pending_requests_and_prevents_contact(self):
        self.make_friends()
        block_user(self.db, self.alice, "Bob")
        self.assertTrue(is_blocked(self.db, self.bob.id, self.alice.id))
        self.assertEqual(self.db.query(Friendship).count(), 0)
        with self.assertRaises(SocialError):
            send_friend_request(self.db, self.bob, "Alice")

        send_friend_request(self.db, self.carol, "Alice")
        block_user(self.db, self.alice, "Carol")
        self.assertEqual(self.db.query(FriendRequest).filter_by(sender_id=self.carol.id).count(), 0)

    def test_private_room_friend_invite_acceptance_adds_membership(self):
        self.make_friends()
        room = create_room(self.db, RoomCreate(name="Privada", is_private=True), self.alice)
        invite = create_room_invite(self.db, self.alice, room.code, self.bob.id)
        incoming = list_room_invites(self.db, self.bob.id)
        self.assertEqual(incoming[0]["id"], invite["id"])
        self.assertEqual(incoming[0]["room_code"], room.code)

        accepted = accept_room_invite(self.db, self.bob, invite["id"])
        self.assertEqual(accepted, {"room_code": room.code, "status": "accepted"})
        self.assertIsNotNone(self.db.query(RoomParticipant).filter_by(room_id=room.id, user_id=self.bob.id).first())
        self.assertEqual(self.db.query(RoomInvite).filter_by(id=invite["id"]).one().status, "accepted")

    def test_host_can_send_direct_friend_invite_to_public_room(self):
        self.make_friends()
        room = create_room(self.db, RoomCreate(name="Aberta"), self.alice)
        invite = create_room_invite(self.db, self.alice, room.code, self.bob.id)
        self.assertEqual(invite["status"], "pending")
        self.assertEqual(list_room_invites(self.db, self.bob.id)[0]["room_code"], room.code)

    def test_room_invite_requires_host_existing_friend_and_unblocked_account(self):
        room = create_room(self.db, RoomCreate(name="Privada", is_private=True), self.alice)
        with self.assertRaises(SocialError):
            create_room_invite(self.db, self.alice, room.code, self.bob.id)
        with self.assertRaises(SocialError):
            create_room_invite(self.db, self.carol, room.code, self.bob.id)
        with self.assertRaises(SocialError):
            create_room_invite(self.db, self.alice, room.code, self.guest.id)
        self.make_friends()
        block_user(self.db, self.bob, "Alice")
        with self.assertRaises(SocialError):
            create_room_invite(self.db, self.alice, room.code, self.bob.id)

    def test_invite_can_be_dismissed_revoked_and_expires(self):
        self.make_friends()
        room = create_room(self.db, RoomCreate(name="Privada", is_private=True), self.alice)
        invite = create_room_invite(self.db, self.alice, room.code, self.bob.id)
        self.assertEqual(dismiss_or_revoke_room_invite(self.db, self.bob.id, invite["id"])["status"], "dismissed")
        with self.assertRaises(SocialError):
            accept_room_invite(self.db, self.bob, invite["id"])

        invite = create_room_invite(self.db, self.alice, room.code, self.bob.id)
        self.assertEqual(dismiss_or_revoke_room_invite(self.db, self.alice.id, invite["id"])["status"], "revoked")
        with self.assertRaises(SocialError):
            accept_room_invite(self.db, self.bob, invite["id"])

        invite = create_room_invite(self.db, self.alice, room.code, self.bob.id)
        row = self.db.query(RoomInvite).filter_by(id=invite["id"]).one()
        row.expires_at = datetime.now(timezone.utc) - timedelta(seconds=1)
        self.db.commit()
        with self.assertRaises(SocialError) as error:
            accept_room_invite(self.db, self.bob, invite["id"])
        self.assertEqual(error.exception.status_code, 410)

    def test_friend_visibility_allows_current_friend_only(self):
        self.make_friends()
        room = create_room(self.db, RoomCreate(name="Amigos"), self.alice)
        room.visibility = "friends"
        room.is_private = True
        self.db.commit()

        self.assertEqual(join_room(self.db, room.code, user=self.bob).id, room.id)
        with self.assertRaises(GuestNotAllowedError):
            join_room(self.db, room.code, user=self.carol)
        with self.assertRaises(GuestNotAllowedError):
            join_room(self.db, room.code, guest_name="NovoGuest")
        block_user(self.db, self.alice, "Bob")
        with self.assertRaises(GuestNotAllowedError):
            join_room(self.db, room.code, user=self.bob)


if __name__ == "__main__":
    unittest.main()
