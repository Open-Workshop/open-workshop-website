import os
import re
from playwright.sync_api import expect, sync_playwright

base = os.environ.get('OW_SITE_ORIGIN', 'http://127.0.0.1:6671')

def check_game_logo(image):
    image.scroll_into_view_if_needed()
    expect(image).to_have_class(re.compile(r'\bvisible\b'))
    assert image.evaluate('''img => {
        const {width, height} = img.getBoundingClientRect();
        return width > 0 && Math.abs(height - width * img.naturalHeight / img.naturalWidth) < 1 &&
            getComputedStyle(img.parentElement).backgroundColor === "rgba(0, 0, 0, 0)";
    }''')


def check_auth_popup(popup):
    popup.locator('main h1').wait_for()
    popup.evaluate('document.fonts.ready')
    assert popup.locator('.site-header, .site-footer, main.panel, main .panel').count() == 0
    assert popup.evaluate('''() => {
        const {top, bottom, left, right, height} = document.querySelector('main').getBoundingClientRect();
        const width = document.documentElement.clientWidth;
        return Math.abs(left + right - width) < 3 && top >= -1 &&
            (height > innerHeight || Math.abs(top + bottom - innerHeight) < 3);
    }''')


with sync_playwright() as pw:
    browser = pw.chromium.launch()
    for width in (390, 1440):
        mobile = width < 500
        context = browser.new_context(
            viewport={'width': width, 'height': 900}, is_mobile=mobile, has_touch=mobile, locale='ru-RU'
        )
        context.add_cookies([
            {'name': 'cooks', 'value': '1', 'url': base},
            {'name': 'ow_language', 'value': 'ru', 'url': base},
        ])
        page = context.new_page()
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        catalog = base + '/?kind=mod&game=2'
        page.goto(catalog)
        page.locator('.card-button').first.wait_for()
        assert page.evaluate('''() => {
            const root = getComputedStyle(document.documentElement);
            const scale = Number(root.getPropertyValue('--ui-scale'));
            return scale > 0 && Number(root.zoom) === scale &&
                [document.body, document.querySelector('.site-shell')].every(el =>
                    Math.abs(parseFloat(getComputedStyle(el).minHeight) * scale - innerHeight) < 1);
        }''')

        footer = page.locator('.site-footer')
        page.wait_for_selector('.site-footer[data-catalog="hidden"]', state='attached')
        assert footer.count() == 1
        page.evaluate('window.scrollTo(0, 320)')
        page.wait_for_function("""() => {
            const links = document.querySelector('.site-footer .links').getBoundingClientRect()
            return links.top < innerHeight && Math.abs(links.bottom - innerHeight) <= 1
        }""")
        assert footer.get_attribute('data-catalog') == 'shown'
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        footer.locator('.toggle').click()
        page.get_by_role('menuitemradio', name='Русский').click()
        page.evaluate('window.scrollBy(0, -120)')
        page.wait_for_function("""() =>
            document.querySelector('.site-footer .links').getBoundingClientRect().top >= innerHeight - 1
        """)
        assert footer.get_attribute('data-catalog') == 'hidden'
        page.goto(base + '/?kind=game')
        page.locator('.card-button').first.wait_for()
        selector = page.locator('.selected-game')
        assert selector.evaluate('''el => {
            const rect = el.getBoundingClientRect();
            const rail = document.querySelector('.filters').getBoundingClientRect();
            return rect.left === 0 && getComputedStyle(el).borderRadius === '0px' &&
                el.contains(document.elementFromPoint(1, rect.top + 2)) &&
                (!rail.width || Math.abs(rect.right - rail.right) < 1);
        }''')
        assert footer.get_attribute('data-catalog') is None
        assert footer.evaluate('el => getComputedStyle(el).position') == 'static'
        page.goto(catalog)
        page.wait_for_selector('.site-footer[data-catalog="hidden"]', state='attached')

        if mobile:
            page.locator('.filter-button').click()
        search = page.get_by_role('searchbox', name='Найти зависимость или конфликт', exact=True)
        search.scroll_into_view_if_needed()
        search_height = search.locator('..').bounding_box()['height']
        search.fill('a')
        results = page.get_by_role('region', name='Результаты поиска модов')
        results.locator('.option-row').first.wait_for()
        count = results.locator('.option-row').count()
        assert 0 < count <= 10
        assert results.locator('.option-logo').count() == count
        assert results.get_by_text('Показать ещё').count() == 0
        assert abs(search.locator('..').bounding_box()['height'] - search_height) < 1
        bounds = results.bounding_box()
        assert 0 <= bounds['x'] and bounds['x'] + bounds['width'] <= width + 1
        assert 0 <= bounds['y'] and bounds['y'] + bounds['height'] <= 901
        anchor = search.bounding_box()
        above = bounds['y'] + bounds['height'] <= anchor['y']
        limits = page.evaluate('''() => {
            const dialog = document.querySelector('.sheet-dialog[open]');
            return dialog ? [dialog.getBoundingClientRect().top, dialog.getBoundingClientRect().bottom] : [
                Math.max(document.querySelector('.site-header').getBoundingClientRect().bottom,
                         document.querySelector('.catalog-header').getBoundingClientRect().bottom),
                innerHeight
            ];
        }''')
        assert above == (anchor['y'] - limits[0] > limits[1] - anchor['y'] - anchor['height'])
        page.keyboard.press('Escape')
        results.wait_for(state='hidden')
        tags = page.get_by_role('searchbox', name='Найти тег', exact=True)
        if not mobile:
            page.evaluate('window.scrollTo(0, 250)')
        tags.scroll_into_view_if_needed()
        tags.focus()
        page.wait_for_timeout(200)
        tag_y = tags.bounding_box()['y']
        for term in ('nonexistent', '1', ''):
            tags.fill(term)
            tags.locator('..').wait_for()
            page.wait_for_function("document.activeElement?.closest('.options')?.getAttribute('aria-busy') === 'false'")
            page.wait_for_timeout(200)
            assert abs(tags.bounding_box()['y'] - tag_y) <= 1
        if mobile:
            page.get_by_role('button', name='Показать результаты').click()
        page.evaluate('window.scrollTo(0, 0)')

        def login_trigger():
            if mobile:
                page.locator('.account-toggle').click()
                return page.get_by_role('link', name='Войти или зарегистрироваться')
            return page.locator('.guest-login')

        with page.expect_popup() as opened:
            login_trigger().click()
        popup = opened.value
        popup.wait_for_url('**/login?popup=1')
        check_auth_popup(popup)
        for provider in ('Google', 'Яндекс'):
            action = f'Продолжить через {provider}'
            provider_link = popup.get_by_role('link', name=action)
            if not mobile:
                provider_link.hover()
                assert provider_link.locator('img').evaluate(
                    "img => !img.getAnimations().length && getComputedStyle(img).transform === 'none'"
                )
            provider_link.click()
            popup.wait_for_url('**/api/login-popup?**')
            assert len(context.pages) == 2 and page.url == catalog
            check_auth_popup(popup)
            logo = popup.get_by_role('heading', name=f'Вход через {provider}').locator('img')
            expect(logo).to_have_attribute('alt', provider)
            logo.evaluate('img => img.decode()')
            proceed = popup.get_by_role('button', name=action)
            expect(proceed).to_be_disabled()
            expect(popup.get_by_role('checkbox')).to_have_count(1)
            consent = popup.get_by_role('checkbox', name='Я согласен с', exact=False)
            consent.check()
            expect(proceed).to_be_enabled()
            consent.uncheck()
            expect(proceed).to_be_disabled()
            popup.get_by_role('link', name='Другой способ входа', exact=False).click()
            popup.wait_for_url('**/login?popup=1')
        popup.get_by_label('Логин').fill('fixture')
        popup.get_by_label('Пароль').fill('fixture')
        popup.locator('input[type=checkbox]').check()
        popup.get_by_role('button', name='Войти').click()
        page.locator('.account-toggle:not(.guest)').wait_for()
        assert page.url == catalog

        page.get_by_label('Сортировка', exact=True).select_option('name')
        page.wait_for_url('**sort=name')
        page.get_by_role('button', name='По возрастанию — изменить на убывание').click()
        page.wait_for_url('**sort=-name')
        page.locator('.card-button').first.click()
        if mobile:
            page.locator('.sheet-dialog[open]').wait_for()
            page.keyboard.press('Escape')
            page.locator('.sheet-dialog[open]').wait_for(state='hidden')
            page.locator('.filter-button').click()
            page.locator('.sheet-dialog[open]').wait_for()
            assert page.locator('.sheet-dialog[open]').bounding_box()['y'] >= 0
            page.keyboard.press('Escape')

        page.goto(base + '/mod/3', wait_until='networkidle')
        archive = page.get_by_role('link', name='Скачать файл')
        expect(archive).to_have_count(1)
        expect(archive).to_have_attribute('href', '/mod/3/download?build=100003')
        count = archive.get_by_role('img', name=re.compile(r'^Скачивания \d'))
        expect(count).to_have_text(re.compile(r'^\d[\d\s]*$'))
        expect(archive.locator('.download-size')).to_be_visible()
        expect(page.locator('.entity-heading .download-count')).to_have_count(0)
        assert footer.get_attribute('data-catalog') is None
        assert page.evaluate("!document.documentElement.style.getPropertyValue('--catalog-footer-space')")
        original_image = page.locator('.hero').get_attribute('src')
        page.get_by_role('button', name='Следующее изображение', exact=True).click()
        expect(page.locator('.hero')).not_to_have_attribute('src', original_image)
        page.get_by_role('button', name='Предыдущее изображение', exact=True).click()
        expect(page.locator('.hero')).to_have_attribute('src', original_image)
        page.locator('.hero-button').click()
        viewer = page.locator('.pswp--open')
        viewer.wait_for()
        expect(viewer.locator('.pswp__button svg[data-icon]')).to_have_count(4)
        close = viewer.locator('.pswp__button--close').bounding_box()
        assert close['x'] + close['width'] <= width + 1
        page.wait_for_timeout(500)
        viewer.locator('.pswp__button--zoom').click()
        page.wait_for_function("document.querySelector('.pswp')?.classList.contains('pswp--zoomed-in')")
        viewer.locator('.pswp__button--zoom').click()
        page.keyboard.press('Escape')
        viewer.wait_for(state='hidden')
        page.locator('.hero-button').click()
        viewer.wait_for()
        page.wait_for_timeout(400)
        page.mouse.click(width / 2, 8)
        viewer.wait_for(state='hidden')

        page.goto(base + '/mod/add')
        page.get_by_role('combobox', name='Выбрать игру').click()
        game_option = page.get_by_role('option', name='RimWorld', exact=True)
        check_game_logo(game_option.locator('img'))
        game_option.click()
        check_game_logo(page.locator('.selection img'))
        page.get_by_role('textbox', name='Название').fill('Unfinished mod')
        page.get_by_role('textbox', name='Краткое описание').fill('Draft description')
        page.locator('.account-toggle').click()
        page.on('dialog', lambda dialog: dialog.accept())
        page.get_by_role('link', name='Создать модпак').click()
        page.wait_for_url('**/modpack/add')
        assert page.get_by_role('textbox', name='Название').input_value() == ''
        assert page.get_by_role('textbox', name='Краткое описание').locator('.cm-placeholder').is_visible()

        page.goto(base + '/game/2/edit?tab=card', wait_until='networkidle')
        if not mobile:
            # Hovering anywhere on the tab should animate even the selected grid and list icons.
            for icon in ('grid', 'table'):
                button = page.locator(f'.editor-nav > button:has([data-icon="{icon}"])')
                page.mouse.move(0, 0)
                button.hover(position={'x': 120, 'y': 20})
                page.wait_for_function("""name => {
                    const svg = document.querySelector('.editor-nav [data-icon="' + name + '"]');
                    return svg.querySelector('path[transform],path[opacity]');
                }""", arg=icon, timeout=2000)
                assert page.url.endswith('/game/2/edit?tab=card')
        check_game_logo(page.locator('.catalog-row-preview .row-image img'))
        check_game_logo(page.locator('.catalog-grid-preview img'))
        expect(page.locator('.editor-secondary:visible svg, .editor-secondary-mobile:visible svg')).to_be_visible()

        page.goto(base + '/modpack/1', wait_until='networkidle')
        checks = page.locator('.pack-row input')
        count = checks.count()
        checks.first.uncheck()
        expect(page.locator('.pack-summary span')).to_have_text(f'Выбрано {count - 1} из {count}')
        page.locator('.pack-row a').first.click()
        page.wait_for_url('**/mod/*')
        page.go_back()
        page.wait_for_function(
            "count => document.querySelectorAll('.pack-row input:checked').length === count",
            arg=count - 1,
        )
        assert not errors, errors
        context.close()
    browser.close()
print('UX scenarios passed on desktop and mobile')
