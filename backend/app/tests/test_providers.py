import unittest
from unittest import mock
from app.integrations.providers import EmailService, CalendarService

class TestProvidersMock(unittest.TestCase):
    @mock.patch("app.integrations.providers.smtp_configured", return_value=False)
    def test_mock_email_dispatch(self, _):
        res = EmailService.send_email("cand@example.com", "Test Subject", "Body")
        self.assertIn("cand@example.com", res.get("recipient", ""))
        # No SMTP account in tests: the email is kept as a preview, and says so
        self.assertEqual(res.get("status"), "mock_sent")
        self.assertEqual(res.get("provider"), "preview")

    def test_mock_calendar_dispatch(self):
        res = CalendarService.create_meeting("Interview", "2026-11-27T10:00:00", "2026-11-27T11:00:00", "cand@example.com")
        self.assertEqual(res.get("status"), "confirmed")
        self.assertTrue(res.get("meeting_url", "").startswith("https://meet.jit.si/Lumora-Interview-"))

if __name__ == "__main__":
    unittest.main()
