"""Browser regression checks with mock-api.mjs and OW_ISSUE_FIXTURE=1."""

import os
import re
from uuid import uuid4

from playwright.sync_api import expect, sync_playwright

base = os.environ.get("OW_SITE_ORIGIN", "http://127.0.0.1:6671")

with sync_playwright() as pw:
    browser = pw.chromium.launch()
    guest = browser.new_page()
    assert guest.goto(base + "/admin/genres").status == 403
    guest.close()

    context = browser.new_context(viewport={"width": 1440, "height": 900}, locale="en-US")
    context.add_cookies(
        [{"name": name, "value": value, "url": base}
         for name, value in (("cooks", "1"), ("ow_language", "en"), ("userID", "17"))]
    )
    page = context.new_page()
    page.set_default_timeout(7000)
    assert page.goto(base + "/?kind=mod&game=2", wait_until="networkidle").status == 200
    toggle = page.locator(".account-toggle")
    toggle.click()
    expect(toggle).to_have_attribute("aria-expanded", "true")
    toggle.click()
    versions = page.locator(".filters .options summary").filter(has_text="Versions")
    expect(versions.locator(".tag-count")).to_have_text("50")
    versions.click()
    expect(page.get_by_text("Test tag 52", exact=True)).to_be_visible()
    search = page.get_by_role("searchbox", name="Find a tag")
    search.fill("tag 52")
    expect(page.locator(".filters .options .option-row")).to_have_count(1)
    expect(page.get_by_text("Test tag 52", exact=True)).to_be_visible()
    search.clear()
    expect(page.get_by_text("Test tag 52", exact=True)).to_be_visible()
    search.fill("玩法")
    expect(page.get_by_text("Gameplay", exact=True)).to_be_visible()
    search.clear()
    expect(page.get_by_role("button", name="Show more", exact=True)).to_have_count(0)
    result = page.request.get(base + "/api/catalog?game=2&kind=mod&independents=yes").json()
    assert result["pagination"]["total"] == 1
    assert [card["id"] for card in result["items"]] == [4]

    assert page.goto(base + "/mod/3", wait_until="networkidle").status == 200
    expect(page.locator(".authors").get_by_role("link", name="User #99 Author")).to_be_attached()
    expect(page.locator(".authors").get_by_role("link", name="Workshop author Owner · Моддер")).to_be_attached()

    expect(page.locator(".site-header > a[href='/mod/add']")).to_have_count(0)
    expect(page.locator(".description-panel > h2")).to_have_count(0)
    for width in (1920, 390):
        page.set_viewport_size({"width": width, "height": 820})
        hero = page.locator(".hero-stage").bounding_box()
        strip = page.locator(".thumbnails").bounding_box()
        assert abs(hero["width"] - strip["width"]) < 1
        assert abs(hero["width"] * 9 / 16 - hero["height"]) < 1
        assert abs(hero["x"] - strip["x"]) < 1
        page.locator(".dependency-shortcut:visible").click()
        section = page.locator(".dependencies.highlight")
        expect(section).to_be_focused()
        expect(section).to_be_in_viewport()
    page.set_viewport_size({"width":1440, "height":900})
    fixture_api = os.environ.get("OW_FIXTURE_ORIGIN", "http://127.0.0.1:6672")
    assert page.request.put(fixture_api + "/profiles/17/rating", data={"value": -1}).ok
    assert page.goto(base + "/user/17", wait_until="networkidle").status == 200
    up = page.get_by_role("button", name="Like", exact=True)
    down = page.get_by_role("button", name="Dislike", exact=True)
    expect(down).to_have_attribute("aria-pressed", "true")
    expect(page.get_by_text("92%", exact=True)).to_be_visible()
    up.click()
    expect(up).to_have_attribute("aria-pressed", "true")
    expect(page.get_by_text("100%", exact=True)).to_be_visible()
    expect(page.get_by_text("92%", exact=True)).to_be_visible()
    page.reload(wait_until="networkidle")
    expect(up).to_have_attribute("aria-pressed", "true")
    expect(page.get_by_text("92%", exact=True)).to_be_visible()
    expect(page.get_by_text("100%", exact=True)).to_be_visible()

    assert page.goto(base + "/mod/3", wait_until="networkidle").ok
    rating = page.locator(".entity-rating")
    dislike = rating.get_by_role("button", name="Dislike", exact=True)
    dislike.click()
    expect(dislike).to_have_attribute("aria-pressed", "true")
    expect(dislike).to_have_class(re.compile(r"\bnegative\b"))
    page.set_viewport_size({"width": 390, "height": 844})
    expect(dislike).to_be_visible()
    expect(dislike).to_have_attribute("aria-pressed", "true")
    dislike.click()
    expect(dislike).to_have_attribute("aria-pressed", "false")
    page.set_viewport_size({"width": 1440, "height": 900})

    page.locator(".account-toggle").click()
    page.get_by_role("link", name="Manage genres").click()
    expect(page.get_by_role("heading", name="Manage genres")).to_be_visible()
    suffix = uuid4().hex[:6]
    name = "Test genre " + suffix
    russian = "Тестовый жанр " + suffix
    updated = "Renamed genre " + suffix
    page.get_by_role("button", name="Add genre").click()
    form = page.get_by_role("dialog").locator("form")
    form.get_by_role("textbox", name="English", exact=True).fill(name)
    form.get_by_role("textbox", name="Русский", exact=True).fill(russian)
    form.get_by_role("button", name="Save", exact=True).click()
    table = page.get_by_role("table", name="Genre", exact=True)
    expect(table.get_by_role("columnheader", name="English")).to_be_visible()
    item = table.get_by_role("row").filter(has_text=name)
    expect(item).to_be_visible()
    expect(item).not_to_contain_text(re.compile(r"#\d+"))
    original = item.get_by_role("button", name=f"English · {name} ·", exact=False)
    translation = item.get_by_role("button", name=f"Русский · {russian}", exact=False)
    expect(original.get_by_text("Original", exact=True)).to_be_visible()
    expect(translation.get_by_text("Original", exact=True)).to_have_count(0)
    item.get_by_role("button", name=f"Русский · {russian}", exact=False).click()
    expect(form.get_by_role("textbox", name="Русский", exact=True)).to_be_focused()
    page.keyboard.press("Escape")
    expect(page.get_by_role("dialog")).to_have_count(0)
    expect(translation).to_be_focused()
    translation.click()
    form.get_by_role("textbox", name="English", exact=True).fill(updated)
    form.get_by_role("button", name="Save", exact=True).click()
    expect(page.get_by_role("dialog")).to_have_count(0)
    renamed = table.get_by_role("row").filter(has_text=updated)
    expect(renamed).to_be_visible()
    page.once("dialog", lambda dialog: dialog.accept())
    renamed.get_by_role("button", name=f"Delete genre · {updated}", exact=True).click()
    expect(renamed).to_have_count(0)
    assert page.goto(base + "/game/2/edit?tab=tags", wait_until="networkidle").status == 200
    groups = page.get_by_role("table", name="Group", exact=True)
    expect(groups.get_by_role("columnheader", name="English")).to_be_visible()
    expect(page.locator(".matrix").filter(has_text=re.compile(r"#\d+"))).to_have_count(0)
    tag = page.get_by_role("checkbox", name="Select Gameplay", exact=True)
    tag.check()
    expect(page.get_by_role("button", name="Deselect all", exact=True)).to_be_visible()
    tag.uncheck()
    expect(groups.get_by_role("button", name="Русский · Версии · Original", exact=True)).to_be_visible()
    groups.get_by_role("button", name="English · Versions", exact=True).click()
    expect(page.locator("dialog[open] [data-lang=en]")).to_be_focused()
    expect(page.locator("dialog[open] h2")).not_to_contain_text(re.compile(r"#\d+"))
    mobile = browser.new_page(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, locale="en-US")
    mobile.context.add_cookies(context.cookies())
    assert mobile.goto(base + "/admin/genres", wait_until="networkidle").status == 200
    expect(mobile.get_by_role("table", name="Genre")).to_be_visible()
    mobile.get_by_role("button", name="English · strategy · Original", exact=True).tap()
    expect(mobile.get_by_role("textbox", name="English", exact=True)).to_be_focused()
    assert mobile.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth")
    print("Verified catalog, profile, genre CRUD and tag-table selection and editing.")
