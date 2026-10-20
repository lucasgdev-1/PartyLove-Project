import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import MagicMock, patch

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base
from app.models import DriveMediaImport, GoogleDriveConnection, GoogleOAuthState, Media, Room, User
from app.workers import drive_media_import


class DriveMediaImportWorkerTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite://", poolclass=StaticPool)
        Base.metadata.create_all(self.engine)
        self.sessions = sessionmaker(bind=self.engine, autoflush=False)
        self.now = datetime.now(timezone.utc)
        with self.sessions() as db:
            db.add(User(id=1, username="Host", password_hash="hash"))
            db.flush()
            db.add(Room(id=1, code="DRIVE", name="Drive room", host_id=1))
            db.flush()
            db.add_all([
                Media(id=1, room_id=1, type="mp4", url="drive://1", title="Video"),
                Media(id=2, room_id=1, type="mp4", url="drive://2", title="Video 2"),
            ])
            db.flush()
            db.add(GoogleDriveConnection(
                user_id=1, refresh_token_encrypted="encrypted-token", scopes="drive.readonly",
            ))
            db.add_all([
                DriveMediaImport(
                    id=1, room_id=1, media_id=1, selected_by_user_id=1,
                    source_file_id="source-1", source_filename="video.mp4",
                    mime_type="video/mp4", size_bytes=10, status="ready",
                    storage_object_key="rooms/1/media/1/object-1",
                    ready_at=self.now - timedelta(hours=2),
                    expires_at=self.now - timedelta(seconds=1),
                ),
                DriveMediaImport(
                    id=2, room_id=1, media_id=2, selected_by_user_id=1,
                    source_file_id="source-2", source_filename="video-2.mp4",
                    mime_type="video/mp4", size_bytes=10, status="ready",
                    storage_object_key="rooms/1/media/2/object-2",
                    ready_at=self.now, expires_at=self.now + timedelta(hours=1),
                ),
                GoogleOAuthState(
                    id=1, user_id=1, state_hash="expired-state", pkce_verifier="verifier",
                    frontend_origin="http://localhost:3000",
                    created_at=self.now - timedelta(minutes=20),
                    expires_at=self.now - timedelta(minutes=10),
                ),
            ])
            db.commit()
        self.session_patch = patch.object(drive_media_import, "SessionLocal", self.sessions)
        self.session_patch.start()

    def tearDown(self):
        self.session_patch.stop()
        self.engine.dispose()

    def test_cleanup_removes_expired_media_and_oauth_state_only(self):
        with patch.object(drive_media_import, "media_storage") as storage:
            drive_media_import.cleanup_expired()

        storage.delete.assert_called_once_with("rooms/1/media/1/object-1")
        with self.sessions() as db:
            expired = db.query(DriveMediaImport).filter_by(id=1).one()
            still_valid = db.query(DriveMediaImport).filter_by(id=2).one()
            self.assertEqual(expired.status, "expired")
            self.assertIsNone(expired.storage_object_key)
            self.assertIsNotNone(expired.deleted_at)
            self.assertEqual(still_valid.status, "ready")
            self.assertEqual(still_valid.storage_object_key, "rooms/1/media/2/object-2")
            self.assertEqual(db.query(GoogleOAuthState).count(), 0)

    def test_cleanup_keeps_expired_media_ready_when_storage_delete_fails(self):
        with patch.object(drive_media_import.media_storage, "delete", side_effect=OSError("storage unavailable")):
            drive_media_import.cleanup_expired()

        with self.sessions() as db:
            expired = db.query(DriveMediaImport).filter_by(id=1).one()
            self.assertEqual(expired.status, "ready")
            self.assertEqual(expired.storage_object_key, "rooms/1/media/1/object-1")
            self.assertIsNone(expired.deleted_at)

    def test_retryable_import_failure_is_requeued_until_third_attempt(self):
        with self.sessions() as db:
            job = db.query(DriveMediaImport).filter_by(id=2).one()
            job.status = "importing"
            job.expires_at = None
            job.attempts = 1
            db.commit()

        with patch.object(drive_media_import, "SessionLocal", self.sessions):
            drive_media_import._fail(2, "import_failed", "Falha temporária.", retryable=True)

        with self.sessions() as db:
            job = db.query(DriveMediaImport).filter_by(id=2).one()
            self.assertEqual(job.status, "queued")
            self.assertEqual(job.attempts, 2)
            self.assertEqual(job.error_code, "import_failed")
            self.assertIsNone(job.progress_percent)

            drive_media_import._fail(2, "import_failed", "Falha temporária.", retryable=True)
            db.refresh(job)
            self.assertEqual(job.status, "failed")
            self.assertEqual(job.attempts, 3)
            self.assertEqual(job.safe_error_message, "Falha temporária.")

    def test_successful_import_publishes_media_and_sets_expiration(self):
        with self.sessions() as db:
            job = db.query(DriveMediaImport).filter_by(id=2).one()
            job.status = "queued"
            job.expires_at = None
            db.commit()

        response = MagicMock()
        response.iter_bytes.return_value = [b"12345", b"67890"]
        stream = MagicMock()
        stream.__enter__.return_value = response
        stream.__exit__.return_value = False

        with patch.object(drive_media_import, "_access_token", return_value="access-token"), \
             patch.object(drive_media_import.httpx, "stream", return_value=stream), \
             patch.object(drive_media_import, "_validate_codecs", return_value=42), \
             patch.object(drive_media_import.media_storage, "upload") as upload:
            self.assertTrue(drive_media_import.process_one())

        upload.assert_called_once()
        self.assertTrue(upload.call_args.args[1].startswith("rooms/1/media/2/"))
        with self.sessions() as db:
            job = db.query(DriveMediaImport).filter_by(id=2).one()
            self.assertEqual(job.status, "ready")
            self.assertEqual(job.progress_percent, 100)
            self.assertEqual(job.storage_object_key, upload.call_args.args[1])
            self.assertEqual(job.duration_seconds, 42)
            self.assertIsNotNone(job.ready_at)
            self.assertGreater(job.expires_at, job.ready_at)


if __name__ == "__main__":
    unittest.main()
