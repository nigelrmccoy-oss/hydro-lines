"""HL 30: test serve.py GET /api/live. Starts serve.py on a free port, pre-writes a fresh fake data/live/now.json
(backing up and restoring any real one), checks 200 + id live without a fetch, and that /data/private/ is still refused. No network to IESO
(the fresh file means the fetcher is not run). Usage: python3 tests/live_endpoint.py"""
import json, os, shutil, socket, subprocess, sys, tempfile, time, urllib.error, urllib.request
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LIVE = os.path.join(ROOT, "data", "live"); NOW = os.path.join(LIVE, "now.json")

def free_port():
    s = socket.socket(); s.bind(("127.0.0.1", 0)); p = s.getsockname()[1]; s.close(); return p

def get(port, path):
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}{path}", timeout=30) as r:
            return r.status, dict(r.headers), r.read()
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers), e.read()

def main():
    fails = []
    def ok(c, m):
        print(("ok " if c else "FAIL ") + m)
        if not c: fails.append(m)
    bak = tempfile.mkdtemp(); had_live = os.path.isdir(LIVE)
    if had_live: shutil.copytree(LIVE, os.path.join(bak, "live"))
    port = free_port(); proc = None
    try:
        os.makedirs(LIVE, exist_ok=True)
        with open(NOW, "w") as f: json.dump({"id": "live", "label": "fake", "date": "2026-12-23"}, f)
        proc = subprocess.Popen([sys.executable, os.path.join(ROOT, "tools", "serve.py"), str(port)], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(60):
            try: get(port, "/"); break
            except Exception: time.sleep(0.25)
        st, hd, body = get(port, "/api/live")
        ok(st == 200, f"/api/live status 200 (got {st})")
        ok(json.loads(body or b"{}").get("id") == "live", "/api/live returns id live")
        ok(hd.get("Cache-Control") == "no-store" and "json" in (hd.get("Content-Type") or ""), "json + no-store headers")
        ok("X-Live-Stale" not in hd, "fresh file: fetcher not run, no stale header")
        st2, _, b2 = get(port, "/api/live?x=1")
        ok(st2 == 200 and json.loads(b2)["id"] == "live", "query string ignored")
        st3, _, _ = get(port, "/data/private/x")
        ok(st3 in (403, 404), f"/data/private/x refused (got {st3})")
        ok(json.load(open(NOW)).get("label") == "fake", "fresh now.json left untouched")
    finally:
        if proc:
            proc.terminate()
            try: proc.wait(10)
            except Exception: proc.kill()
        shutil.rmtree(LIVE, ignore_errors=True)
        if had_live: shutil.copytree(os.path.join(bak, "live"), LIVE)
        shutil.rmtree(bak, ignore_errors=True)
    print("LIVE ENDPOINT FAIL " + "; ".join(fails) if fails else "LIVE ENDPOINT PASS")
    return 1 if fails else 0

if __name__ == "__main__":
    sys.exit(main())
