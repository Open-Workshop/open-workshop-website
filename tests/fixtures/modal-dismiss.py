"""Browser regression checks for the shared modal with mock-api.mjs."""

import os

from playwright.sync_api import expect, sync_playwright

base = os.environ.get("OW_SITE_ORIGIN", "http://127.0.0.1:6671")


def backdrop(page, modal):
    bounds = modal.bounding_box()
    viewport = page.viewport_size
    for x, y in ((5, 5), (viewport["width"] - 5, 5), (5, viewport["height"] - 5)):
        if not (bounds["x"] <= x < bounds["x"] + bounds["width"]
                and bounds["y"] <= y < bounds["y"] + bounds["height"]):
            return x, y
    raise AssertionError("Expected exposed backdrop")


def check_modal(page, trigger, selector, inside):
    trigger.click()
    modal = page.locator(selector + "[open]")
    expect(modal).to_be_visible()
    modal.locator(inside).first.click()
    expect(modal).to_be_visible()
    x, y = backdrop(page, modal)
    # A pointer drag from the dialog out onto the backdrop is not a dismissal.
    box = modal.locator(inside).first.bounding_box()
    page.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
    page.mouse.down()
    page.mouse.move(x, y, steps=4)
    page.mouse.up()
    expect(modal).to_be_visible()
    page.mouse.click(x, y)
    expect(modal).to_have_count(0)
    trigger.click()
    expect(modal).to_be_visible()
    page.keyboard.press("Escape")
    expect(modal).to_have_count(0)


with sync_playwright() as pw:
    browser = pw.chromium.launch()
    context = browser.new_context(viewport={"width": 1440, "height": 900}, locale="ru-RU")
    cookies = [
        {"name": key, "value": value, "url": base}
        for key, value in (("cooks", "1"), ("ow_language", "ru"), ("userID", "17"))
    ]
    context.add_cookies(cookies)
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    assert page.goto(base + "/game/2/edit?tab=tags", wait_until="networkidle").ok
    editor = page.get_by_role("table", name="Группа", exact=True)
    check_modal(page, editor.get_by_role("button", name="Изменить Версии"), ".localized-name-dialog", "h2")

    assert page.goto(base + "/admin/genres", wait_until="networkidle").ok
    check_modal(page, page.get_by_role("button", name="Добавить жанр", exact=True), ".localized-name-dialog", "h2")

    assert page.goto(base + "/mod/3/edit", wait_until="networkidle").ok
    check_modal(page, page.get_by_role("button", name="Гайд по форматированию"), ".guide-dialog", "h2")
    check_modal(page, page.get_by_role("button", name="Добавить ссылку", exact=True).first, ".format-dialog", "h2")
    check_modal(page, page.get_by_role("button", name="Удалить", exact=True).first, ".modal", "h2")
    media = page.locator(".media-panel").get_by_role("button", name="Добавить изображение", exact=True)
    media.click()
    modal = page.locator(".media-dialog[open]")
    url = modal.get_by_role("textbox", name="URL изображения")
    url.fill("https://example.com/image.png")
    expect(modal).to_be_visible()
    page.mouse.click(*backdrop(page, modal))
    expect(modal).to_have_count(0)
    media.click()
    expect(url).to_have_value("")
    page.keyboard.press("Escape")
    expect(modal).to_have_count(0)

    # Only user-provided links open the warning. The site's own footer links are trusted.
    assert page.goto(base + "/mod/3", wait_until="networkidle").ok
    page.locator('.description-panel .description').evaluate("""el => {
        const a = document.createElement('a');
        a.href = 'https://example.com/';
        a.textContent = 'Mod homepage';
        el.append(a);
    }""")
    link = page.get_by_role("link", name="Mod homepage", exact=True)
    check_modal(page, link, ".external-dialog", "h2")
    assert not errors, errors

    mobile = browser.new_context(
        viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, locale="ru-RU"
    )
    mobile.add_cookies(cookies)
    page = mobile.new_page()
    assert page.goto(base + "/user/17", wait_until="networkidle").ok
    card = page.locator('.profile-cards .card-button[href="/mod/3"]')
    card.tap()
    sheet = page.locator(".sheet-dialog[open]")
    expect(sheet).to_be_visible()
    page.touchscreen.tap(*backdrop(page, sheet))
    expect(sheet).to_have_count(0)
    print("Verified desktop and touch backdrop dismissal across all modal types.")
