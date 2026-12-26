import os
from playwright.sync_api import expect, sync_playwright

base = os.environ.get('OW_SITE_ORIGIN', 'http://127.0.0.1:6671')
profile = base + '/user/17'

with sync_playwright() as pw:
    browser = pw.chromium.launch()
    for width in (1440, 1000, 390):
        mobile = width < 912
        context = browser.new_context(
            viewport={'width': width, 'height': 850}, locale='en-US',
            is_mobile=mobile, has_touch=mobile, reduced_motion='reduce',
        )
        context.add_cookies([
            {'name': 'cooks', 'value': '1', 'url': base},
            {'name': 'ow_language', 'value': 'en', 'url': base},
        ])
        page = context.new_page()
        page.set_default_timeout(6000)
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        assert page.goto(profile).status == 200
        # The profile counter is stale in the fixture. Count all results, not just the preview page.
        api = os.environ.get('OW_MANAGER_URL', 'http://127.0.0.1:6672')
        result = context.request.get(api + '/mods?author_id=17&page_size=4').json()
        expect(page.locator('aside .stat strong').first).to_have_text(str(result['pagination']['total']))
        mod = page.locator('.profile-cards .card-button[href="/mod/3"]')
        pack = page.locator('.profile-cards .card-button[href^="/modpack/"]').first
        overlay = page.locator('.sheet-dialog[open]' if mobile else '.inline-preview')
        details = overlay.get_by_role('link', name='Details')
        for card in (mod, pack):
            href = card.get_attribute('href')
            if mobile:
                card.tap()
            else:
                card.click()
            expect(page).to_have_url(profile)
            expect(overlay).to_have_count(1)
            expect(card).to_have_attribute('aria-expanded', 'true')
            expect(details).to_have_attribute('href', href)
            expect(details).to_be_in_viewport()
            assert overlay.evaluate('el => el.scrollWidth <= el.clientWidth + 1')
            page.keyboard.press('Escape')
            expect(overlay).to_have_count(0)
            expect(card).to_be_focused()
        if not mobile:
            mod.click()
            # The floating preview may cover the card directly below it.
            pack.focus()
            page.keyboard.press('Enter')
            expect(overlay).to_have_count(1)
            expect(mod).to_have_attribute('aria-expanded', 'false')
            page.locator('.identity').click()
            expect(overlay).to_have_count(0)
            mod.focus()
            page.keyboard.press('Enter')
        else:
            mod.tap()
        details.click()
        expect(page).to_have_url(base + '/mod/3')
        assert page.goto(base + '/?kind=mod&game=2').status == 200
        for selector in ('.masonry .card-button', '.catalog-table .row-toggle'):
            if 'table' in selector:
                page.locator('.view-switch button').last.click()
            card = page.locator(selector).first
            card.click()
            expect(overlay).to_have_count(1)
            expect(details).to_have_attribute('href', card.get_attribute('href'))
            page.keyboard.press('Escape')
            expect(overlay).to_have_count(0)
        assert not errors, errors
        print(width, 'profile, grid and table passed')
        context.close()
    browser.close()
