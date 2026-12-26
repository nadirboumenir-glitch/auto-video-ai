import subprocess, sys, time
from playwright.sync_api import sync_playwright
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8766"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
try:
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for width in (390, 1280):
            page = browser.new_page(viewport={"width": width, "height": 800}); errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.goto("http://localhost:8766/")
            page.fill("#topic", "Test"); page.click("#hooksBtn"); page.click("#hooks button >> nth=0")
            page.click("#scriptBtn"); page.evaluate("document.querySelector('#duration').add(new Option('test','5'))"); page.select_option("#duration", "5")
            page.set_input_files("#images", "icon-512.png"); page.check("#mute"); page.check("#rights")
            page.click("#render"); page.wait_for_selector("text=Vidéo enregistrée", timeout=30000)
            page.reload(); page.click("[data-tab=videos]"); page.wait_for_selector("#list video")
            page.wait_for_function("document.querySelector('#list video').videoWidth > 0")
            page.click("text=Modifier"); assert page.input_value("#topic") == "Test"; page.click("[data-tab=videos]")
            with page.expect_download(): page.click("#list >> text=Sous-titres")
            page.select_option("#filter", "Publiée"); page.wait_for_function("!document.querySelector('#list video')")
            page.on("dialog", lambda d: d.accept()); page.select_option("#filter", "")
            page.click("text=Marquer publiée"); page.wait_for_selector("text=Test · Publiée")
            page.click("[data-tab=stats]"); page.wait_for_selector("text=Vidéos : 1")
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            assert not errors, errors
            print("OK", width); page.close()
        browser.close()
finally:
    srv.terminate()
