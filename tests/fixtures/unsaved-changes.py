"""Browser regression checks for the shared unsaved-change warning."""

import os

from playwright.sync_api import expect, sync_playwright

base = os.environ.get("OW_SITE_ORIGIN", "http://127.0.0.1:6671")
warning = "You have unsaved changes"

with sync_playwright() as pw:
    browser = pw.chromium.launch()
    for width in (1440, 390):
        context = browser.new_context(viewport={"width": width, "height": 850}, locale="en-US")
        context.add_cookies(
            [{"name": key, "value": value, "url": base}
             for key, value in (("cooks", "1"), ("ow_language", "en"), ("userID", "17"))]
        )
        page = context.new_page()
        page.set_default_timeout(7000)
        for path, label in (("/game/add", "Name *"), ("/mod/3/edit", "Name"),
                            ("/user/17/settings", "Username")):
            assert page.goto(base + path, wait_until="networkidle").ok
            text = page.get_by_role("textbox", name=label, exact=True)
            text.fill("Unsaved update")
            if path == "/mod/3/edit":
                page.get_by_role("button", name="Catalog card", exact=True).click()
                expect(page).to_have_url(base + path + "?tab=card")
                page.get_by_role("button", name="General", exact=True).click()
                expect(text).to_have_value("Unsaved update")

            def stay(dialog):
                dialog.dismiss()

            page.once("dialog", stay)
            with page.expect_event("dialog", timeout=5000) as pending:
                page.locator(".brand").click()
            assert warning.casefold() in pending.value.message.casefold(), path
            expect(page).to_have_url(base + path)
            expect(text).to_have_value("Unsaved update")
            page.once("dialog", lambda dialog: dialog.accept())
            page.locator(".brand").click()
            expect(page).to_have_url(base + "/")
        print(f"{width}: create, edit and account forms share the navigation warning.")
        context.close()
