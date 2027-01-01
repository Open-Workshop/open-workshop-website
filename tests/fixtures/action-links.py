"""Verify standalone action targets using the local website and mock-api.mjs."""
import os

from playwright.sync_api import expect, sync_playwright

base = os.environ.get('OW_SITE_ORIGIN', 'http://127.0.0.1:6671')


def check_target(link):
    expect(link).to_be_visible()
    link.scroll_into_view_if_needed()
    assert link.evaluate("""a => {
        const r = a.getBoundingClientRect();
        const style = getComputedStyle(a);
        return r.height >= 36 && parseFloat(style.paddingInlineStart) >= 6 &&
            parseFloat(style.paddingBlockStart) >= 6 &&
            a.scrollWidth <= a.clientWidth + 1 &&
            a.contains(document.elementFromPoint(r.left + 5, r.top + 5));
    }"""), link.inner_text()


with sync_playwright() as pw:
    browser = pw.chromium.launch()
    for language, width in [('ru', 1440), ('ru', 390), ('en', 320), ('zh', 390)]:
        page = browser.new_page(viewport={'width': width, 'height': 850}, reduced_motion='reduce')
        page.set_default_timeout(6000)
        page.context.add_cookies([
            {'name': name, 'value': value, 'url': base}
            for name, value in [('cooks', '1'), ('ow_language', language), ('userID', '17')]
        ])
        assert page.goto(base + '/user/17', wait_until='networkidle').ok
        settings = page.locator('.profile-actions a[href$="/settings"]')
        history = page.locator('.profile-actions a[href$="/rating/history"]')
        for link in (settings, history, *page.locator('.profile .split-heading a').all()):
            check_target(link)
        assert abs(settings.bounding_box()['height'] - history.bounding_box()['height']) < 1
        assert page.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth')
        history.click(position={'x': 5, 'y': 5})
        expect(page).to_have_url(base + '/user/17/rating/history')
        assert page.goto(base + '/?kind=game', wait_until='networkidle').ok
        if width < 912:
            page.locator('.filter-button').click()
        check_target(page.locator('.filter-head a:visible'))
        if width < 912:
            page.keyboard.press('Escape')
            page.locator('.sheet-dialog[open]').wait_for(state='hidden')
        page.locator('.card-button').first.click()
        actions = page.locator('.preview-actions')
        expect(actions.get_by_role('link')).to_have_count(2)
        for link in actions.get_by_role('link').all():
            check_target(link)
        expect(actions.get_by_role('link').last).to_have_attribute('href', '/game/2')
        assert page.goto(base + '/game/2/edit?tab=card', wait_until='networkidle').ok
        page.locator('.catalog-grid-preview .card-button').click()
        expect(actions.locator('button:disabled')).to_have_count(2)
        expect(actions.get_by_role('link')).to_have_count(0)
        page.close()
    browser.close()
