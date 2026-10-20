import unittest

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base
from app.models import RoomReport, User
from app.schemas.room import RoomCreate
from app.services.room_report_service import RoomReportError, create_room_report, list_room_reports, review_room_report
from app.services.room_service import create_room, join_room


class RoomReportTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite://", poolclass=StaticPool)
        Base.metadata.create_all(self.engine)
        self.db = sessionmaker(bind=self.engine, autoflush=False)()
        self.host = User(username="Host", password_hash="hash")
        self.member = User(username="Member", password_hash="hash")
        self.other = User(username="Other", password_hash="hash")
        self.guest = User(username="Guest", password_hash=None)
        self.db.add_all([self.host, self.member, self.other, self.guest])
        self.db.commit()
        self.room = create_room(self.db, RoomCreate(name="Report room"), self.host)
        join_room(self.db, self.room.code, user=self.member)

    def tearDown(self):
        self.db.close()
        self.engine.dispose()

    def test_member_can_report_room_or_a_participant_and_host_can_review(self):
        report = create_room_report(self.db, self.member, self.room.code, "harassment", "Detalhes da denúncia", self.host.id)
        self.assertEqual(report.target_username, "Host")
        self.assertEqual(report.status, "pending")
        self.assertEqual(list_room_reports(self.db, self.host, self.room.code)[0]["reporter_username"], "Member")
        result = review_room_report(self.db, self.host, report.id, "reviewed")
        self.assertEqual(result["status"], "reviewed")
        self.assertEqual(self.db.query(RoomReport).filter_by(id=report.id).one().reviewed_by, self.host.id)

    def test_room_report_does_not_need_a_participant_target(self):
        report = create_room_report(self.db, self.member, self.room.code, "spam", None)
        self.assertIsNone(report.target_user_id)
        self.assertIsNone(report.details)

    def test_report_requires_room_membership_valid_target_and_registered_account(self):
        with self.assertRaises(RoomReportError):
            create_room_report(self.db, self.other, self.room.code, "spam", None)
        with self.assertRaises(RoomReportError):
            create_room_report(self.db, self.member, self.room.code, "spam", None, self.other.id)
        with self.assertRaises(RoomReportError):
            create_room_report(self.db, self.member, self.room.code, "spam", None, self.member.id)
        with self.assertRaises(RoomReportError):
            create_room_report(self.db, self.guest, self.room.code, "spam", None)

    def test_only_host_can_review_and_duplicate_pending_reports_are_rejected(self):
        report = create_room_report(self.db, self.member, self.room.code, "inappropriate", None)
        with self.assertRaises(RoomReportError):
            create_room_report(self.db, self.member, self.room.code, "inappropriate", None)
        with self.assertRaises(RoomReportError):
            list_room_reports(self.db, self.member, self.room.code)
        with self.assertRaises(RoomReportError):
            review_room_report(self.db, self.member, report.id, "dismissed")


if __name__ == "__main__":
    unittest.main()
