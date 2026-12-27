"""Run against the local OW_ISSUE_FIXTURE mock and a matching site only."""
from playwright.sync_api import expect, sync_playwright

base = "http://127.0.0.1:6671"
mock = "http://127.0.0.1:6672"
marker = "Restricted fixture description"
gate = "dialog.age-confirmation[open]"
badge = ".adult-badge"
errors = []


def fresh(width=1440, mode="grid", language="ru"):
    context = browser.new_context(viewport={"width": width, "height": 850}, locale="ru-RU")
    context.add_cookies([
        {"name": name, "value": value, "url": base}
        for name, value in (("cooks", "1"), ("ow_language", language), ("ow_catalog_mode", mode))
    ])
    page = context.new_page()
    page.set_default_timeout(5000)
    page.on("pageerror", lambda error: errors.append(str(error)))
    return page


def accept(page):
    dialog = page.locator(gate)
    expect(dialog).to_be_visible()
    assert dialog.evaluate("e => e.scrollWidth <= e.clientWidth + 1")
    dialog.locator(".primary").click()
    expect(dialog).to_have_count(0)
    cookie = next(c for c in page.context.cookies() if c["name"] == "ow_age_confirmed")
    assert cookie["value"] == "1" and cookie["expires"] > 0


with sync_playwright() as pw:
    browser = pw.chromium.launch()
    api = pw.request.new_context(base_url=mock)
    original = {}
    try:
        for path in ("/mods/3", "/modpacks/1"):
            item = api.get(path).json()
            original[path] = {key: item.get(key) for key in ("adult", "short_description", "description")}
            assert api.patch(path, data={"adult": True, "short_description": marker, "description": marker}).ok

        page = fresh()
        for path, kind in (("/mod/3", "мод"), ("/modpack/1", "модпак")):
            html = page.goto(base + path, wait_until="networkidle").text()
            assert marker not in html and 'property="og:image"' not in html
            expect(page.locator(gate)).to_be_visible()
            expect(page.locator("#age-detail")).to_have_text(f"Этот {kind} предназначен только для взрослых.")
            expect(page.locator("#age-remember")).to_be_visible()
            expect(page.locator(gate + " .adult-badge")).to_have_count(0)
            page.keyboard.press("Escape")
            expect(page).to_have_url(base + "/")
            assert not any(c["name"] == "ow_age_confirmed" for c in page.context.cookies())
        page.goto(base + "/mod/3", wait_until="networkidle")
        accept(page)
        expect(page.locator(".description-panel")).to_contain_text(marker)
        page.goto(base + "/modpack/1", wait_until="networkidle")
        expect(page.locator(gate)).to_have_count(0)
        expect(page.locator(badge).first).to_be_visible()
        expect(page.locator(".description-panel")).to_contain_text(marker)
        page.context.close()
        print("Direct links and remembered confirmation passed.", flush=True)

        for language, title in (("en", "Are you 18 or older?"), ("zh", "您已年满 18 岁吗？")):
            page = fresh(320, language=language)
            page.emulate_media(reduced_motion="reduce")
            page.goto(base + "/modpack/1", wait_until="networkidle")
            expect(page.locator("#age-title")).to_have_text(title)
            expect(page.locator(gate)).to_be_visible()
            assert page.locator(gate).evaluate("d => !d.getAnimations({subtree:true}).length")
            accept(page)
            page.context.close()
        print("Narrow translated dialogs with reduced motion passed.", flush=True)

        page = fresh()
        html = page.goto(base + "/user/17", wait_until="networkidle").text()
        assert marker not in html
        mod = page.locator('.profile-cards .card-button[href="/mod/3"]')
        expect(mod.locator(badge)).to_be_visible()
        expect(mod.locator("img")).to_have_attribute("src", "/assets/images/image-not-found.svg")
        mod.click()
        expect(page.locator("#age-detail")).to_have_text("Этот мод предназначен только для взрослых.")
        accept(page)
        expect(page.locator(".inline-preview")).to_contain_text(marker)
        page.context.close()
        print("Profile preview passed.", flush=True)

        for width, kind, value, mode in ((1440, "mod", "-1", "table"), (390, "modpack", "1", "grid")):
            page = fresh(width, mode)
            start = base + "/?kind=" + kind + "&game=2"
            page.goto(start, wait_until="networkidle")
            if width < 912:
                page.locator(".filter-button").click()
            select = page.locator('select[aria-label="Контент 18+"]:visible')
            select.select_option(value)
            expect(page.locator(gate)).to_be_visible()
            items = "модпаки" if kind == "modpack" else "моды"
            expect(page.locator("#age-detail")).to_have_text(f"В каталоге появятся {items} для взрослых.")
            expect(select).to_have_value("0")
            page.keyboard.press("Escape")
            expect(page.locator(gate)).to_have_count(0)
            expect(page).to_have_url(start)
            expect(select).to_have_value("0")
            select.select_option(value)
            accept(page)
            page.wait_for_url("**&adult=" + value)
            if page.locator(".sheet-dialog[open]").count():
                page.keyboard.press("Escape")
            card = ".row-toggle" if mode == "table" else ".card-button"
            expect(page.locator(card + " " + badge).first).to_be_visible()
            page.reload(wait_until="networkidle")
            expect(page.locator(gate)).to_have_count(0)
            expect(page.locator(card + " " + badge).first).to_be_visible()
            page.context.close()
            print(width, kind, "filter and badge passed.", flush=True)

        page = fresh()
        start = base + "/?kind=mod&game=2"
        html = page.goto(start + "&adult=1", wait_until="networkidle").text()
        assert marker not in html
        expect(page.locator(gate)).to_be_visible()
        page.mouse.click(10, 10)
        expect(page).to_have_url(start)
        page.goto(start + "&adult=1", wait_until="networkidle")
        accept(page)
        expect(page.locator(".card-button .adult-badge")).to_be_visible()
        expect(page.locator(".card-button")).to_have_count(1)
        assert not errors, errors
        print("URL filter confirmation and dismissal passed.")
    finally:
        for path, data in original.items():
            assert api.patch(path, data=data).ok
        browser.close()
