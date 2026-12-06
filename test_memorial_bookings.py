import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import app as application


class MemorialBookingTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.originals = {
            'rate_limit_db': application.LOGIN_RATE_LIMIT_DB,
            'resend_api_key': application.RESEND_API_KEY,
        }
        application.LOGIN_RATE_LIMIT_DB = Path(self.temp_dir.name) / 'rate-limits.sqlite3'
        application.RESEND_API_KEY = 'test-key'
        self.client = application.app.test_client()

    def tearDown(self):
        application.LOGIN_RATE_LIMIT_DB = self.originals['rate_limit_db']
        application.RESEND_API_KEY = self.originals['resend_api_key']
        self.temp_dir.cleanup()

    @staticmethod
    def payload(**overrides):
        data = {
            'name': 'Amina Test',
            'email': 'amina@example.com',
            'phone': '+387 61 000 000',
            'visitor_type': 'school',
            'visit_datetime': '2027-03-15T10:30',
            'visitor_count': 24,
            'notes': '<script>alert(1)</script>',
            'website': '',
        }
        data.update(overrides)
        return data

    def test_booking_email_is_structured_escaped_and_sent_to_official_address(self):
        with patch.object(application.resend.Emails, 'send', return_value={'id': 'test'}) as send_email:
            response = self.client.post('/api/spomen-soba/book', json=self.payload())

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json['ok'])
        email = send_email.call_args.args[0]
        self.assertEqual(email['to'], 'zeleneberetke.savezmladihsg@gmail.com')
        self.assertEqual(email['reply_to'], 'amina@example.com')
        self.assertIn('Školska ekskurzija', email['html'])
        self.assertIn('&lt;script&gt;', email['html'])
        self.assertNotIn('<script>', email['html'])

    def test_required_fields_and_invalid_optional_values_are_rejected(self):
        missing_phone = self.client.post(
            '/api/spomen-soba/book',
            json=self.payload(phone='')
        )
        self.assertEqual(missing_phone.status_code, 400)

        invalid_count = self.client.post(
            '/api/spomen-soba/book',
            json=self.payload(visitor_count='0')
        )
        self.assertEqual(invalid_count.status_code, 400)

        invalid_type = self.client.post(
            '/api/spomen-soba/book',
            json=self.payload(visitor_type='unknown')
        )
        self.assertEqual(invalid_type.status_code, 400)

    def test_resend_failure_returns_json_server_error(self):
        with patch.object(application.resend.Emails, 'send', side_effect=RuntimeError('provider unavailable')):
            response = self.client.post('/api/spomen-soba/book', json=self.payload())

        self.assertEqual(response.status_code, 500)
        self.assertFalse(response.json['ok'])
        self.assertIn('error', response.json)


if __name__ == '__main__':
    unittest.main()
