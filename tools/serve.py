"""Local dev server for HYDRO-LINES: binds 127.0.0.1 only and refuses /data/private/ and dot-paths to anything but a localhost Host header.
Usage: python3 tools/serve.py [port]   (default 8790). Ctrl-C to stop."""
import http.server, sys, os, functools, threading, subprocess, time
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FETCH_LOCK = threading.Lock()
LAST_FETCH_TIME = 0

def fetch_live():
    global LAST_FETCH_TIME
    if time.time() - LAST_FETCH_TIME < 300:  # 5 minutes
        return
    try:
        subprocess.run([sys.executable, 'tools/fetch_live.py', '--quiet'], cwd=ROOT, timeout=120)
        LAST_FETCH_TIME = time.time()
    except Exception as e:
        print(f"Fetch failed: {e}", file=sys.stderr)

class H(http.server.SimpleHTTPRequestHandler):
    def _blocked(self):
        p = self.path.split("?", 1)[0].lower()
        host = (self.headers.get("Host") or "").split(":")[0]
        if "/." in p: return True                      # .git, .env, ...
        if p.startswith("/data/private/") and host not in ("127.0.0.1", "localhost"): return True
        return False

    def do_GET(self):
        if self._blocked(): return self.send_error(404)
        if self.path == '/api/live':
            with FETCH_LOCK:
                fetch_live()
                try:
                    with open(os.path.join(ROOT, 'data', 'live', 'now.json'), 'r') as f:
                        data = f.read()
                        self.send_response(200)
                        self.send_header('Content-Type', 'application/json')
                        self.send_header('Cache-Control', 'no-store')
                        self.end_headers()
                        self.wfile.write(data.encode('utf-8'))
                except FileNotFoundError:
                    self.send_error(503, '{"error":"No live data available"}')
                except Exception as e:
                    self.send_error(500, f'{{"error":"{str(e)}"}}')
        else:
            return super().do_GET()

    def do_HEAD(self):
        if self._blocked(): return self.send_error(404)
        if self.path == '/api/live':
            with FETCH_LOCK:
                fetch_live()
                try:
                    with open(os.path.join(ROOT, 'data', 'live', 'now.json'), 'r') as f:
                        self.send_response(200)
                        self.send_header('Content-Type', 'application/json')
                        self.send_header('Cache-Control', 'no-store')
                        self.end_headers()
                except FileNotFoundError:
                    self.send_error(503, '{"error":"No live data available"}')
                except Exception as e:
                    self.send_error(500, f'{{"error":"{str(e)}"}}')
        else:
            return super().do_HEAD()

port = int(sys.argv[1]) if len(sys.argv) > 1 else 8790
srv = http.server.ThreadingHTTPServer(("127.0.0.1", port), functools.partial(H, directory=ROOT))
print(f"serving {ROOT} on http://127.0.0.1:{port}/ (localhost only)", flush=True)
try: srv.serve_forever()
except KeyboardInterrupt: pass
