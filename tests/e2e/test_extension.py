"""Real Chromium E2E automated test suite for Hush extension and website."""

import functools
import http.server
import json
import os
import socketserver
import tempfile
import threading
import time
import urllib.parse
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
EXT_DIR = os.path.join(ROOT, "extension")
WEB_DIR = os.path.join(ROOT, "website")

BEACON_HITS = []


class TestHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == "/fixture":
            html = """<!doctype html>
<html>
<head><meta charset="utf-8"><title>Hush Fixture</title></head>
<body style="overflow:hidden;height:2000px">
  <div id="ad-box" class="adsbox" style="width:120px;height:60px">Ad</div>
  <div id="onetrust-banner-sdk" style="width:100px;height:40px">Cookie</div>
  <div id="pick-target" class="promo-card">Pick me</div>
  <script>
    window.__popupBlocked = (window.open('about:blank', '_blank') === null);
    window.__sameBeaconOk = navigator.sendBeacon('/beacon-same', 'ok');
    window.__crossBeaconRet = navigator.sendBeacon(
      'http://localhost:' + location.port + '/beacon-cross', 'track'
    );
  </script>
</body>
</html>"""
            body = html.encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return

        if parsed.path == "/tracking":
            body = f"<html><body>{self.path}</body></html>".encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return

        if parsed.path == "/ping":
            body = b'{"ok":true}'
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return

        if parsed.path == "/privacy":
            self.path = "/privacy.html"
        return super().do_GET()

    def do_POST(self):
        length = int(self.headers.get("Content-Length", "0") or 0)
        if length:
            self.rfile.read(length)
        BEACON_HITS.append((self.headers.get("Host", ""), self.path))
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()


class ThreadingHTTPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True


def run_tests():
    handler = functools.partial(TestHandler, directory=WEB_DIR)
    server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()

    try:
        with tempfile.TemporaryDirectory() as user_data:
            with sync_playwright() as p:
                launch_args = [
                    f"--disable-extensions-except={EXT_DIR}",
                    f"--load-extension={EXT_DIR}",
                ]
                if os.environ.get("CI"):
                    launch_args.append("--no-sandbox")
                ctx = p.chromium.launch_persistent_context(
                    user_data,
                    channel="chromium",
                    headless=True,
                    accept_downloads=True,
                    args=launch_args,
                )
                try:
                    sw = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event("serviceworker", timeout=15000)
                    ext_id = sw.url.split("/")[2]

                    # 0. Verify all params.json regex filters stay within Chromium RE2 memory limits
                    param_rules = json.load(open(os.path.join(EXT_DIR, "rules", "params.json"), encoding="utf-8"))
                    regex_checks = sw.evaluate(
                        """async (rules) => {
                          const out = [];
                          for (const r of rules) {
                            const res = await chrome.declarativeNetRequest.isRegexSupported({ regex: r.condition.regexFilter });
                            out.push({ id: r.id, ok: res.isSupported, reason: res.reason || null });
                          }
                          return out;
                        }""",
                        param_rules,
                    )
                    assert all(c["ok"] for c in regex_checks), f"Unsupported DNR regexes: {regex_checks}"
                    print("E2E PASS: all params.json regexFilter rules supported by Chromium RE2")

                    # 1. Test tracking parameter stripping (params.json)
                    page = ctx.new_page()
                    page.goto(f"http://127.0.0.1:{port}/tracking?utm_source=x&fbclid=y&ref=main&keep=ok")
                    assert "utm_source" not in page.url, f"utm_source not stripped: {page.url}"
                    assert "fbclid" not in page.url, f"fbclid not stripped: {page.url}"
                    assert "ref=main" in page.url and "keep=ok" in page.url, f"legit params lost: {page.url}"
                    print("E2E PASS: tracking parameter stripping (params.json)")

                    # 2. Test cosmetic hiding, cookie scroll unlock, popup guard, sendBeacon guard
                    BEACON_HITS.clear()
                    page.goto(f"http://127.0.0.1:{port}/fixture", wait_until="networkidle")
                    page.wait_for_function(
                        "() => document.documentElement.getAttribute('data-hush-popups') === 'on'"
                    )
                    page.wait_for_timeout(350)  # allow debounced scroll-unlock check to apply

                    ad_display = page.eval_on_selector("#ad-box", "el => getComputedStyle(el).display")
                    cookie_display = page.eval_on_selector("#onetrust-banner-sdk", "el => getComputedStyle(el).display")
                    body_overflow = page.evaluate("() => getComputedStyle(document.body).overflow")
                    popup_blocked = page.evaluate("() => window.__popupBlocked")
                    same_beacon = page.evaluate("() => window.__sameBeaconOk")
                    cross_ret = page.evaluate("() => window.__crossBeaconRet")

                    assert ad_display == "none", f"Expected .adsbox hidden, got {ad_display}"
                    assert cookie_display == "none", f"Expected cookie banner hidden, got {cookie_display}"
                    assert body_overflow == "auto", f"Expected scroll unlock overflow=auto, got {body_overflow}"
                    assert popup_blocked is True, "Expected unprompted window.open to be blocked"
                    assert same_beacon is True, "Expected same-site beacon call to succeed"
                    assert cross_ret is True, "Expected blocked cross-site beacon to return true"
                    assert any(path == "/beacon-same" for _, path in BEACON_HITS), f"Same-site beacon missing: {BEACON_HITS}"
                    assert not any(path == "/beacon-cross" for _, path in BEACON_HITS), f"Cross-site beacon leaked: {BEACON_HITS}"
                    print("E2E PASS: cosmetic hiding, cookie scroll unlock, pop-up & sendBeacon guard")

                    # 3. Test website index.html live self-test and browser tabs
                    web = ctx.new_page()
                    web.goto(f"http://127.0.0.1:{port}/", wait_until="networkidle")
                    web.click('[data-browser="edge"]')
                    assert web.text_content("#extUrl") == "edge://extensions"
                    web.click('[data-browser="brave"]')
                    assert web.text_content("#extUrl") == "brave://extensions"
                    web.click("#runTest")
                    web.wait_for_function(
                        "() => document.getElementById('chkNet').getAttribute('data-state') !== 'idle' && !document.getElementById('chkNet').textContent.includes('Testing')"
                    )
                    assert web.get_attribute("#chkNet", "data-state") == "pass", web.text_content("#chkNet")
                    assert web.get_attribute("#chkCos", "data-state") == "pass", web.text_content("#chkCos")
                    assert web.get_attribute("#chkGuard", "data-state") == "pass", web.text_content("#chkGuard")
                    print("E2E PASS: website self-test & browser tabs")

                    # 4. Test options.html (toggles, customBlocklist DNR blocking, backup export/import, pause site)
                    opts = ctx.new_page()
                    opts.goto(f"chrome-extension://{ext_id}/options.html", wait_until="networkidle")
                    assert opts.locator("#toggles input[type=checkbox]").count() == 10

                    # Verify lifetime stats recorded popups + beacons
                    opts.wait_for_function("() => !document.getElementById('stats').textContent.startsWith('0 ')")
                    stats_txt = opts.text_content("#stats")
                    assert "pop-ups" in stats_txt and "beacons" in stats_txt, stats_txt

                    # Add 'localhost' to custom blocklist and verify real Chromium DNR blocks fetch to localhost
                    opts.fill("#bl", "localhost")
                    opts.press("#bl", "Enter")
                    opts.wait_for_function("() => document.getElementById('blList').textContent.includes('localhost')")
                    page.wait_for_timeout(200)
                    blocked_status = page.evaluate(
                        f"() => fetch('http://localhost:{port}/ping').then(() => 'allowed').catch(() => 'blocked')"
                    )
                    assert blocked_status == "blocked", f"Expected customBlocklist to block localhost, got {blocked_status}"

                    # Export backup JSON
                    with opts.expect_download() as dl_info:
                        opts.click("#exportBtn")
                    dl = dl_info.value
                    backup_path = dl.path()
                    backup_data = json.load(open(backup_path, encoding="utf-8"))
                    assert backup_data["version"] == 1
                    assert "localhost" in backup_data["customBlocklist"]

                    # Import backup JSON after adding a paused domain (127.0.0.1)
                    opts.fill("#wl", "127.0.0.1")
                    opts.press("#wl", "Enter")
                    opts.wait_for_function("() => document.getElementById('wlList').textContent.includes('127.0.0.1')")
                    page.reload(wait_until="networkidle")
                    page.wait_for_function("() => document.documentElement.getAttribute('data-hush-popups') === 'off'")
                    assert page.eval_on_selector("#ad-box", "el => getComputedStyle(el).display") != "none"

                    # Restore backup (which clears 127.0.0.1 pause)
                    opts.set_input_files("#importFile", backup_path)
                    opts.wait_for_function("() => document.getElementById('ioMsg').textContent.includes('imported')")
                    assert "127.0.0.1" not in opts.text_content("#wlList")
                    print("E2E PASS: options.html (customBlocklist, export/import backup, pause toggle)")

                    # 5. Test popup.html loads cleanly and shows metrics
                    pop = ctx.new_page()
                    pop.goto(f"chrome-extension://{ext_id}/popup.html", wait_until="networkidle")
                    assert pop.text_content("#state") == "Protection on"
                    assert int(pop.text_content("#total")) >= 2
                    print("E2E PASS: popup.html")

                    print("ALL REAL CHROMIUM E2E TESTS PASSED!")
                finally:
                    ctx.close()
    finally:
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    run_tests()
