import os
from playwright.sync_api import expect, sync_playwright

base = os.environ.get('OW_SITE_ORIGIN', 'http://127.0.0.1:6671')

with sync_playwright() as pw:
    browser = pw.chromium.launch()
    context = browser.new_context(locale='en-US')
    page = context.new_page()
    response = page.goto(base + '/login')
    assert response.status == 200 and response.headers['content-language'] == 'en'
    assert 'Log in to Open Workshop' in response.text()
    expect(page.locator('.providers a')).to_have_text(['Continue with Google', 'Continue with Yandex'])
    expect(page.locator('.login-form button[type=submit]')).to_have_text('Log in')
    notice = page.locator('.language-notice')
    login = page.locator('input[autocomplete=username]')
    login.fill('unfinished')
    notice.locator('button[lang="zh-Hans"]').click()
    expect(notice).to_have_count(0)
    expect(page.locator('html')).to_have_attribute('lang', 'zh-Hans')
    expect(login).to_have_value('unfinished')
    expect(page.locator('h1')).to_have_text('登录 Open Workshop')
    assert page.url == base + '/login'

    popup = context.new_page()
    response = popup.goto(base + '/login?popup=1')
    assert response.headers['content-language'] == 'zh-Hans'
    expect(popup.locator('h1')).to_have_text('登录 Open Workshop')
    expect(popup.locator('.language-notice')).to_have_count(0)
    popup.close()

    page.locator('footer select').select_option('en')
    expect(login).to_have_value('unfinished')
    page.reload()
    expect(page.locator('h1')).to_have_text('Log in to Open Workshop')
    expect(notice).to_have_count(0)
    context.clear_cookies()
    page.reload()
    notice.locator('.primary').click()
    expect(notice).to_have_count(0)
    page.reload()
    expect(notice).to_have_count(0)
    browser.close()
