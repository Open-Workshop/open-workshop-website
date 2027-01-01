import os
from pathlib import Path
from playwright.sync_api import sync_playwright

output = Path(os.environ["OW_SCREENSHOT_DIR"])
output.mkdir(parents=True, exist_ok=True)
base = "http://127.0.0.1:6671"
with sync_playwright() as pw:
    browser = pw.chromium.launch(headless=True)
    for label, width, height in [("desktop", 1440, 980), ("mobile", 390, 844)]:
        context = browser.new_context(viewport={"width": width, "height": height}, device_scale_factor=1, locale="ru-RU")
        context.add_cookies([
            {"name": "cooks", "value": "1", "url": base},
            {"name": "ow_language", "value": "ru", "url": base},
        ])
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(base + "/?kind=mod&game=2")
        page.wait_for_timeout(1200)
        page.screenshot(path=output / f"{label}-catalog.png")
        page.get_by_role("button", name="Карточки", exact=True).click()
        page.locator(".card-button").first.click()
        page.wait_for_timeout(250)
        page.screenshot(path=output / f"{label}-expanded.png")
        if label == "mobile":
            page.get_by_role("button", name="Закрыть", exact=True).click()
        page.get_by_role("button", name="Таблица", exact=True).click()
        page.wait_for_timeout(300)
        page.screenshot(path=output / f"{label}-table.png")
        page.locator(".row-toggle").first.click()
        page.wait_for_timeout(250)
        page.screenshot(path=output / f"{label}-table-expanded.png")
        for path, name, auth in [
            ("/mod/3", "mod", False), ("/modpack/1", "modpack", False),
            ("/user/17", "profile", False), ("/login", "login", False),
            ("/api/login-popup?provider=yandex", "consent", False),
            ("/about", "about", False), ("/apis", "apis", False),
            ("/mod/3/edit", "editor", True), ("/mod/add", "add", True),
            ("/user/17/settings", "settings", True), ("/user/17/rating/history", "history", True),
            ("/game/2/edit", "game-edit", True)]:
            if auth:
                context.add_cookies([{"name":"userID", "value":"17", "url":base}])
            response = page.goto(base+path)
            assert response.status == 200, (path, response.status)
            page.wait_for_timeout(500)
            page.screenshot(path=output / f"{label}-{name}.png")
            if page.locator("body").evaluate("(el) => el.scrollWidth") > width+2:
                print("overflow", label, name)
        if errors:
            raise RuntimeError(f"{label} JavaScript errors: {errors}")
        context.close()
    browser.close()
