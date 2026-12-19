import os
from playwright.sync_api import sync_playwright

base = os.environ.get("OW_SITE_ORIGIN", "http://127.0.0.1:6671")
with sync_playwright() as pw:
    browser = pw.chromium.launch(headless=True)
    context = browser.new_context(viewport={"width": 1440, "height": 900}, accept_downloads=True)
    context.add_cookies([{"name": "cooks", "value": "1", "url": base}])
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    assert page.goto(base + "/?kind=mod&game=2").status == 200
    page.locator(".card-button").first.wait_for()
    assert page.locator(".card-button").count() == 30
    page.get_by_text("Загрузить ещё", exact=True).scroll_into_view_if_needed()
    page.wait_for_function("document.querySelectorAll('.card-button').length >= 60")
    page.get_by_role("button", name="Таблица", exact=True).click()
    page.locator(".row-toggle").first.click()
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
        page.get_by_role("link", name="Скачать архив").first.click()
    assert downloaded.value.suggested_filename == "Harmony.tar.zst"
    assert page.goto(base + "/mod/3/edit").status == 403
    assert page.goto(base + "/user/17/settings").status == 403
    context.add_cookies([{"name": "userID", "value": "17", "url": base}])
    assert page.goto(base + "/mod/3/edit").status == 200
    page.get_by_role("button", name="Карточка каталога").click()
    assert page.get_by_text("Предпросмотр в таблице").is_visible()
    page.get_by_role("button", name="BBCode").click()
    page.get_by_role("textbox", name="Краткое описание").fill("[b]Fixture[/b]")
    page.get_by_role("button", name="Визуально").click()
    assert page.locator(".ql-editor strong").inner_text() == "Fixture"
    page.get_by_role("button", name="Основное").click()
    page.get_by_role("textbox", name="Название").fill("Harmony fixture")
    page.get_by_role("button", name="Сохранить", exact=True).click()
    page.get_by_text("Изменения сохранены").wait_for()
    page.goto(base + "/mod/3")
    assert page.get_by_role("heading", name="Harmony fixture").is_visible()
    assert page.goto(base + "/game/2/edit").status == 200
    page.get_by_role("button", name="Теги игры").click()
    assert page.get_by_role("heading", name="Теги игры").is_visible()
    assert page.goto(base + "/user/17/settings").status == 200
    assert page.get_by_role("heading", name="Настройки").is_visible()
    assert not errors, errors
    context.close()
    nojs = browser.new_context(java_script_enabled=False)
    p = nojs.new_page()
    assert p.goto(base + "/?kind=mod&game=2").status == 200
    assert p.get_by_role("link", name="Harmony", exact=False).first.is_visible()
    assert p.goto(base + "/mod/3").status == 200
    assert p.get_by_role("heading", name="Harmony").is_visible()
    nojs.close()
    browser.close()
print("Browser checks passed: catalog, pagination, search, download, guest rights, editor, game tags, settings and SSR")
