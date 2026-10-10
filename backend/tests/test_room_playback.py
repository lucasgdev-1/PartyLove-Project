import unittest
from datetime import datetime, timedelta, timezone

from test_room_queue import RoomSocketFixture
from app.ws import rooms


class PlaybackTests(RoomSocketFixture, unittest.IsolatedAsyncioTestCase):
    async def test_host_play_and_pause_reach_guest_with_sender(self):
        host, _ = await self.connect('host')
        media_id = await self.add(host, 'https://youtu.be/M7lc1UVf-VE')
        await self.start(host, media_id)
        guest, _ = await self.connect('guest')
        for kind in ('player_play', 'player_pause'):
            await host.incoming.put({'type': kind, 'mediaId': media_id, 'position': 12})
            received = await guest.receive_type(kind)
            self.assertEqual(received['username'], 'Host')
            self.assertEqual(received['actorId'], 'user:1')
            self.assertAlmostEqual(received['position'], 12, delta=0.2)

    async def test_heartbeat_drift_is_clamped_to_projected_server_playhead(self):
        rooms._playback_state['TEST'] = {
            'position': 10, 'playing': True,
            'updated_at': datetime.now(timezone.utc) - timedelta(seconds=1),
        }

        clamped = rooms._clamp_stale_position('TEST', {'type': 'player_sync', 'position': 10.3})

        self.assertAlmostEqual(clamped['position'], 11, delta=0.2)

    async def test_guest_database_row_does_not_grant_playback_controls(self):
        guest, _ = await self.connect('guest')
        await guest.incoming.put({'type': 'player_play', 'position': 30})
        # An allowed event confirms that the preceding command was processed.
        await guest.incoming.put({'type': 'emoji_reaction', 'emoji': '🔥'})
        await guest.receive_type('emoji_reaction')
        self.assertFalse(rooms._get_playback('TEST')['playing'])
        self.assertEqual(rooms._get_playback('TEST')['position'], 0)

    async def test_joining_playing_room_receives_elapsed_position(self):
        rooms._playback_state['TEST'] = {
            'position': 10, 'playing': True,
            'updated_at': datetime.now(timezone.utc) - timedelta(seconds=4),
        }
        _, state = await self.connect('guest')
        self.assertTrue(state['playback']['playing'])
        self.assertAlmostEqual(state['playback']['position'], 14, delta=0.2)

    async def test_paused_room_position_does_not_advance(self):
        rooms._playback_state['TEST'] = {
            'position': 10, 'playing': False,
            'updated_at': datetime.now(timezone.utc) - timedelta(seconds=4),
        }
        _, state = await self.connect('guest')
        self.assertEqual(state['playback']['position'], 10)
        self.assertFalse(state['playback']['playing'])
