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
                route.fulfill(json={'mod': dict(id=3, name='Automatic Lights', logo='/assets/images/image-not-found.svg')})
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
        }""", {'workshop': steam, 'factorio': factorio, 'failed': 'https://steamcommunity.com/workshop/filedetails/?id=1',
              'authored': 'https://github.com/Open-Workshop'})
        dialog = page.locator('dialog[open][aria-labelledby="external-title"]')
        if not mobile:
            page.locator('.brand').hover()
            assert page.locator('.brand svg').evaluate('el => el.getAnimations({subtree:true}).map(a=>a.effect.getTiming().delay)') == [0,120,240]
            page.locator('#workshop').click()
        else:
            page.locator('#workshop').tap()
        expect(dialog.locator('h2')).to_have_text('Где открыть мод?')
        expect(dialog.locator('.choice.out')).to_contain_text('Steam Workshop')
        if not mobile:
            dialog.locator('a.out').hover()
            assert dialog.locator('a.out img').evaluate(
                "img => !img.getAnimations().length && getComputedStyle(img).transform === 'none'"
            )
        expect(dialog.locator('a.local')).to_have_attribute('href', '/mod/3')
        expect(dialog.locator('a.out')).to_have_attribute('href',steam)
        assert page.url == base+'/about' and len(context.pages)==1
        assert queries == ['source=steam&id=2205830590']
        assert dialog.evaluate('d => d.scrollWidth === d.clientWidth')
        page.keyboard.press('Escape')
        expect(dialog).to_have_count(0)
        page.locator('#factorio').click(button='middle')
        expect(dialog).to_contain_text('Этого мода пока нет')
        dialog.get_by_text('Остаться', exact=True).click()
        page.locator('#failed').focus()
        page.keyboard.press('Enter')
        expect(dialog).to_contain_text('Не удалось проверить')
        dialog.get_by_role('button',name='Закрыть').click()
        context.route('https://github.com/**', lambda route: route.fulfill(body='confirmed'))
        with context.expect_page() as trusted:
            page.locator('.site-footer a[href^="https://github.com"]').first.click(modifiers=['Control'])
        expect(trusted.value.locator('body')).to_contain_text('confirmed')
        trusted.value.close()
        expect(dialog).to_have_count(0)
        page.locator('#authored').click(modifiers=['Control'])
        expect(dialog).to_contain_text('Мы не проверяли')
        expect(dialog.locator('h2')).to_have_text('Перейти на другой сайт?')
        expect(dialog.locator('.domain strong')).to_have_text('github.com')
        context.grant_permissions(['clipboard-write','clipboard-read'])
        dialog.get_by_role('button',name='Скопировать ссылку').click()
        expect(dialog.get_by_role('button',name='Скопировано')).to_be_visible()
        assert page.evaluate('navigator.clipboard.readText()') == 'https://github.com/Open-Workshop'
        assert len(queries)==3 and len(context.pages)==1
        with context.expect_page() as popup:
            dialog.locator('a.out').click()
        expect(popup.value.locator('body')).to_contain_text('confirmed')
        popup.value.close()
        expect(dialog).to_have_count(0)
        page.locator('#workshop').click()
        dialog.locator('a.local').click()
        page.wait_for_url(base+'/mod/3',wait_until='networkidle')
        expect(dialog).to_have_count(0)
        if mobile:
            page.locator('.mobile-tabs').get_by_text('Ссылки').click()
        source = page.locator('.source[href^="https://steamcommunity.com/"]')
        context.route('https://steamcommunity.com/**', lambda route: route.fulfill(body='source'))
        with context.expect_page() as direct:
            source.click()
        expect(direct.value.locator('body')).to_have_text('source')
        direct.value.close()
        expect(dialog).to_have_count(0)
        assert len(queries) == 4
        page.locator('.description-panel .description').evaluate('''(el,href)=>{
          const a=document.createElement('a');a.textContent='same';a.href=href;el.append(a);a.click()
        }''',source.get_attribute('href'))
        expect(dialog.locator('button.local')).to_contain_text('Остаться на странице')
        dialog.locator('button.local').click()
        expect(dialog).to_have_count(0)
        assert len(queries) == 5
        assert not errors, errors
        print('External links, width',width,'OK')
        context.close()
    browser.close()
