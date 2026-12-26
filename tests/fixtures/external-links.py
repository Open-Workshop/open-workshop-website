import os
from playwright.sync_api import sync_playwright, expect

base = os.environ.get('OW_SITE_ORIGIN', 'http://127.0.0.1:6671')
steam = 'https://steamcommunity.com/sharedfiles/filedetails/?id=2205830590&lang=en'
factorio = 'https://mods.factorio.com/mod/cybersyn'
with sync_playwright() as pw:
    browser = pw.chromium.launch()
    for width in (1440, 390):
        mobile = width == 390
        context = browser.new_context(viewport={'width': width, 'height': 820}, locale='ru-RU',
                                      is_mobile=mobile, has_touch=mobile)
        context.add_cookies([dict(name=k, value=v, url=base) for k,v in [('ow_language','ru'),('cooks','1')]])
        page = context.new_page()
        page.set_default_timeout(5000)
        errors, queries = [], []
        page.on('pageerror', lambda e: errors.append(str(e)))
        def resolve(route):
            queries.append(route.request.url.split('?')[1])
            if route.request.url.endswith('id=1'):
                route.fulfill(status=503)
            elif 'source=factorio' in route.request.url:
                route.fulfill(json={'mod': None})
            else:
                route.fulfill(json={'mod': dict(id=3, name='Automatic Lights', logo='/assets/images/image-not-found.webp')})
        page.route('**/api/catalog/mirror?*',resolve)
        page.goto(base+'/about')
        page.wait_for_load_state('networkidle')
        page.evaluate("""urls => {
          for (let [name,href] of Object.entries(urls)) {
            const a = document.createElement('a');
            a.id = name;
            a.href = href;
            a.textContent = name;
            a.target = '_blank';
            document.body.prepend(a);
          }
        }""", {'workshop': steam, 'factorio': factorio, 'failed': 'https://steamcommunity.com/workshop/filedetails/?id=1'})
        dialog = page.locator('dialog[open][aria-labelledby="external-title"]')
        if not mobile:
            page.locator('.brand').hover()
            assert page.locator('.brand svg').evaluate('el => el.getAnimations({subtree:true}).map(a=>a.effect.getTiming().delay)') == [0,120,240]
            page.locator('#workshop').click()
        else:
            page.locator('#workshop').tap()
        expect(dialog.locator('a.local')).to_have_attribute('href', '/mod/3')
        expect(dialog.locator('a.out')).to_have_attribute('href',steam)
        assert page.url == base+'/about' and len(context.pages)==1
        assert queries == ['source=steam&id=2205830590']
        assert dialog.evaluate('d => d.scrollWidth === d.clientWidth')
        page.keyboard.press('Escape')
        expect(dialog).to_have_count(0)
        page.locator('#factorio').click(button='middle')
        expect(dialog).to_contain_text('Этого мода пока нет')
        dialog.get_by_text('Отмена').click()
        page.locator('#failed').focus()
        page.keyboard.press('Enter')
        expect(dialog).to_contain_text('Не удалось проверить')
        dialog.get_by_role('button',name='Закрыть').click()
        page.locator('.site-footer a[href^="https://github.com"]').first.click(modifiers=['Control'])
        expect(dialog).to_contain_text('Мы не проверяли')
        assert len(queries)==3 and len(context.pages)==1
        context.route('https://github.com/**', lambda route: route.fulfill(body='confirmed'))
        with context.expect_page() as popup:
            dialog.locator('a.out').click()
        expect(popup.value.locator('body')).to_contain_text('confirmed')
        popup.value.close()
        expect(dialog).to_have_count(0)
        page.locator('#workshop').click()
        dialog.locator('a.local').click()
        page.wait_for_url(base+'/mod/3')
        expect(dialog).to_have_count(0)
        assert not errors, errors
        print('External links, width',width,'OK')
        context.close()
    browser.close()
