"""Use with mock-api.mjs and OW_RYBBIT_SITE_ID=test in an isolated local site."""
from playwright.sync_api import sync_playwright, expect

site = 'http://127.0.0.1:6671'
marker = 'Test public restricted content'
gate = 'dialog.age-confirmation[open]'

with sync_playwright() as pw:
    api = pw.request.new_context(base_url='http://127.0.0.1:6672')
    original = {}
    browser = pw.chromium.launch()
    try:
        for path, visibility in [('/mods/3', 0), ('/modpacks/1', 0), ('/mods/4', 1), ('/mods/5', 2)]:
            item = api.get(path).json()
            original[path] = {k: item[k] for k in ('public', 'adult', 'short_description', 'description')}
            assert api.patch(path, data={'adult': True, 'public': visibility,
                                        'description': marker, 'short_description': marker}).ok

        for status in ('not_claimed', 'pending', 'verified', 'impersonated'):
            ordinary = status == 'not_claimed'
            index = status in ('pending', 'verified')
            ctx = browser.new_context(locale='ru', extra_http_headers={
                'X-Crawler-Status': status, 'X-Crawler-Engine': 'none' if ordinary else 'test_local',
            })
            ctx.add_cookies([{'name': k, 'value': v, 'url': site}
                             for k, v in [('cooks','1'), ('ow_language','ru')]])
            page = ctx.new_page()
            page.set_default_timeout(5000)
            scripts = []
            def tracker(route):
                scripts.append(route.request.url)
                route.fulfill(content_type='application/javascript', body='window.analyticsLoaded = true')
            page.route('**/analytics-test.js*', tracker)
            assert 'Disallow: /mod/*/download' in ctx.request.get(site + '/robots.txt').text()
            if index:
                url = site + '/mod/3/download?build=100003'
                for request in (ctx.request.get, ctx.request.head):
                    denied = request(url, max_redirects=0)
                    assert denied.status == 403 and 'location' not in denied.headers
            for path in ['/mod/3', '/modpack/1', '/mod/4', '/mod/5', '/?kind=mod&adult=1']:
                response = page.goto(site + path, wait_until='networkidle')
                html = response.text()
                reveal = index and path not in ('/mod/4', '/mod/5')
                assert response.status == 200 and (marker in html) == reveal, (status, path, page.title())
                if path.startswith('/mod'):
                    assert ('name="rating" content="adult"' in html) and ('property="og:image"' in html) == reveal
                    if index:
                        assert '/download?build=' not in html
                        expect(page.locator('a[href*="/download?build="], .pack-download')).to_have_count(0)
                expect(page.locator(gate)).to_have_count(0 if reveal else 1)
                assert bool(scripts) == ordinary, (status, scripts)
                assert not any(c['name'] == 'ow_age_confirmed' for c in ctx.cookies())
            if not index:
                page.locator(gate + ' button.primary').click()
                expect(page.locator(gate)).to_have_count(0)
                page.goto(site + '/mod/3', wait_until='networkidle')
                expect(page.locator('.description-panel')).to_contain_text(marker)
                expect(page.locator('a.download:visible')).to_have_attribute('href', '/mod/3/download?build=100003')
                assert bool(scripts) == ordinary
            print('PASS', status, flush=True)
            ctx.close()
    finally:
        for path, values in original.items():
            assert api.patch(path, data=values).ok
        browser.close()
        api.dispose()
