"""Regression tests for submitting header searches and dismissing search results."""

import os

from playwright.sync_api import expect, sync_playwright

base = os.environ.get("OW_SITE_ORIGIN", "http://127.0.0.1:6671")
api = os.environ.get("OW_FIXTURE_ORIGIN", "http://127.0.0.1:6672")

with sync_playwright() as pw:
    browser = pw.chromium.launch()
    for width in (1440, 390):
        context = browser.new_context(
            viewport={"width": width, "height": 850},
            locale="en-US",
            has_touch=width == 390,
            is_mobile=width == 390,
        )
        context.add_cookies(
            [{"name": key, "value": value, "url": base}
             for key, value in (("cooks", "1"), ("ow_language", "en"), ("userID", "17"))]
        )
        page = context.new_page()
        page.set_default_timeout(7000)
        assert page.goto(base + "/?kind=mod&game=2", wait_until="networkidle").ok
        header = page.get_by_role("banner")
        search = header.get_by_role("searchbox")
        submit = header.get_by_role("button", name="Search mods", exact=True)
        search.fill(" Harmony ")
        if width == 390:
            submit.tap()
        else:
            submit.click()
        page.wait_for_url(base + "/?kind=mod&game=2&name=Harmony")
        expect(search).to_have_value("Harmony")
        search.clear()
        search.press("Enter")
        page.wait_for_url(base + "/?kind=mod&game=2")
        if width == 390:
            page.get_by_role("button", name="Filters", exact=True).tap()
        query = page.get_by_role("searchbox", name="Find a dependency or conflict", exact=True)
        results = page.get_by_role("region", name="Mod search results")
        with page.expect_request(lambda request: "/api/catalog/options?" in request.url):
            query.fill("Har")
        query.press("Escape")
        expect(results).to_have_count(0)
        expect(query).to_be_focused()
        query.fill("Harmony")
        expect(results.get_by_text("Harmony", exact=True)).to_be_visible()
        query.press("Escape")
        expect(results).to_have_count(0)

        assert page.goto(base + "/mod/3/edit", wait_until="networkidle").ok
        picker = page.get_by_role("combobox", name="Add dependency", exact=True)
        options = page.get_by_role("listbox", name="Add dependency", exact=True)
        with page.expect_request(lambda request: request.url.startswith(api + "/mods?")):
            picker.fill("Indep")
        picker.press("Escape")
        expect(options).to_have_count(0)
        expect(picker).to_be_focused()
        picker.fill("Independent mod")
        expect(options.get_by_role("option", name="Independent mod", exact=False)).to_be_visible()
        picker.press("Enter")
        expect(options).to_have_count(0)
        expect(page.get_by_text("Independent mod", exact=True)).to_be_visible()
        print(f"{width}: search dismissal and keyboard selection passed.")
        context.close()
