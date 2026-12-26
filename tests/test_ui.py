import subprocess, sys, time
from playwright.sync_api import sync_playwright
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8765"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
try:
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for width in (390, 1280):
            ctx = browser.new_context(viewport={"width": width, "height": 800}, permissions=["clipboard-read", "clipboard-write"])
            page = ctx.new_page(); errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.goto("http://localhost:8765/")
            assert page.is_visible("#tab-home")
            for tab in ("radar", "channels", "settings", "home"):
                page.click(f"#nav-{tab}"); assert page.is_visible(f"#tab-{tab}"), tab
            for lang in ("fr", "en", "ar", "dz"):
                page.click("#nav-settings"); page.select_option("#script-lang", lang)
                page.evaluate("showTab('create')"); page.fill("#topic", "Test " + lang)
                page.click("text=Générer le script"); assert "Test " + lang in page.input_value("#script-output")
                page.click("text=Copier la demande"); assert "Test " + lang in page.evaluate("navigator.clipboard.readText()")
                page.click("#nav-channels"); page.click("text=Créer le pack")
            page.reload(); page.click("#nav-channels")
            assert page.locator("#proj-list .item").count() == 4
            page.click("#nav-radar"); page.wait_for_selector("#trend-list .item")
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            assert not errors, errors
            print("OK", width); ctx.close()
        browser.close()
finally:
    srv.terminate()
