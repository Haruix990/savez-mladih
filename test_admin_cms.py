import io
import re
import tempfile
import unittest
from pathlib import Path

from PIL import Image

import app as application


class AdminCmsTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.originals = {
            'data_dir': application.DATA_DIR,
            'upload_dir': application.NEWS_UPLOAD_DIR,
            'admin_password': application.ADMIN_PASSWORD,
            'admin_password_hash': application.ADMIN_PASSWORD_HASH,
            'secret_key': application.app.secret_key,
            'login_rate_limit_db': application.LOGIN_RATE_LIMIT_DB,
            'supabase': application.supabase,
            'news_table': application.NEWS_TABLE,
        }
        root = Path(self.temp_dir.name)
        application.DATA_DIR = root / 'data'
        application.NEWS_UPLOAD_DIR = root / 'uploads'
        application.NEWS_UPLOAD_DIR.mkdir(parents=True)
        application.ADMIN_PASSWORD = 'test-admin-password'
        application.ADMIN_PASSWORD_HASH = ''
        application.app.secret_key = 'test-session-secret'
        application.LOGIN_RATE_LIMIT_DB = root / 'login-attempts.sqlite3'
        application.supabase = None
        application.NEWS_TABLE = ''
        self.client = application.app.test_client()

    def tearDown(self):
        application.DATA_DIR = self.originals['data_dir']
        application.NEWS_UPLOAD_DIR = self.originals['upload_dir']
        application.ADMIN_PASSWORD = self.originals['admin_password']
        application.ADMIN_PASSWORD_HASH = self.originals['admin_password_hash']
        application.app.secret_key = self.originals['secret_key']
        application.LOGIN_RATE_LIMIT_DB = self.originals['login_rate_limit_db']
        application.supabase = self.originals['supabase']
        application.NEWS_TABLE = self.originals['news_table']
        self.temp_dir.cleanup()

    def authenticate(self):
        with self.client.session_transaction() as session:
            session['admin_logged_in'] = True
            session['is_admin'] = True
            session['admin_csrf_token'] = 'test-csrf-token'

    def test_live_server_origin_can_read_public_cms_news(self):
        origin = 'http://127.0.0.1:8765'
        self.assertIn(origin, application.DEV_CORS_ORIGINS)
        if application.DEV_ALLOW_CORS:
            response = self.client.get('/api/news', headers={'Origin': origin})
            self.assertEqual(response.headers.get('Access-Control-Allow-Origin'), origin)

    def test_public_site_can_read_admin_news_api_without_enabling_write_cors(self):
        public_origin = 'https://smzeleneberetkesg.onrender.com'
        allowed = self.client.get('/api/news', headers={'Origin': public_origin})
        self.assertEqual(allowed.headers.get('Access-Control-Allow-Origin'), public_origin)
        self.assertEqual(allowed.headers.get('Access-Control-Allow-Methods'), 'GET')
        self.assertEqual(allowed.headers.get('Cache-Control'), 'no-store')
        homepage_response = self.client.get('/')
        homepage = homepage_response.get_data(as_text=True)
        homepage_response.close()
        self.assertIn(
            '<meta name="news-api-origin" content="https://savez-mladih-admin-panel.onrender.com">',
            homepage,
        )

        rejected = self.client.get('/api/news', headers={'Origin': 'https://untrusted.example'})
        self.assertIsNone(rejected.headers.get('Access-Control-Allow-Origin'))

    def test_login_requires_csrf_and_protects_dashboard(self):
        self.assertEqual(self.client.get('/admin/dashboard').status_code, 302)
        login_page = self.client.get('/admin/login')
        csrf = re.search(rb'name="csrf_token" value="([^"]+)"', login_page.data).group(1).decode()

        rejected = self.client.post('/admin/login', data={
            'csrf_token': 'invalid',
            'password': 'test-admin-password',
        })
        self.assertEqual(rejected.status_code, 400)

        accepted = self.client.post('/admin/login', data={
            'csrf_token': csrf,
            'password': 'test-admin-password',
        })
        self.assertEqual(accepted.status_code, 302)
        admin_state = self.client.get('/api/me')
        self.assertTrue(admin_state.json['csrf_token'])
        self.assertEqual(admin_state.headers['Cache-Control'], 'no-store')
        self.assertEqual(self.client.get('/admin/dashboard').status_code, 200)

    def test_editor_and_dashboard_use_the_main_site_categories(self):
        self.authenticate()
        expected = ['obavjestenje', 'humanitarna', 'aktivnosti', 'historija']
        editor_html = self.client.get('/admin/news/create').get_data(as_text=True)
        self.assertRegex(
            editor_html,
            r'<option value="published" selected>Objavljeno</option>',
        )
        editor_select = re.search(
            r'<select class="text-input" id="news-category"[^>]*>(.*?)</select>',
            editor_html,
            re.DOTALL,
        )
        self.assertIsNotNone(editor_select)
        self.assertEqual(
            re.findall(r'<option value="([^"]+)"', editor_select.group(1)),
            expected,
        )

        dashboard_html = self.client.get('/admin/dashboard').get_data(as_text=True)
        dashboard_select = re.search(
            r'<select name="category"[^>]*>(.*?)</select>',
            dashboard_html,
            re.DOTALL,
        )
        self.assertIsNotNone(dashboard_select)
        self.assertEqual(
            re.findall(r'<option value="([^"]+)"', dashboard_select.group(1)),
            expected,
        )

    def test_published_news_is_sanitized_and_view_count_is_session_deduplicated(self):
        self.authenticate()
        created = self.client.post('/admin/news/create', data={
            'csrf_token': 'test-csrf-token',
            'title': 'Sigurna vijest',
            'body': '<p>Važna <strong>poruka</strong></p><script>alert(1)</script>',
            'status': 'published',
            'category': 'aktivnosti',
            'author': 'Savez Mladih',
        })
        self.assertEqual(created.status_code, 302)

        public_news = self.client.get('/api/news').json
        self.assertEqual(len(public_news), 1)
        entry = public_news[0]
        self.assertEqual(entry['category'], 'aktivnosti')
        self.assertEqual(
            entry['category_label'],
            application.NEWS_CATEGORIES['aktivnosti'],
        )
        self.assertIn('<strong>poruka</strong>', entry['body'])
        self.assertNotIn('<script', entry['body'])

        self.assertEqual(
            self.client.post(f"/api/news/{entry['id']}/view").status_code,
            200,
        )
        self.client.post(f"/api/news/{entry['id']}/view")
        dashboard = self.client.get('/admin/dashboard')
        self.assertIn(b'>1</td>', dashboard.data)

    def test_draft_is_hidden_and_orphaned_uploaded_image_is_removed(self):
        self.authenticate()
        image_buffer = io.BytesIO()
        Image.new('RGB', (4, 4), color='green').save(image_buffer, format='PNG')
        image_buffer.seek(0)
        upload = self.client.post(
            '/admin/news/upload-image',
            data={
                'csrf_token': 'test-csrf-token',
                'image': (image_buffer, 'cover.png'),
            },
            content_type='multipart/form-data',
        )
        self.assertEqual(upload.status_code, 201)
        image_url = upload.json['image']
        image_path = application.NEWS_UPLOAD_DIR / image_url.rsplit('/', 1)[-1]
        self.assertTrue(image_path.exists())

        created = self.client.post('/admin/news/create', data={
            'csrf_token': 'test-csrf-token',
            'title': 'Interni nacrt',
            'body': '<p>Još nije za javnost.</p>',
            'image_url': image_url,
            'status': 'draft',
            'category': 'najave',
            'author': 'Savez Mladih',
        })
        self.assertEqual(created.status_code, 302)
        self.assertEqual(self.client.get('/api/news').json, [])
        entry = application.load_admin_news_entries()[0]

        deleted = self.client.post(
            f"/admin/news/delete/{entry['id']}",
            data={'csrf_token': 'test-csrf-token'},
        )
        self.assertEqual(deleted.status_code, 302)
        self.assertFalse(image_path.exists())

    def test_image_upload_rejects_unauthenticated_request(self):
        response = self.client.post('/admin/news/upload-image')
        self.assertEqual(response.status_code, 401)

    def test_legacy_session_mutations_require_csrf_before_saving_uploads(self):
        self.authenticate()
        image_buffer = io.BytesIO()
        Image.new('RGB', (4, 4), color='blue').save(image_buffer, format='PNG')
        image_content = image_buffer.getvalue()
        def form_data(include_csrf):
            data = {
                'title': 'Legacy vijest',
                'body': 'Tekst vijesti.',
                'image_file': (io.BytesIO(image_content), 'legacy.png'),
            }
            if include_csrf:
                data['csrf_token'] = 'test-csrf-token'
            return data

        rejected = self.client.post(
            '/api/news',
            data=form_data(False),
            content_type='multipart/form-data',
        )
        self.assertEqual(rejected.status_code, 401)
        self.assertEqual(list(application.NEWS_UPLOAD_DIR.iterdir()), [])

        accepted = self.client.post(
            '/api/news',
            data=form_data(True),
            content_type='multipart/form-data',
        )
        self.assertEqual(accepted.status_code, 200)
        self.assertEqual(len(list(application.NEWS_UPLOAD_DIR.iterdir())), 1)


if __name__ == '__main__':
    unittest.main()
