"""Run against the local Website and mock-api.mjs with at least two pages of mods."""
import os
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

base = os.environ.get("OW_SITE_ORIGIN", "http://127.0.0.1:6671")
catalog = base + "/?kind=mod&game=2"
cards = "article[data-card-id]"


def expect_cover(card):
    # A loaded img still owns the geometry when a bitmap is painting the cover.
    # Check what the user sees, including after an offscreen card is restored.
    image = card.locator("img.visible")
    expect(image).to_have_count(1)
    expect(card.locator(".image-skeleton")).to_have_count(0)
    canvas = card.locator("canvas.cover.visible")
    if not canvas.count():
        expect(image).to_have_css("opacity", "1")
        return
    expect(canvas).to_have_css("opacity", "1")
    assert canvas.evaluate("""node => {
        const img = node.parentElement.querySelector('img');
        const box = img.getBoundingClientRect();
        const scale = Math.min(box.width / img.naturalWidth, box.height / img.naturalHeight)
            * devicePixelRatio;
        return node.width > 0 && node.height > 0
            && Math.abs(node.width - img.naturalWidth * scale) < 2
            && Math.abs(node.height - img.naturalHeight * scale) < 2;
    }""")


def round_trip(browser, width, mode):
    mobile = width < 912
    context = browser.new_context(
        viewport={"width": width, "height": 780}, locale="en-US", has_touch=mobile,
        is_mobile=mobile, reduced_motion="reduce",
        device_scale_factor=1.25 if mode == "grid" and not mobile else 1,
    )
    context.add_cookies([
        {"name": key, "value": value, "url": base}
        for key, value in [("cooks", "1"), ("ow_language", "en"), ("ow_catalog_mode", mode)]
    ])
    page = context.new_page()
    errors, requests = [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("request", lambda r: requests.append(r.url) if urlsplit(r.url).path == "/api/catalog" else None)
    page.set_default_timeout(8000)
    page.goto(catalog, wait_until="networkidle")
    items = page.locator(cards)
    first = items.first
    expect_cover(first)
    first_id = first.get_attribute("data-card-id")
    first_url = first.locator("a").first.get_attribute("href")
    first_height = first.bounding_box()["height"]

    # Cross multiple page boundaries before reversing direction. Keep the true
    # order, including any deduplication done by the catalog.
    while items.count() < 150 and page.locator(".load-more").count():
        count = items.count()
        page.locator(".load-more").scroll_into_view_if_needed()
        page.wait_for_function("n => document.querySelectorAll('[data-card-id]').length > n", arg=count)
    ids = items.evaluate_all("nodes => nodes.map(n => n.dataset.cardId)")
    assert len(set(ids)) == len(ids) >= 60
    expect(first.locator("img")).to_have_count(0)
    expect(first.locator("canvas")).to_have_count(0)
    assert abs(first.bounding_box()["height"] - first_height) < 1
    item = items.nth(len(ids) // 2)
    item.evaluate("el => el.scrollIntoView({block:'center'})")
    expect(item.locator("img.visible")).to_have_count(1)
    link = item.locator("a").first
    link.click()
    overlay = page.locator(".sheet-dialog[open]" if mobile else ".inline-preview")
    details = overlay.get_by_role("link", name="Details")
    expect(details).to_be_visible()
    top = item.bounding_box()["y"]
    target = details.get_attribute("href")
    details.click()
    page.wait_for_url(base + target)
    page.go_back()
    expect(overlay).to_be_visible()
    expect(item.locator("img.visible")).to_have_count(1)
    page.wait_for_function("""([id, top]) => {
        const el = document.querySelector('[data-card-id="' + id + '"]')
        return el && Math.abs(el.getBoundingClientRect().top - top) < 2
    }""", arg=[ids[len(ids) // 2], top])
    page.keyboard.press("Escape")
    expect(overlay).to_have_count(0)
    before = len(requests)
    for index in range(len(ids) // 2, -1, -7):
        card = items.nth(index)
        card.evaluate("el => el.scrollIntoView({block:'center'})")
        expect_cover(card)
        expect(card).to_have_attribute("data-card-id", ids[index])
    page.evaluate("window.scrollTo(0,0)")
    expect_cover(first)
    expect(first).to_have_attribute("data-card-id", first_id)
    expect(first.locator("a").first).to_have_attribute("href", first_url)
    assert items.evaluate_all("nodes => nodes.map(n => n.dataset.cardId)") == ids
    assert len(requests) == before

    # A focus jump can land on a link before the intersection observer fires.
    # Restoring its contents must not replace the link or lose keyboard focus.
    last = items.last
    expect(last.locator("img")).to_have_count(0)
    last_link = last.locator("a").first
    last_link.evaluate("node => node.focus({preventScroll: true})")
    expect(last.locator("img")).to_have_count(1)
    expect(last_link).to_be_focused()
    if mode == "table":
        # A failed bitmap conversion must leave the native image visible in the grid.
        page.evaluate("""() => {
            window.createImageBitmap = async () => { throw new Error('test conversion failure') };
        }""")
    page.locator(".view-switch button").nth(1 if mode == "grid" else 0).click()
    expect(first.locator(".row-toggle" if mode == "grid" else ".card-button")).to_have_count(1)
    expect_cover(first)
    if mode == "table":
        expect(first.locator("img")).to_have_css("opacity", "1")
    assert first.get_attribute("data-card-id") == first_id
    assert not errors, errors
    print(width, mode, len(ids), "cards, scroll and browser history OK")
    context.close()


with sync_playwright() as pw:
    browser = pw.chromium.launch()
    for width in (1440, 390):
        for mode in ("grid", "table"):
            round_trip(browser, width, mode)
    browser.close()
