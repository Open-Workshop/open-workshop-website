import os
import io
import base64
import zipfile
from playwright.sync_api import sync_playwright

base = os.environ.get("OW_SITE_ORIGIN", "http://127.0.0.1:6671")
with sync_playwright() as pw:
    browser = pw.chromium.launch(headless=True)
    context = browser.new_context(viewport={"width": 1440, "height": 900}, accept_downloads=True, locale="ru-RU")
    context.add_cookies([
        {"name": "cooks", "value": "1", "url": base},
        {"name": "ow_language", "value": "ru", "url": base},
    ])
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    assert page.goto(base + "/?kind=mod&game=2").status == 200
    page.locator(".card-button").first.wait_for()
    assert page.locator(".card-button").count() == 30
    page.get_by_text("Загрузить ещё", exact=True).scroll_into_view_if_needed()
    page.wait_for_function("document.querySelectorAll('.card-button').length >= 60")
    page.get_by_role("button", name="Таблица", exact=True).click()
    page.locator(".row-toggle .row-image").first.click()
    assert page.locator(".row-full").is_visible()
    page.get_by_role("searchbox", name="Найти игру, мод или модпак").fill("Harmony")
    page.get_by_role("searchbox", name="Найти игру, мод или модпак").press("Enter")
    page.wait_for_url("**name=Harmony")
    page.wait_for_function("document.querySelectorAll('.row-toggle').length < 30")
    assert "Harmony" in page.locator(".row-toggle").first.inner_text()
    page.goto(base + "/mod/3")
    assert page.get_by_role("heading", name="Harmony").is_visible()
    assert not page.get_by_role("button", name="Нравится", exact=True).first.is_enabled()
    with page.expect_download() as downloaded:
        page.get_by_role("link", name="Скачать файл").first.click()
    assert downloaded.value.suggested_filename == "Harmony.tar.zst"
    assert page.goto(base + "/mod/3/edit").status == 403
    assert page.goto(base + "/user/17/settings").status == 403
    context.add_cookies([{"name": "userID", "value": "17", "url": base}])
    assert page.goto(base + "/mod/3/edit").status == 200
    page.locator(".cm-content").wait_for(state="attached")
    page.get_by_role("button", name="Карточка каталога").click()
    page.locator(".catalog-row-preview .table-row").wait_for()
    assert page.locator(".catalog-grid-preview .card-button").is_visible()
    page.get_by_role("textbox", name="Краткое описание").fill("[b]Fixture[/b]")
    page.get_by_role("button", name="Карточка каталога").focus()
    assert page.locator(".cm-content strong").inner_text() == "Fixture"
    page.locator(".catalog-grid-preview .card-button").click()
    assert page.locator(".catalog-grid-preview .preview-content strong").inner_text() == "Fixture"
    page.keyboard.press("Escape")
    page.locator(".catalog-row-preview .row-toggle .row-side").click()
    assert page.locator(".catalog-row-preview .preview-content strong").inner_text() == "Fixture"
    page.keyboard.press("Escape")
    assert page.url.endswith('?tab=card')
    page.get_by_role("button", name="Основное").click()
    page.wait_for_url('**/mod/3/edit')
    page.go_back()
    page.wait_for_url('**?tab=card')
    assert page.locator(".cm-content strong").inner_text() == "Fixture"
    page.go_forward()
    page.wait_for_url('**/mod/3/edit')
    # Opening the formatting guide or revealing BBCode must preserve the draft.
    editor = page.get_by_role('textbox', name='Полное описание')
    image_url = page.locator('.media-tile.cover img').get_attribute('src')
    # Changing the source selection between tall image blocks must not shift the next block under the pointer.
    images = [f'{image_url}?preview={index}' for index in range(3)]
    editor.fill('Start\n' + '\n'.join(f'[img]{url}[/img]' for url in images) + '\nEnd')
    page.get_by_role('textbox', name='Название').focus()
    page.wait_for_function("[...document.querySelectorAll('.live-bbcode-preview img')].length === 3 && [...document.querySelectorAll('.live-bbcode-preview img')].every(i => i.complete && i.naturalWidth > 0)")
    scroll = page.locator('.cm-scroller')
    scroll.evaluate('(element) => element.scrollTop = element.scrollHeight')
    page.wait_for_timeout(150)
    last_image = editor.locator(f'img[src="{images[-1]}"]')
    last_image.scroll_into_view_if_needed()
    bounds = last_image.bounding_box()
    scroll_top = scroll.evaluate('(element) => element.scrollTop')
    point = {'x': bounds['x'] + bounds['width'] / 2, 'y': bounds['y'] + bounds['height'] / 2}
    for _ in range(2):
        page.mouse.click(point['x'], point['y'])
        editor.locator('.live-bbcode-block-source', has_text=images[-1]).wait_for()
        page.wait_for_timeout(100)
        assert abs(scroll.evaluate('(element) => element.scrollTop') - scroll_top) < 4
        assert editor.locator('.live-bbcode-block-source').count() == 1
    source = f'Intro [b]bold[/b] and [i]italic[/i]\n\n[quote=Author]Quote[/quote]\n\n[img]{image_url}[/img]\n\n[table]\n[tr][td]A[/td][td]B[/td][/tr]\n[/table]'
    editor.fill(source)
    page.get_by_role('textbox', name='Название').focus()
    editor.locator('strong', has_text='bold').click()
    editor.locator('.live-bbcode-source', has_text='[b]bold[/b]').wait_for()
    assert editor.locator('em').inner_text() == 'italic'
    assert editor.locator('.live-bbcode-preview img').get_attribute('src') == image_url
    guide = page.get_by_role('button', name='Гайд по форматированию')
    guide.click()
    dialog = page.get_by_role('dialog', name='Гайд по форматированию')
    dialog.wait_for()
    dialog.get_by_role('button', name='Список', exact=True).click()
    assert dialog.locator('.guide-result li').all_inner_texts() == ['Первый пункт', 'Второй пункт']
    assert '[list]' in dialog.locator('.guide-source code').inner_text()
    dialog.get_by_role('searchbox', name='Найти форматирование').fill('таблица')
    assert dialog.get_by_role('heading', name='Таблица', exact=True).is_visible()
    dialog.get_by_role('searchbox', name='Найти форматирование').fill('nonexistentformat')
    assert dialog.get_by_text('Ничего не найдено', exact=True).is_visible()
    dialog.get_by_role('button', name='Очистить поиск').last.click()
    assert dialog.get_by_role('heading', name='Список', exact=True).is_visible()
    dialog.get_by_role('button', name='Закрыть гайд').click()
    dialog.wait_for(state='hidden')
    assert editor.locator('table td').all_inner_texts() == ['A', 'B']
    page.get_by_role('textbox', name='Название').fill('Harmony fixture')
    page.get_by_role("button", name="Сохранить", exact=True).click()
    page.get_by_text("Изменения сохранены").wait_for()
    entity = page.request.get("http://127.0.0.1:6672/mods/3").json()
    assert entity["description"] == source
    assert entity["short_description"] == "[b]Fixture[/b]"
    assert entity["authors"]["99"]["owner"] is False
    versions = page.request.get("http://127.0.0.1:6672/mods/3/versions?editor=true").json()
    assert versions["items"][0]["builds"][0]["relations"] == [{"warning": "INACCESSIBLE_TARGET"}]
    assert page.get_by_role("heading", name="Медиа", exact=True).is_visible()
    media_url = "http://127.0.0.1:6672/mods/3"
    initial_media = page.request.get(media_url).json()["resources"]
    page.get_by_role("button", name="На обложку").click()
    assert page.locator('.media-tile.cover').count() == 1
    assert page.request.get(media_url).json()["resources"] == initial_media
    assert page.get_by_role('button', name='Сохранить', exact=True).is_enabled()
    page.on('dialog', lambda dialog: dialog.accept())
    page.get_by_role('button', name='Отменить', exact=True).click()
    assert not page.get_by_role('button', name='Сохранить', exact=True).is_enabled()
    page.get_by_role("button", name="На обложку").click()
    add_image = page.locator(".media-panel").get_by_role("button", name="Добавить изображение", exact=True)
    first_media = page.locator('.media-tile').first
    position = first_media.bounding_box()
    add_image.click()
    media_dialog = page.get_by_role('dialog', name='Добавить изображение')
    assert media_dialog.is_visible()
    assert first_media.bounding_box() == position
    page.get_by_label("Тип изображения").select_option("logo")
    page.keyboard.press('Escape')
    media_dialog.wait_for(state='hidden')
    add_image.click()
    assert page.get_by_label("Тип изображения").input_value() == 'screenshot'
    page.get_by_label("Тип изображения").select_option("logo")
    image=base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aU6kAAAAASUVORK5CYII=")
    media_dialog.locator('input[type="file"]').set_input_files({"name":"cover.png","mimeType":"image/png","buffer":image})
    page.get_by_role("button", name="Добавить", exact=True).click()
    media_dialog.wait_for(state='hidden')
    assert page.locator('.media-tile.cover img').get_attribute('src').startswith('blob:')
    assert page.request.get(media_url).json()["resources"] == initial_media
    screenshots = page.locator('[data-sortable-media]')
    before = screenshots.evaluate_all("(tiles)=>tiles.map(t=>t.dataset.sortableMedia)")
    assert len(before) >= 2
    screenshots.nth(1).locator('.drag-handle').press('ArrowUp')
    after = screenshots.evaluate_all("(tiles)=>tiles.map(t=>t.dataset.sortableMedia)")
    assert after[:2] == before[:2][::-1]
    assert page.request.get(media_url).json()["resources"] == initial_media
    # The local cover also appears in catalog preview; navigation is disabled.
    page.get_by_role("button", name="Карточка каталога").click()
    assert page.locator('.catalog-grid-preview img').get_attribute('src').startswith('blob:')
    assert page.locator('.media-panel').is_visible()
    assert page.locator('.media-tile.cover img').get_attribute('src').startswith('blob:')

    page.locator('.catalog-row-preview .row-image').click()
    assert not page.get_by_role('button',name='Подробнее',exact=True).is_enabled()
    page.keyboard.press('Escape')
    # The first cover PATCH fails after the file has been uploaded. A retry
    # must reuse that resource rather than uploading another copy.
    def fail_cover_once(route):
        if route.request.method == 'PATCH':
            route.fulfill(status=503, content_type='application/json', body='{"detail":"Временная ошибка сохранения"}')
        else:
            route.continue_()
    page.route('**/resources/*', fail_cover_once)
    page.get_by_role("button", name="Сохранить", exact=True).click()
    page.get_by_text("Временная ошибка сохранения", exact=True).wait_for()
    partially_saved = page.request.get(media_url).json()["resources"]
    assert len(partially_saved) == len(initial_media) + 1
    page.unroute('**/resources/*', fail_cover_once)
    page.get_by_role("button", name="Сохранить", exact=True).click()
    page.get_by_text("Изменения сохранены", exact=True).wait_for()
    media = page.request.get(media_url).json()["resources"]
    assert len(media) == len(partially_saved)
    assert len([r for r in media if r["type"]=="logo"]) == 1
    assert media[-1]["type"] == "logo"
    assert [str(r["id"]) for r in sorted(media, key=lambda r:r["sort_order"]) if r["type"]!="logo"] == after
    saved_cover = page.locator('.media-tile.cover img').get_attribute('src')
    page.locator('.media-panel').get_by_role('button', name='На обложку').first.click()
    assert page.locator('.catalog-grid-preview img').get_attribute('src') == page.locator('.media-tile.cover img').get_attribute('src')
    assert page.locator('.catalog-grid-preview img').get_attribute('src') != saved_cover
    page.get_by_role('button', name='Отменить', exact=True).click()
    assert page.locator('.catalog-grid-preview img').get_attribute('src') == saved_cover
    page.get_by_role("button", name="Основное").click()
    screenshots.first.get_by_role("button",name="Удалить изображение").click()
    assert page.request.get(media_url).json()["resources"] == media
    page.get_by_role('button',name='Отменить',exact=True).click()
    assert len(page.request.get(media_url).json()["resources"]) == len(media)
    add_image.click()
    page.get_by_label('URL изображения').fill(initial_media[0]['url'])
    page.get_by_role('button',name='Добавить',exact=True).click()
    assert page.request.get(media_url).json()["resources"] == media
    page.get_by_role('button',name='Сохранить',exact=True).click()
    page.get_by_text('Изменения сохранены',exact=True).wait_for()
    with_url = page.request.get(media_url).json()["resources"]
    assert len(with_url) == len(media)+1
    added_id = next(r['id'] for r in with_url if r['id'] not in [m['id'] for m in media])
    page.locator(f'[data-sortable-media="{added_id}"]').get_by_role('button',name='Удалить изображение').click()
    assert page.request.get(media_url).json()["resources"] == with_url
    page.get_by_role('button',name='Сохранить',exact=True).click()
    page.get_by_text('Изменения сохранены',exact=True).wait_for()
    assert len(page.request.get(media_url).json()["resources"]) == len(media)
    page.get_by_role('button',name='Параметры',exact=True).click()
    assert page.get_by_role('heading',name='Публикация').is_visible()
    assert page.locator('.parameter-tag-group').filter(has_text='Версии').count() == 1
    assert page.get_by_role('checkbox',name='Контент 18+',exact=False).is_visible()
    page.get_by_role('button',name='Версии и билды',exact=True).click()
    page.wait_for_url('**?tab=version')
    build_tags = page.locator('.area .tags')
    rename = page.get_by_role('button', name='Переименовать файл', exact=True)
    rename.click()
    field = page.get_by_role('textbox', name='Имя файла', exact=True)
    original = field.input_value()
    apply_name = page.get_by_role('button', name='Применить к черновику', exact=True)
    field.fill('../bad')
    assert apply_name.is_disabled()
    field.fill('Новый мод 1.2')
    apply_name.click()
    page.locator('.detail h2').get_by_text('Новый мод 1.2.zip', exact=True).wait_for()
    page.locator('.versions button.file').get_by_text('Новый мод 1.2.zip', exact=True).wait_for()
    rename.click()
    field.fill(original)
    field.press('Enter')
    page.locator('.detail h2').get_by_text(original + '.zip', exact=True).wait_for()
    # Publication changes stay local until the editor is saved.
    versions = page.locator('.versions')
    old = versions.locator('button.file').filter(has_text='old-harmony.zip')
    old.click()
    rename.click()
    field.fill('Hidden build')
    field.press('Enter')
    page.locator('.detail h2').get_by_text('Hidden build.zip', exact=True).wait_for()
    assert page.get_by_role('button', name='Сохранить', exact=True).is_enabled()
    assert versions.get_by_text('Снят с публикации', exact=True).first.is_visible()
    rename.click()
    field.fill('old-harmony')
    field.press('Enter')
    build_tags.get_by_role('combobox').fill('gamep')
    page.get_by_role('option', name='Gameplay', exact=True).click()
    build_tags.get_by_role('button', name='Gameplay', exact=True).click()
    assert versions.get_by_role('button', name='Добавить связь', exact=True).is_enabled()
    versions.get_by_role('button', name='Заменить файл', exact=True).click()
    page.get_by_role('dialog').get_by_text('Билд останется снятым с публикации').wait_for()
    page.keyboard.press('Escape')
    versions.get_by_role('button', name='Опубликовать повторно').click()
    old.get_by_text('Будет опубликован', exact=False).wait_for()
    versions.get_by_role('button', name='Отменить публикацию').click()
    delete_build = versions.get_by_role('button', name='Удалить билд', exact=True)
    delete_build.click()
    prompt = page.get_by_role('dialog', name='Удалить билд?')
    prompt.get_by_role('button', name='Отмена', exact=True).click()
    delete_build.click()
    prompt.get_by_role('button', name='Удалить билд', exact=True).click()
    old.get_by_text('Будет удалён').wait_for()
    versions.get_by_role('button', name='Отменить удаление').click()
    assert page.get_by_role('button', name='Сохранить', exact=True).is_disabled()
    versions.locator('button.file').first.click()
    assert not delete_build.count()
    build_tags.scroll_into_view_if_needed()
    box = build_tags.bounding_box()
    page.mouse.click(box['x'] + box['width'] - 4, box['y'] + box['height'] / 2)
    options = page.get_by_role('listbox', name='Добавить тег')
    options.get_by_role('group', name='Основные').get_by_text('Gameplay', exact=True).wait_for()
    versions = options.get_by_role('group', name='Версии')
    versions.get_by_role('option', name='1.6').wait_for()
    page.keyboard.press('ArrowDown')
    page.keyboard.press('ArrowDown')
    page.keyboard.press('Enter')
    build_tags.get_by_role('button', name='1.6', exact=True).click()
    build_tags.get_by_role('combobox').fill('верс')
    assert options.get_by_role('option').count() == 1
    versions.get_by_role('option', name='1.6').click()
    build_tags.get_by_role('button', name='1.6', exact=True).click()
    build_tags.get_by_role('combobox').click()
    page.keyboard.type('gamep')
    page.get_by_role('option', name='Gameplay', exact=True).wait_for()
    page.keyboard.press('Enter')
    chip = build_tags.get_by_role('button', name='Gameplay', exact=True)
    chip.wait_for()
    assert build_tags.get_by_role('combobox').input_value() == ''
    chip.click()
    assert chip.count() == 0
    assert build_tags.get_by_role('combobox').get_attribute('aria-expanded') == 'false'
    # Switching files must leave other versions open until explicitly collapsed.
    versions_list = page.locator('.versions details')
    page.get_by_role('button', name='Новая версия', exact=True).click()
    dialog = page.locator('dialog[open]').last
    dialog.get_by_label('Название версии').fill('2.0.0')
    dialog.locator('input[type=file]').set_input_files({
        'name': 'draft.zip', 'mimeType': 'application/zip', 'buffer': b'local draft',
    })
    dialog.get_by_role('button', name='Создать черновик', exact=True).click()
    versions_list.first.locator('button.file').wait_for()
    assert page.locator('.versions details[open]').count() == 2
    for version in (versions_list.last, versions_list.first):
        version.locator('button.file').first.click()
        assert version.locator('button.file').first.get_attribute('aria-pressed') == 'true'
        assert page.locator('.versions details[open]').count() == 2
    versions_list.last.locator('summary b').click()
    assert page.locator('.versions details[open]').count() == 1
    page.locator('.versions').get_by_role('button', name='Убрать', exact=True).click()
    versions_list.first.locator('button.file[aria-pressed=true]').wait_for()
    assert versions_list.count() == 1
    assert page.get_by_text('Изменения сохранены').count() == 0
    page.goto(base + "/mod/3")
    assert page.get_by_role("heading", name="Harmony fixture").is_visible()
    assert page.goto(base + '/game/2', wait_until="networkidle").status == 200
    main_tags = page.locator('.tag-group').filter(has_text='Основные')
    versions = page.locator('.tag-group').filter(has_text='Версии')
    assert main_tags.get_by_role('link', name='Gameplay', exact=True).is_visible()
    assert not versions.get_by_role('link', name='1.6', exact=True).is_visible()
    versions.locator('summary').click()
    version = versions.get_by_role('link', name='1.6', exact=True)
    assert version.is_visible()
    assert 'game=2&tags=3' in version.get_attribute('href')
    assert main_tags.get_by_role('link', name='1.6', exact=True).count() == 0
    for locale, group_title, genre in [('English', 'Versions', 'strategy'), ('简体中文', '版本', '策略'), ('Русский', 'Версии', 'Стратегия')]:
        page.locator('footer .language button.toggle').click()
        page.get_by_role('menuitemradio', name=locale).click()
        page.locator('.tag-group summary').filter(has_text=group_title).wait_for()
        assert 'game=2&tags=3' in page.locator('.tag-group a').filter(has_text='1.6').get_attribute('href')
        genre_link = page.locator('.genres a').filter(has_text=genre)
        assert genre_link.get_attribute('href') == '/?kind=game&genres=1'
    genre_link.click()
    page.wait_for_url('**/?kind=game&genres=1')
    assert page.get_by_role('checkbox', name='Стратегия').is_checked()
    genre_requests = []
    def track_genres(request):
        if '/genres' in request.url or '__data.json' in request.url:
            genre_requests.append(request.url)
    page.on('request', track_genres)
    for locale, genre in [('简体中文', '策略'), ('English', 'strategy'), ('Русский', 'Стратегия')]:
        page.locator('.site-footer .toggle').click()
        page.get_by_role('menuitemradio', name=locale).click()
        assert page.get_by_role('checkbox', name=genre, exact=True).is_checked()
        assert 'genres=1' in page.url
    page.remove_listener('request', track_genres)
    assert not genre_requests, genre_requests
    assert page.goto(base + "/game/2/edit").status == 200
    page.locator(".cm-content").wait_for(state="attached")
    page.get_by_role("button", name="Параметры", exact=True).click()
    assert page.locator("button.tag").filter(has_text="Стратегия").is_visible()
    page.get_by_placeholder("Добавить жанр").fill("模拟")
    page.get_by_role("option").filter(has_text="Симулятор").click()
    assert page.locator("button.tag").filter(has_text="Симулятор").is_visible()
    page.locator("button.tag").filter(has_text="Симулятор").click()
    page.get_by_role("button", name="Теги игры").click()
    page.get_by_role("heading", name="Теги игры").wait_for()
    page.get_by_role("button",name="Тег",exact=True).click()
    page.get_by_role("dialog", name="Название тега").get_by_role("textbox", name="Русский").fill("Fixture tag")
    page.get_by_role("button", name="Создать", exact=True).click()
    page.get_by_role('checkbox', name='Выбрать Fixture tag').wait_for()
    page.get_by_role("button", name="Основное", exact=True).click()
    page.get_by_role("button", name="Теги игры", exact=True).click()
    page.get_by_role('button',name='Изменить Fixture tag').click()
    editor = page.get_by_role('dialog', name='Название тега')
    editor.get_by_role('textbox', name='English').fill('Test name')
    editor.get_by_role('button', name='Сохранить').click()
    page.get_by_role('button', name='English · Test name', exact=False).wait_for()
    page.get_by_role('button',name='Изменить Версии').click()
    editor = page.get_by_role('dialog', name='Название группы')
    editor.get_by_role('textbox', name='English').fill('Game versions')
    editor.get_by_role('button', name='Сохранить').click()
    page.get_by_role('button', name='English · Game versions', exact=False).wait_for()
    page.get_by_role('checkbox', name='Без перевода').check()
    assert page.get_by_role('checkbox', name='Выбрать 1.6').count() == 0
    page.get_by_role('checkbox', name='Без перевода').uncheck()
    page.get_by_role('checkbox', name='Выбрать Gameplay').check()
    page.get_by_role('checkbox', name='Выбрать Interface').check()
    page.get_by_role('searchbox', name='Поиск тегов').fill('Gameplay')
    page.get_by_role('button', name='Объединить', exact=True).click()
    merge = page.get_by_role('dialog', name='Объединение тегов')
    assert merge.locator('.tag').filter(has_text='Gameplay').is_visible()
    assert merge.locator('.tag').filter(has_text='Interface').is_visible()
    merge.get_by_role('textbox', name='English').fill('Gameplay and interface')
    merge.get_by_role('button', name='Объединить теги').click()
    merge.wait_for(state='hidden')
    tags = page.request.get('http://127.0.0.1:6672/tags').json()['items']
    assert any(t['name']=='Gameplay and interface' for t in tags)
    assert not any(t['name']=='Interface' for t in tags)
    assert page.goto(base + "/user/17/settings").status == 200
    assert page.get_by_role("heading", name="Настройки").is_visible()
    page.locator(".cm-content").wait_for(state="attached")
    profile_save=page.get_by_role("button",name="Сохранить",exact=True)
    assert not profile_save.is_enabled()
    page.get_by_role("textbox",name="Имя пользователя").fill("Workshop tester")
    profile_save.click()
    page.get_by_text("Изменения сохранены",exact=True).wait_for()
    assert not profile_save.is_enabled()
    # The visible input is localized, and the same draft survives a failed upload.
    page.goto(base + "/mod/add")
    page.locator(".cm-content").wait_for(state="attached")
    page.get_by_role("textbox", name="Название *", exact=True).fill("Upload fixture")
    page.get_by_role("combobox", name="Выбрать игру").fill("RimWorld")
    page.get_by_role("option", name="RimWorld", exact=False).first.click()
    brief = page.get_by_role('textbox', name='Краткое описание')
    brief.fill('Real upload')
    brief.press('Control+a')
    page.get_by_role('button', name='Добавить ссылку', exact=True).click()
    link_dialog = page.get_by_role('dialog', name='Вставить ссылку')
    link_dialog.get_by_label('Адрес').fill('https://example.com/page')
    link_dialog.get_by_label('Адрес').press('Enter')
    link_dialog.wait_for(state='hidden')
    assert page.url.endswith('/mod/add')
    assert brief.is_enabled()
    page.get_by_role('textbox', name='Название *', exact=True).focus()
    assert brief.locator('a').inner_text() == 'Real upload'
    brief.fill('[b]Real upload[/b]')
    page.get_by_placeholder("1.0.0").fill("1.0.0")
    # A slow first build must not hold up the next transfer. Retry only the rejected file.
    sent = []
    def track_transfers(request):
        if request.method == 'POST' and '/transfer/upload?' in request.url:
            sent.append('transfer')
        elif request.method == 'GET' and '/uploads/' in request.url:
            sent.append('poll')
    page.on('request', track_transfers)
    archive=io.BytesIO()
    with zipfile.ZipFile(archive, "w") as z: z.writestr("test.txt","fixture")
    page.locator('input[type="file"]').set_input_files({"name":"first.zip","mimeType":"application/zip","buffer":archive.getvalue()})
    page.get_by_text('first.zip',exact=True).wait_for()
    page.locator('input[type="file"]').set_input_files({"name":"bad.zip","mimeType":"application/zip","buffer":b"reject fixture"})
    page.get_by_role("button", name="Создать черновик", exact=True).click()
    page.get_by_role("alert").wait_for()
    assert not page.get_by_role("textbox", name="Название *", exact=True).is_enabled()
    assert not page.get_by_role("textbox", name="Краткое описание").is_enabled()
    assert sent[:2] == ['transfer', 'transfer']
    remove_files = page.get_by_role("button", name="Убрать файл")
    assert remove_files.count() == 2 and remove_files.first.is_disabled()
    remove_files.last.click()
    page.locator('input[type="file"]').set_input_files({"name":"good.zip","mimeType":"application/zip","buffer":archive.getvalue()})
    page.get_by_role("button", name="Повторить загрузку").click()
    page.wait_for_url("**/mod/*/edit?tab=version")
    page.get_by_role("button", name="Основное").click()
    assert page.get_by_role("textbox", name="Название").input_value() == "Upload fixture"
    page.remove_listener('request', track_transfers)
    assert sent.count('transfer') == 3
    result=page.request.get("http://127.0.0.1:6672/mods?name=Upload%20fixture&show_not_public=true").json()
    assert len(result["items"]) == 1
    page.locator('.account-toggle').click()
    page.get_by_role('link', name='Мои моды', exact=True).click()
    page.wait_for_url('**/user/17/mods?show_not_public=true')
    draft = page.locator('.card-button, .table-row').filter(has_text='Upload fixture')
    draft.wait_for()
    assert draft.get_by_text('Приватный',exact=True).is_visible()
    page.goto(base + '/modpack/1/edit', wait_until='networkidle')
    def pack_button(name):
        return page.get_by_role('button',name=name,exact=True)
    writes = []
    page.on('request', lambda r: writes.append(r) if r.method == 'PUT' and r.url.endswith('/modpacks/1/mods') else None)
    assert not pack_button('Сохранить').is_enabled()
    picker = page.locator('.picker')
    assert page.locator('.editor-breadcrumbs a').nth(1).get_attribute('href') == '/?kind=modpack&game=2'
    assert picker.locator('.totals').inner_text() == 'Нет изменений'
    picker.locator('.changes').hover()
    page.mouse.wheel(0, 360)
    page.wait_for_function('window.scrollY > 0')
    page.wait_for_function('''() => {
        const rect = selector => document.querySelector(selector).getBoundingClientRect()
        return rect('.editor-heading').bottom <= rect('.pack-nav').top + 1
            && rect('.pack-nav').bottom <= rect('.picker .catalog-header').top + 1
    }''')
    page.evaluate('window.scrollTo(0, 0)')
    hide = picker.locator('.filter-panel').get_by_role('checkbox', name='Скрыть добавленные')
    hide.check()
    assert picker.locator('.picker-filter-title .filter-count').inner_text() == '1'
    assert picker.locator('.feed .remove').count() == 0
    picker.locator('.picker-filter-title button').click()
    assert not hide.is_checked()
    picker.locator('.feed .remove').first.click()
    page.locator('.graph footer').get_by_role('button', name='Отмена').click()
    assert not pack_button('Сохранить').is_enabled()
    pack_button('Подбор модов').click()
    page.locator('.health .repair').click()
    page.locator('.health .ok').wait_for()
    search = page.locator('.pack-search input')
    search.fill('Character Editor')
    page.wait_for_function("document.querySelectorAll('.picker .card').length===1")
    page.locator('.picker .add').click()
    picker.locator('.feed .remove').wait_for()
    assert picker.locator('.total').count() == 2
    pack_button('Состав и связи').click()
    page.wait_for_url('**?tab=composition')
    page.locator('.node.kept').wait_for()
    assert page.locator('.node').count()==5
    # All three source filters apply to the same ordered list.
    sources = page.get_by_role('button', name='Способ добавления')
    rows = page.locator('.order')
    def select_source(name):
        sources.click()
        page.get_by_role('option', name=name, exact=True).click()
    assert sources.inner_text().split() == ['Все', '·', '8']
    assert rows.count() == 8
    select_source('Зависимости · 3')
    assert rows.count() == 3
    find = page.get_by_role('searchbox', name='Найти в составе')
    find.fill('Character Editor')
    assert rows.count() == 0 and not page.locator('.graph').count()
    select_source('Выбранные · 1')
    assert rows.count() == 1 and 'Character Editor' in rows.first.inner_text()
    find.clear()
    assert rows.count() == 5
    select_source('Все · 8')
    assert rows.count() == 8
    pack_button('На весь экран').click()
    page.wait_for_function('''() => {
        const canvas = document.querySelector('.graph:fullscreen .canvas')
        if (!canvas) return false
        const rect = canvas.getBoundingClientRect()
        const bar = document.querySelector('.graph .legend').getBoundingClientRect()
        return rect.x === 0 && rect.y === 0 && Math.abs(rect.right - innerWidth) < 1
            && getComputedStyle(canvas).borderTopWidth === '0px' && Math.abs(bar.bottom - innerHeight) < 1
    }''')
    pack_button('Свернуть').click()
    page.wait_for_function("!document.fullscreenElement && document.querySelector('.graph').getBoundingClientRect().x > 0")
    page.locator('.node.kept').first.wait_for()
    # Dragging a mod pans the canvas without selecting it. Wheel zoom anchors to the cursor.
    canvas = page.locator('.graph .canvas')
    plane = canvas.locator('.plane')
    node = canvas.locator('.node.kept').first
    before = plane.bounding_box()
    tile = node.bounding_box()
    x, y = round(tile['x'] + tile['width'] / 2), round(tile['y'] + tile['height'] / 2)
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x + 54, y - 27, steps=4)
    page.mouse.up()
    pan = plane.bounding_box()
    assert abs(pan['x'] - before['x'] - 54) < 1 and abs(pan['y'] - before['y'] + 27) < 1
    assert 'Character Editor' in canvas.locator('.node.selected').inner_text()
    page.mouse.wheel(0, -120)
    page.wait_for_function("w => document.querySelector('.graph .plane').getBoundingClientRect().width > w + 1", arg=pan['width'])
    zoom = plane.bounding_box()
    ratio = zoom['width'] / pan['width']
    for axis, pointer in [('x', x + 54), ('y', y - 27)]:
        assert abs(zoom[axis] - pointer - (pan[axis] - pointer) * ratio) < 1
    pack_button('Вписать схему').click()
    assert abs(plane.bounding_box()['width'] - before['width']) < 1
    canvas.focus()
    page.keyboard.press('0')
    assert '100' in page.locator('.graph .zoom').inner_text()
    page.keyboard.press('Shift+1')
    assert abs(plane.bounding_box()['x'] - before['x']) < 1
    assert not page.locator('.graph footer, .graph header').count()
    page.locator('.legend').get_by_role('button', name='Вся сборка').click()
    assert page.locator('.node').count() == 8
    pack_button('Связанные моды').click()
    page.locator('.order.selected .remove').click()
    assert page.locator('.node.removed').count()==3
    assert page.locator('.node.kept').count()==2
    pack_button('Убрать 3 мода').click()
    page.locator('.health .ok').wait_for()
    pack_button('Отменить действие').click()
    pack_button('Повторить действие').click()
    pack_button('Отменить действие').click()
    pack_button('Подбор модов').click()
    assert search.input_value()=='Character Editor'
    search.fill('Ancot Library')
    page.locator('.picker .add').click()
    pack_button('Заменить мод').click()
    page.locator('dialog[open]').wait_for(state='hidden')
    pack_button('Состав и связи').click()
    rows.first.wait_for()
    assert 'Ancot Library' in rows.first.inner_text()
    pack_button('Отменить действие').click()
    assert 'Harmony' in rows.first.inner_text()
    assert not rows.locator('.more').count()
    rows.nth(1).locator('.grip').press('ArrowUp')
    assert 'Vanilla Expanded Framework' in rows.first.inner_text()
    pack_button('Основное').click()
    page.get_by_role("textbox",name="Название").fill("My test pack")
    pack_button('Параметры').click()
    pack_button('Удалить модпак').click()
    page.keyboard.press('Escape')
    pack_button('Состав и связи').click()
    rows.first.wait_for()
    assert 'Vanilla Expanded Framework' in rows.first.inner_text()
    assert not writes
    pack_button('Сохранить').click()
    page.get_by_text('Изменения сохранены').wait_for()
    assert len(writes)==1
    items=writes[0].post_data_json['items']
    assert len(items)==8 and sum(item['auto_added'] for item in items)==3
    assert all(item['build_id'] == 100000 + item['mod_id'] for item in items)
    assert items[0]['mod_id']==152
    page.reload(wait_until='networkidle')
    assert 'Vanilla Expanded Framework' in rows.first.inner_text()
    pack_button('Основное').click()
    assert page.get_by_role("textbox",name="Название").input_value()=='My test pack'
    page.goto(base + "/modpack/add")
    page.locator(".cm-content").wait_for(state="attached")
    page.get_by_role("textbox", name="Название").fill("Fixture collection")
    page.get_by_role("textbox", name="Краткое описание").fill("Description")
    page.get_by_role("button", name="Создать модпак", exact=True).click()
    page.get_by_role("alert").filter(has_text="Выберите игру.").wait_for()
    page.get_by_role("combobox", name="Выбрать игру").fill("RimWorld")
    page.get_by_role("option", name="RimWorld").click()
    with page.expect_request(lambda r: r.method == "POST" and r.url.endswith("/modpacks")) as create:
        page.get_by_role("button", name="Создать модпак", exact=True).click()
    assert create.value.post_data_json["game_id"] == 2
    page.wait_for_url("**/modpack/*/edit")
    pack_button("Основное").click()
    page.get_by_role("textbox", name="Название").wait_for()
    assert page.get_by_role("textbox", name="Название").input_value() == "Fixture collection"
    page.goto(base + "/game/add")
    page.locator(".cm-content").wait_for(state="attached")
    page.get_by_role("textbox", name="Название").fill("Fixture game")
    page.get_by_role("textbox", name="Краткое описание").fill("Description")
    page.get_by_role("button", name="Создать игру", exact=True).click()
    page.wait_for_url("**/game/*/edit")
    page.get_by_role("textbox", name="Название").wait_for()
    assert page.get_by_role("textbox", name="Название").input_value() == "Fixture game"

    assert not errors, errors
    context.close()
    nojs = browser.new_context(java_script_enabled=False, locale="ru-RU")
    p = nojs.new_page()
    assert p.goto(base + "/?kind=mod&game=2").status == 200
    assert p.get_by_role("link", name="Harmony", exact=False).first.is_visible()
    assert p.goto(base + "/mod/3").status == 200
    assert p.get_by_role("heading", name="Harmony fixture").is_visible()
    nojs.close()
    browser.close()
print("Browser checks passed: catalog, guest rights, live previews, cover, tags, settings, modpack canvas, creation, upload retry and SSR")
