import asyncio
import unittest
from unittest.mock import AsyncMock, patch

from fastapi import WebSocketDisconnect
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base
from app.models import DriveMediaImport, GoogleDriveConnection, Media, PlaybackState, QueueVote, Room, RoomParticipant, User
from app.services import google_drive_service
from app.ws import rooms


class Socket:
    def __init__(self):
        self.incoming = asyncio.Queue()
        self.outgoing = asyncio.Queue()

    async def accept(self):
        pass

    async def close(self, code=1000, reason=""):
        await self.outgoing.put({"type": "closed", "code": code, "reason": reason})

    async def send_json(self, payload):
        await self.outgoing.put(payload)

    async def receive_json(self):
        payload = await self.incoming.get()
        if payload is None:
            raise WebSocketDisconnect()
        return payload

    async def receive_type(self, kind):
        async def receive():
            while True:
                payload = await self.outgoing.get()
                if payload["type"] == kind:
                    return payload
        return await asyncio.wait_for(receive(), timeout=2)


class RoomSocketFixture:
    async def asyncSetUp(self):
        self.engine = create_engine("sqlite://", poolclass=StaticPool)
        @event.listens_for(self.engine, "connect")
        def enable_foreign_keys(connection, _):
            connection.execute("PRAGMA foreign_keys=ON")
        Base.metadata.create_all(self.engine)
        self.sessions = sessionmaker(bind=self.engine, autoflush=False)
        with self.sessions() as db:
            db.add_all([
                User(id=1, username="Host", password_hash="account"),
                User(id=2, username="Member", password_hash="account"),
                User(id=3, username="Guest", password_hash=None),
            ])
            db.flush()
            db.add(Room(id=1, code="TEST", name="Test", host_id=1, is_private=False, media_provider="youtube"))
            db.flush()
            db.add_all([RoomParticipant(room_id=1, user_id=i, role="host" if i == 1 else "guest") for i in (1, 2, 3)])
            db.add(PlaybackState(room_id=1, position=0, playing=False))
            db.commit()
        payloads = {
            "host": {"sub": "1", "actor": "user"},
            "member": {"sub": "2", "actor": "user"},
            "guest": {"sub": "3", "actor": "guest", "room": "TEST", "jti": "guest-session"},
        }
        self.decode = patch.object(rooms, "decode_access_token", side_effect=lambda token: payloads.get(token))
        self.decode.start()
        self.manager_patch = patch.object(rooms, "manager", rooms.ConnectionManager())
        self.manager_patch.start()
        rooms._playback_state.clear()
        self.clients = []

    async def asyncTearDown(self):
        for socket, task, db in self.clients:
            await socket.incoming.put(None)
            await asyncio.wait_for(task, timeout=2)
            db.close()
        for task in rooms.manager._leave_tasks.values():
            task.cancel()
        self.decode.stop()
        self.manager_patch.stop()
        rooms._playback_state.clear()
        self.engine.dispose()

    async def connect(self, token):
        db = self.sessions()
        socket = Socket()
        task = asyncio.create_task(rooms.ws_room(socket, "TEST", token, db))
        self.clients.append((socket, task, db))
        return socket, await socket.receive_type("room_state")

    async def add(self, socket, url="https://youtu.be/M7lc1UVf-VE?si=share", title="Test video"):
        await socket.incoming.put({"type": "queue_add", "url": url, "title": title})
        state = await socket.receive_type("queue_state")
        return next(item["id"] for item in state["items"] if item["title"] == title)

    async def start(self, socket, media_id):
        await socket.incoming.put({"type": "queue_start_next", "mediaId": media_id})
        changed = await socket.receive_type("media_changed")
        await socket.receive_type("queue_state")
        return changed

class RoomQueueTests(RoomSocketFixture, unittest.IsolatedAsyncioTestCase):
    async def test_reconnecting_same_identity_closes_the_previous_socket(self):
        manager = rooms.ConnectionManager()
        first = Socket()
        second = Socket()
        await manager.connect("TEST", first, "Host", "user:1", {"id": "user:1"})
        await manager.connect("TEST", second, "Host", "user:1", {"id": "user:1"})

        replaced = await asyncio.wait_for(first.outgoing.get(), timeout=1)
        self.assertEqual(replaced["type"], "closed")
        self.assertEqual(replaced["code"], 4001)
        self.assertEqual(manager.online_usernames("TEST"), ["Host"])

    async def test_replaced_socket_cannot_publish_a_stale_queue_command(self):
        old_socket, _ = await self.connect("host")
        current_socket, _ = await self.connect("host")

        await old_socket.incoming.put({
            "type": "queue_add",
            "url": "https://youtu.be/M7lc1UVf-VE",
            "title": "stale command",
        })
        await asyncio.sleep(0.05)
        with self.sessions() as db:
            self.assertEqual(db.query(Media).count(), 0)

        media_id = await self.add(current_socket, title="current command")
        self.assertIsInstance(media_id, int)

    async def test_youtube_queue_and_play_pause_reach_guest(self):
        host, _ = await self.connect("host")
        guest, _ = await self.connect("guest")
        media_id = await self.add(host)
        queued = await guest.receive_type("queue_state")
        self.assertEqual(queued["items"][0]["type"], "youtube")
        self.assertEqual(queued["items"][0]["videoId"], "M7lc1UVf-VE")
        changed = await self.start(host, media_id)
        self.assertTrue(changed["playing"])
        await guest.receive_type("media_changed")
        for kind in ("player_pause", "player_play"):
            await host.incoming.put({"type": kind, "mediaId": media_id, "position": 12})
            message = await guest.receive_type(kind)
            self.assertAlmostEqual(message["position"], 12, places=2)
            self.assertEqual(message["mediaId"], media_id)
            self.assertEqual(message["username"], "Host")

    async def test_google_drive_file_is_imported_and_broadcast_in_the_room_queue(self):
        with self.sessions() as db:
            room = db.query(Room).filter_by(code="TEST").one()
            room.media_provider = "google_drive"
            db.add(GoogleDriveConnection(
                user_id=1,
                refresh_token_encrypted="encrypted-token",
                scopes="drive.readonly",
            ))
            db.commit()

        host, _ = await self.connect("host")
        guest, _ = await self.connect("guest")
        file_id = "private-drive-file-123"
        metadata = {
            "id": file_id,
            "name": "Filme da noite.mp4",
            "mime_type": "video/mp4",
            "size_bytes": 1234,
        }
        with (
            patch.object(google_drive_service, "require_integration_config"),
            patch.object(google_drive_service, "refresh_access_token", new=AsyncMock(return_value="short-lived-token")),
            patch.object(google_drive_service, "fetch_drive_file", new=AsyncMock(return_value=metadata)) as fetch_file,
        ):
            await host.incoming.put({
                "type": "queue_add",
                "fileId": file_id,
                "googleDriveConsent": True,
            })
            host_queue = await host.receive_type("queue_state")
            guest_queue = await guest.receive_type("queue_state")

        self.assertEqual(host_queue["items"][0]["type"], "google_drive")
        self.assertEqual(host_queue["items"][0]["title"], metadata["name"])
        self.assertIsNone(host_queue["items"][0]["url"])
        self.assertEqual(guest_queue, host_queue)
        self.assertNotIn(file_id, str(host_queue))
        fetch_file.assert_awaited_once_with(file_id, "short-lived-token")
        with self.sessions() as db:
            media = db.query(Media).one()
            job = db.query(DriveMediaImport).one()
            self.assertEqual(media.type, "google_drive")
            self.assertEqual(media.url, "pending")
            self.assertEqual(job.selected_by_user_id, 1)
            self.assertEqual(job.source_file_id, file_id)
            self.assertEqual(job.status, "queued")

    async def test_google_drive_queue_add_requires_explicit_copy_consent(self):
        with self.sessions() as db:
            room = db.query(Room).filter_by(code="TEST").one()
            room.media_provider = "google_drive"
            db.commit()
        host, _ = await self.connect("host")

        with patch.object(google_drive_service, "fetch_drive_file", new=AsyncMock()) as fetch_file:
            await host.incoming.put({"type": "queue_add", "fileId": "private-drive-file-123"})
            error = await host.receive_type("queue_error")

        self.assertIn("autorize", error["message"].lower())
        fetch_file.assert_not_awaited()
        with self.sessions() as db:
            self.assertEqual(db.query(Media).count(), 0)

    async def test_google_drive_queue_add_requires_a_connected_account(self):
        with self.sessions() as db:
            room = db.query(Room).filter_by(code="TEST").one()
            room.media_provider = "google_drive"
            db.commit()
        host, _ = await self.connect("host")

        with patch.object(google_drive_service, "fetch_drive_file", new=AsyncMock()) as fetch_file:
            await host.incoming.put({
                "type": "queue_add",
                "fileId": "private-drive-file-123",
                "googleDriveConsent": True,
            })
            error = await host.receive_type("queue_error")

        self.assertIn("conecte sua conta google", error["message"].lower())
        fetch_file.assert_not_awaited()
        with self.sessions() as db:
            self.assertEqual(db.query(Media).count(), 0)

    async def test_guest_cannot_add_google_drive_queue_items(self):
        with self.sessions() as db:
            room = db.query(Room).filter_by(code="TEST").one()
            room.media_provider = "google_drive"
            db.add(GoogleDriveConnection(
                user_id=1,
                refresh_token_encrypted="encrypted-token",
                scopes="drive.readonly",
            ))
            db.commit()
        guest, _ = await self.connect("guest")

        with (
            patch.object(google_drive_service, "require_integration_config") as require_config,
            patch.object(google_drive_service, "fetch_drive_file", new=AsyncMock()) as fetch_file,
        ):
            await guest.incoming.put({
                "type": "queue_add",
                "fileId": "private-drive-file-123",
                "googleDriveConsent": True,
            })
            await asyncio.sleep(0.05)

        require_config.assert_not_called()
        fetch_file.assert_not_awaited()
        with self.sessions() as db:
            self.assertEqual(db.query(Media).count(), 0)

    async def test_guest_joining_after_host_started_gets_current_media_and_playhead(self):
        host, _ = await self.connect("host")
        media_id = await self.add(host)
        await self.start(host, media_id)

        _, state = await self.connect("guest")

        self.assertEqual(state["queue"]["current"]["id"], media_id)
        self.assertEqual(state["queue"]["current"]["videoId"], "M7lc1UVf-VE")
        self.assertTrue(state["playback"]["playing"])

    async def test_stale_other_participant_heartbeat_cannot_undo_pause(self):
        host, _ = await self.connect("host")
        media_id = await self.add(host)
        await self.start(host, media_id)
        member, _ = await self.connect("member")

        await member.incoming.put({"type": "player_pause", "mediaId": media_id, "position": 18})
        paused = await host.receive_type("player_pause")
        sender_confirmation = await member.receive_type("player_pause")
        self.assertEqual(paused["username"], "Member")
        self.assertEqual(sender_confirmation["username"], "Member")
        self.assertFalse(rooms._get_playback("TEST")["playing"])

        # Simulate a heartbeat already queued by the host before it received
        # the member's pause. It must not resume the room.
        await host.incoming.put({
            "type": "player_sync", "mediaId": media_id,
            "position": 18, "playing": True,
        })
        await asyncio.sleep(0.05)
        self.assertFalse(rooms._get_playback("TEST")["playing"])

        # The participant who made the latest explicit control remains the
        # playback controller and may continue sending authoritative heartbeats.
        await member.incoming.put({"type": "player_play", "mediaId": media_id, "position": 18})
        resumed = await host.receive_type("player_play")
        self.assertEqual(resumed["username"], "Member")
        await member.incoming.put({
            "type": "player_sync", "mediaId": media_id,
            "position": 20, "playing": True,
        })
        await host.receive_type("player_sync")
        self.assertTrue(rooms._get_playback("TEST")["playing"])

    async def test_invalid_url_returns_error_without_dropping_connection(self):
        host, _ = await self.connect("host")
        await host.incoming.put({"type": "queue_add", "url": "https://youtube.com/playlist?list=only"})
        message = await host.receive_type("queue_error")
        self.assertIn("playlist", message["message"])
        self.assertIsInstance(await self.add(host), int)

    async def test_guest_vote_survives_reconnect_and_changes_without_duplication(self):
        host, _ = await self.connect("host")
        first = await self.add(host, title="First")
        second = await self.add(host, "https://youtube.com/watch?v=dQw4w9WgXcQ", title="Second")
        guest, _ = await self.connect("guest")
        await guest.incoming.put({"type": "queue_vote", "mediaId": first})
        voted = await guest.receive_type("queue_state")
        self.assertEqual(voted["items"][0]["votes"], 1)
        guest_again, state = await self.connect("guest")
        self.assertEqual(state["queue"]["items"][0]["votes"], 1)
        await guest_again.incoming.put({"type": "queue_vote", "mediaId": second})
        updated = await guest_again.receive_type("queue_state")
        self.assertEqual(updated["items"][0]["id"], second)
        self.assertEqual(sum(item["votes"] for item in updated["items"]), 1)
        with self.sessions() as db:
            self.assertEqual(db.query(QueueVote).count(), 1)

    async def test_guest_cannot_control_and_member_cannot_start_next(self):
        host, _ = await self.connect("host")
        media_id = await self.add(host)
        await self.start(host, media_id)
        member, _ = await self.connect("member")
        await member.incoming.put({"type": "queue_start_next", "mediaId": media_id})
        await member.receive_type("queue_error")
        guest, _ = await self.connect("guest")
        await guest.incoming.put({"type": "player_pause", "mediaId": media_id, "position": 100})
        await guest.incoming.put({"type": "emoji_reaction", "emoji": "🔥"})
        await guest.receive_type("emoji_reaction")
        self.assertTrue(rooms._get_playback("TEST")["playing"])
        self.assertLess(rooms._get_playback("TEST")["position"], 2)

    async def test_auto_advance_countdown_is_broadcast_and_only_host_can_cancel(self):
        host, _ = await self.connect("host")
        await self.add(host, title="Current")
        next_id = await self.add(host, "https://youtube.com/watch?v=dQw4w9WgXcQ", title="Next")
        member, _ = await self.connect("member")

        await host.incoming.put({"type": "queue_autoadvance_start", "mediaId": next_id})
        host_countdown = await host.receive_type("queue_autoadvance_countdown")
        member_countdown = await member.receive_type("queue_autoadvance_countdown")
        self.assertEqual(host_countdown["mediaId"], next_id)
        self.assertEqual(member_countdown["title"], "Next")
        self.assertGreater(host_countdown["endsAt"], 0)

        await member.incoming.put({"type": "queue_autoadvance_cancel"})
        denied = await member.receive_type("queue_error")
        self.assertIn("anfitrião", denied["message"])

        await host.incoming.put({"type": "queue_autoadvance_cancel"})
        await host.receive_type("queue_autoadvance_cancelled")
        await member.receive_type("queue_autoadvance_cancelled")

    async def test_switching_media_drops_old_events_and_does_not_requeue_previous_video(self):
        host, _ = await self.connect("host")
        first = await self.add(host, title="First")
        second = await self.add(host, "https://youtube.com/watch?v=dQw4w9WgXcQ", title="Second")
        await self.start(host, first)
        await self.start(host, second)
        await host.incoming.put({"type": "player_pause", "mediaId": first, "position": 99})
        await host.incoming.put({"type": "emoji_reaction", "emoji": "🔥"})
        await host.receive_type("emoji_reaction")
        self.assertTrue(rooms._get_playback("TEST")["playing"])
        self.assertLess(rooms._get_playback("TEST")["position"], 2)
        with self.sessions() as db:
            self.assertEqual(db.query(PlaybackState).first().media_id, second)
            self.assertIsNone(db.query(Media).filter(Media.id == first).first())

    async def test_restarting_playback_memory_recovers_youtube_and_playhead(self):
        host, _ = await self.connect("host")
        media_id = await self.add(host)
        await self.start(host, media_id)
        await host.incoming.put({"type": "player_pause", "mediaId": media_id, "position": 42})
        await host.incoming.put({"type": "emoji_reaction", "emoji": "🔥"})
        await host.receive_type("emoji_reaction")
        rooms._playback_state.clear()
        _, state = await self.connect("guest")
        self.assertEqual(state["queue"]["current"]["type"], "youtube")
        self.assertEqual(state["playback"]["position"], 42)
        self.assertFalse(state["playback"]["playing"])


if __name__ == "__main__":
    unittest.main()
