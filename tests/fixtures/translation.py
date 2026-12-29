import json
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright

base = "http://127.0.0.1:6671"
hits = []


class Mock(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        hits.append((self.path, self.headers.get("x-public-index")))
        assert len(self.headers["x-source-sha256"]) == 64
        self.send_response(200)
        self.send_header("Content-type", "application/x-ndjson")
        self.end_headers()
        retry = "/description/" in self.path
        for row in [
            {
                "delta": "[h2]Заголовок[/h2]\n[list]\n[*] [b]обрыв"
                if retry
                else "Тестовый [b]перево"
            },
            {
                "delta": "[/b]\n[*] [i]второй[/i]\n[/list]\n[img]https://other.invalid/example.png[/img]"
                if retry
                else "д[/b]"
            },
            {"done": True, "replacement": "Тестовый [b]перевод[/b]"}
            if retry
            else {"done": True},
        ]:
            self.wfile.write((json.dumps(row) + "\n").encode())
            self.wfile.flush()
            time.sleep(0.38)


mock = ThreadingHTTPServer(("127.0.0.1", 6673), Mock)
threading.Thread(target=mock.serve_forever, daemon=True).start()
with sync_playwright() as pw:
    browser = pw.chromium.launch(headless=True)
    ctx = browser.new_context(viewport={"width": 1360, "height": 650}, locale="ru-RU")
    ctx.add_cookies(
        [
            {"name": k, "value": v, "url": base}
            for k, v in [
                ("cooks", "1"),
                ("ow_language", "ru"),
                ("ow_catalog_mode", "grid"),
            ]
        ]
    )
    page = ctx.new_page()
    errs = []
    page.on("pageerror", lambda e: errs.append(str(e)))
    page.on(
        "response",
        lambda r: print("failed", r.status, r.url[:96]) if r.status >= 400 else None,
    )
    page.set_default_timeout(4500)

    def go(path):
        page.goto(base + path, wait_until="networkidle", timeout=17000)

    go("/?kind=mod&game=2")
    page.wait_for_timeout(600)
    assert not hits, hits
    page.locator(".card-button").first.click()
    page.locator(".preview-content .partial strong").filter(
        has_text="перево"
    ).first.wait_for()
    assert "[b]" not in page.locator(".preview-content .description").first.inner_text()
    page.locator(".preview-content .description strong").filter(
        has_text="перевод"
    ).first.wait_for()
    assert len(hits) == 1 and hits[0][0].endswith("/short_description/ru"), hits
    print("Preview", hits)
    page.keyboard.press("Escape")
    hits.clear()
    page.get_by_role("button", name="Таблица", exact=True).click()
    page.wait_for_timeout(2500)
    visible = page.locator(".catalog-table .short").evaluate_all(
        "els=>els.filter(e=>e.getBoundingClientRect().top<innerHeight&&e.getBoundingClientRect().bottom>0&&e.innerText).length"
    )
    print("Table", visible, len(hits))
    assert 0 < len(hits) <= visible < 30 and all(
        "/short_description/" in p for p, _ in hits
    )
    assert (
        "Тестовый перевод" in page.locator(".catalog-table .short").first.inner_text()
    )
    hits.clear()
    page.set_viewport_size(dict(width=1360, height=340))
    go("/mod/3")
    assert not hits, hits
    page.locator(".description-panel").evaluate(
        "e => e.scrollIntoView({block:'start'})"
    )
    stream = page.locator(".description-panel .partial")
    stream.locator("ul li strong").filter(has_text="обрыв").wait_for(state="attached")
    heading = stream.locator("h2").element_handle()
    assert heading.inner_text() == "Заголовок"
    stream.locator("ul li em").filter(has_text="второй").wait_for(state="attached")
    assert heading.evaluate("el => el.isConnected")
    assert not stream.locator("img").count()
    assert "[*" not in stream.inner_text()
    page.locator(".description-panel .description strong").filter(
        has_text="перевод"
    ).first.wait_for(state="attached")
    assert hits == [("/mod/3/description/ru", "0")], hits
    assert "обрыв" not in page.locator(".description-panel").inner_text()
    assert not stream.count()
    page.get_by_text("Показать оригинал", exact=True).click()
    assert "Тестовый" not in page.locator(".description-panel").inner_text()
    hits.clear()
    for status in ["verified", "pending", "impersonated"]:
        response = ctx.request.get(
            base + "/mod/3",
            headers={"x-crawler-engine": "google", "x-crawler-status": status},
        )
        markup = response.text()
        indexed = status != "impersonated"
        assert ("Тестовый" in markup) == indexed
        assert ('name="description" content="Тестовый перевод"' in markup) == indexed
    assert (
        sorted(hits)
        == [("/mod/3/description/ru", "1")] * 2
        + [("/mod/3/short_description/ru", "1")] * 2
    ), hits
    assert not errs, errs
    print("Full stream, original and crawler SSR OK")
    browser.close()
mock.shutdown()
