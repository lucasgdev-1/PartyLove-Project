import unittest

from app.core.security import create_room_invite_token, verify_room_invite_token


class RoomInviteTokenTests(unittest.TestCase):
    def test_invite_token_is_scoped_to_one_room(self):
        token = create_room_invite_token("abc123")

        self.assertTrue(verify_room_invite_token(token, "ABC123"))
        self.assertFalse(verify_room_invite_token(token, "OTHER1"))

    def test_account_and_guest_tokens_are_not_room_invites(self):
        from app.core.security import create_access_token, create_guest_room_token

        self.assertFalse(verify_room_invite_token(create_access_token(7, "User"), "ABC123"))
        self.assertFalse(verify_room_invite_token(create_guest_room_token(7, "ABC123"), "ABC123"))
        self.assertFalse(verify_room_invite_token("not-a-jwt", "ABC123"))


if __name__ == "__main__":
    unittest.main()
