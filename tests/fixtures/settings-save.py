"""Browser regression checks for saving settings explicitly."""

import os

from playwright.sync_api import expect, sync_playwright

base = os.environ.get("OW_SITE_ORIGIN", "http://127.0.0.1:6671")
api = os.environ.get("OW_FIXTURE_ORIGIN", "http://127.0.0.1:6672")

with sync_playwright() as pw:
    browser = pw.chromium.launch()
    for width in (1440, 390):
        context = browser.new_context(viewport={"width": width, "height": 850}, locale="en-US")
        context.add_cookies(
            [{"name": key, "value": value, "url": base}
             for key, value in (("cooks", "1"), ("ow_language", "en"), ("userID", "17"))]
        )
        page = context.new_page()
        page.set_default_timeout(10000)
        page.set_default_navigation_timeout(20000)
        requests = []
        def mutation(request):
            if request.method in ("POST", "PUT", "PATCH", "DELETE") and (
                "/mod-moderators/" in request.url or request.url.endswith("/avatar")
            ):
                requests.append(request.method)
        page.on("request", mutation)

        # Seed the test API so the same test can be run again.
        target = api + "/games/2/mod-moderators/17"
        assert page.request.put(target, data={"rights_set_id": 1}).ok
        settings = base + "/game/2/edit?tab=access"
        assert page.goto(settings, wait_until="networkidle").ok
        remove = page.get_by_role("button", name="Remove moderator #17", exact=True)
        expect(remove).to_be_visible()
        remove.click()
        expect(remove).to_have_count(0)
        assert not requests
        page.once("dialog", lambda dialog: dialog.accept())
        page.locator(".brand").click()
        expect(page).to_have_url(base + "/")
        assert page.goto(settings, wait_until="networkidle").ok
        expect(remove).to_be_visible()
        remove.click()
        save = page.locator(".editor-buttons .primary")
        with page.expect_response(lambda response: response.url == target and response.request.method == "DELETE"):
            save.click()
        expect(remove).to_have_count(0)
        assert requests == ["DELETE"]
        requests.clear()
        field = page.get_by_role("combobox", name="Choose a moderator", exact=True)
        field.fill("Workshop")
        page.get_by_role("option", name="Workshop author", exact=False).click()
        page.get_by_role("button", name="Apply to draft", exact=True).click()
        expect(remove).to_be_visible()
        assert not requests
        with page.expect_response(lambda response: response.url == target and response.request.method == "PUT"):
            save.click()
        assert requests == ["PUT"]
        requests.clear()

        profile = api + "/profiles/17"
        assert page.request.patch(profile, data={"avatar_url": base + "/assets/images/image-not-found.webp"}).ok
        assert page.goto(base + "/user/17/settings", wait_until="networkidle").ok
        avatar = page.get_by_role("button", name="Remove avatar", exact=True)
        avatar.click()
        expect(page.get_by_role("button", name="Undo removal")).to_be_visible()
        assert not requests
        page.get_by_role("button", name="Undo removal").click()
        expect(avatar).to_be_visible()
        avatar.click()
        with page.expect_response(lambda response: response.url == profile + "/avatar" and response.request.method == "DELETE"):
            page.get_by_role("button", name="Save", exact=True).click()
        expect(avatar).to_have_count(0)
        assert requests == ["DELETE"]

        page.goto(base + "/?kind=mod&game=2", wait_until="networkidle")
        page.locator(".view-switch button").last.click()
        expect(page.locator(".catalog-table")).to_be_visible()
        assert next(cookie["value"] for cookie in context.cookies() if cookie["name"] == "ow_catalog_mode") == "table"
        page.reload(wait_until="networkidle")
        expect(page.locator(".catalog-table")).to_be_visible()
        print(f"{width}: staged moderation, avatar removal and remembered catalog layout passed.")
        context.close()
