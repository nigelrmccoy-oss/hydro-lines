"""Local dev server for HYDRO-LINES: binds 127.0.0.1 only and refuses /data/private/ and dot-paths to anything but a localhost Host header.
Usage: python3 tools/serve.py [port]   (default 8790). Ctrl-C to stop."""
import http.server, sys, os, functools, threading, subprocess, time, hashlib, json, shutil
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FETCH_LOCK = threading.Lock()
LAST_FETCH_TIME = 0
LAST_FETCH_FAILED = False
CACHE_LOCK = threading.Lock()

def fetch_live(force=False):
    """HL 30: run tools/fetch_live.py when data/live/now.json is missing or older than 5 min. Never attempts more than once
    per 5 min (even on failure); force=1 ignores the file-age check but keeps a 60 s minimum between attempts.
    Returns True when the last attempt failed (callers add X-Live-Stale)."""
    global LAST_FETCH_TIME, LAST_FETCH_FAILED
    path = os.path.join(ROOT, 'data', 'live', 'now.json')
    now = time.time()
    since = now - LAST_FETCH_TIME
    fresh = os.path.exists(path) and now - os.path.getmtime(path) < 300
    if since < (60 if force else 300) or (fresh and not force):
        return LAST_FETCH_FAILED
    LAST_FETCH_TIME = now
    try:
        r = subprocess.run([sys.executable, 'tools/fetch_live.py', '--quiet'], cwd=ROOT, timeout=120)
        LAST_FETCH_FAILED = r.returncode != 0 or not os.path.exists(path)
    except Exception as e:
        print(f"Fetch failed: {e}", file=sys.stderr); LAST_FETCH_FAILED = True
    return LAST_FETCH_FAILED

def live_response(handler):
    from urllib.parse import urlsplit, parse_qs
    q = parse_qs(urlsplit(handler.path).query)
    force = q.get('force', ['0'])[0] == '1'
    with FETCH_LOCK:
        failed = fetch_live(force)
        path = os.path.join(ROOT, 'data', 'live', 'now.json')
        try:
            with open(path, 'rb') as f: data = f.read()
            json.loads(data)
        except Exception:
            body = b'{"error":"No live data available"}'
            handler.send_response(503)
            handler.send_header('Content-Type', 'application/json')
            handler.send_header('Cache-Control', 'no-store')
            handler.send_header('Content-Length', str(len(body)))
            handler.end_headers()
            if handler.command != 'HEAD': handler.wfile.write(body)
            return
    handler.send_response(200)
    handler.send_header('Content-Type', 'application/json')
    handler.send_header('Cache-Control', 'no-store')
    if failed: handler.send_header('X-Live-Stale', '1')
    handler.send_header('Content-Length', str(len(data)))
    handler.end_headers()
    if handler.command != 'HEAD': handler.wfile.write(data)

def get_cache_dir():
    return os.environ.get('HL_CACHE_DIR', os.path.join(os.path.expanduser('~'), '.cache', 'hydro-lines', 'map-cache'))

def get_cache_cap():
    cap_str = os.environ.get('HL_CACHE_CAP')
    return int(cap_str) if cap_str else 16 * 2**30  # 16 GB default

def sha256_key(key):
    return hashlib.sha256(key.encode('utf-8')).hexdigest()

def load_index(cache_dir):
    index_path = os.path.join(cache_dir, 'index.json')
    if not os.path.exists(index_path):
        return {}
    try:
        with open(index_path, 'r') as f:
            return json.load(f)
    except:
        return {}

def save_index(cache_dir, index):
    tmp_path = os.path.join(cache_dir, 'index.json.tmp')
    index_path = os.path.join(cache_dir, 'index.json')
    try:
        with open(tmp_path, 'w') as f:
            json.dump(index, f)
        os.replace(tmp_path, index_path)
    except:
        pass

def evict_if_needed(cache_dir, index):
    cap = get_cache_cap()
    total_size = sum(item['size'] for item in index.values())
    if total_size <= cap:
        return

    # Sort by timestamp (oldest first)
    sorted_items = sorted(index.items(), key=lambda x: x[1]['t'])
    to_remove = []
    removed_size = 0

    for key, item in sorted_items:
        to_remove.append(key)
        removed_size += item['size']
        if total_size - removed_size <= cap:
            break

    for key in to_remove:
        file_hash = sha256_key(key)
        bin_path = os.path.join(cache_dir, f'{file_hash}.bin')
        json_path = os.path.join(cache_dir, f'{file_hash}.json')
        try:
            if os.path.exists(bin_path):
                os.remove(bin_path)
            if os.path.exists(json_path):
                os.remove(json_path)
            del index[key]
        except:
            pass

    save_index(cache_dir, index)

def ensure_cache_dir():
    cache_dir = get_cache_dir()
    os.makedirs(cache_dir, exist_ok=True)
    return cache_dir

class H(http.server.SimpleHTTPRequestHandler):
    def _blocked(self):
        p = self.path.split("?", 1)[0].lower()
        host = (self.headers.get("Host") or "").split(":")[0]
        if "/." in p: return True                      # .git, .env, ...
        if p.startswith("/data/private/") and host not in ("127.0.0.1", "localhost"): return True
        return False

    def _check_host(self):
        host = (self.headers.get("Host") or "").split(":")[0]
        return host in ("127.0.0.1", "localhost")

    def _check_key(self, key):
        if not key or len(key) > 2048:
            return False
        return bool(key.startswith('v1:terrarium:') or key.startswith('v1:overpass:') or key.startswith('v1:dem:'))

    def do_GET(self):
        if self._blocked(): return self.send_error(404)
        if self.path.split('?', 1)[0] == '/api/live':
            return live_response(self)
        elif self.path.startswith('/cache/'):
            if not self._check_host():
                return self.send_error(403, '{"error":"Host not allowed"}')

            if self.path == '/cache/stats':
                cache_dir = ensure_cache_dir()
                index = load_index(cache_dir)
                total_size = sum(item['size'] for item in index.values())
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({
                    'bytes': total_size,
                    'count': len(index),
                    'cap': get_cache_cap(),
                    'dir': cache_dir
                }).encode('utf-8'))
            elif self.path.startswith('/cache/get?'):
                key = self.path.split('key=')[1].split('&')[0]
                if not self._check_key(key):
                    return self.send_error(400, '{"error":"Invalid key"}')

                cache_dir = ensure_cache_dir()
                index = load_index(cache_dir)
                if key not in index:
                    return self.send_error(404, '{"error":"Not found"}')

                file_hash = sha256_key(key)
                bin_path = os.path.join(cache_dir, f'{file_hash}.bin')
                json_path = os.path.join(cache_dir, f'{file_hash}.json')

                if not os.path.exists(bin_path):
                    return self.send_error(404, '{"error":"Not found"}')

                # Update timestamp if older than 1 hour
                if os.path.exists(json_path):
                    with open(json_path, 'r') as f:
                        meta = json.load(f)
                    if time.time() - meta['t'] > 3600:
                        meta['t'] = time.time()
                        with open(json_path, 'w') as f:
                            json.dump(meta, f)

                with open(bin_path, 'rb') as f:
                    data = f.read()

                self.send_response(200)
                if os.path.exists(json_path):
                    with open(json_path, 'r') as f:
                        meta = json.load(f)
                    self.send_header('Content-Type', meta.get('type', 'application/octet-stream'))
                self.end_headers()
                self.wfile.write(data)
            else:
                return self.send_error(404)
        else:
            return super().do_GET()

    def do_HEAD(self):
        if self._blocked(): return self.send_error(404)
        if self.path.split('?', 1)[0] == '/api/live':
            return live_response(self)
        elif self.path.startswith('/cache/'):
            if not self._check_host():
                return self.send_error(403, '{"error":"Host not allowed"}')

            if self.path == '/cache/stats':
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
            elif self.path.startswith('/cache/get?'):
                key = self.path.split('key=')[1].split('&')[0]
                if not self._check_key(key):
                    return self.send_error(400, '{"error":"Invalid key"}')

                cache_dir = ensure_cache_dir()
                index = load_index(cache_dir)
                if key not in index:
                    return self.send_error(404, '{"error":"Not found"}')

                file_hash = sha256_key(key)
                bin_path = os.path.join(cache_dir, f'{file_hash}.bin')
                if not os.path.exists(bin_path):
                    return self.send_error(404, '{"error":"Not found"}')

                self.send_response(200)
                if os.path.exists(os.path.join(cache_dir, f'{file_hash}.json')):
                    with open(os.path.join(cache_dir, f'{file_hash}.json'), 'r') as f:
                        meta = json.load(f)
                    self.send_header('Content-Type', meta.get('type', 'application/octet-stream'))
                self.end_headers()
            else:
                return self.send_error(404)
        else:
            return super().do_HEAD()

    def do_PUT(self):
        if not self.path.startswith('/cache/put?'):
            return self.send_error(404)

        if not self._check_host():
            return self.send_error(403, '{"error":"Host not allowed"}')

        key = self.path.split('key=')[1].split('&')[0]
        if not self._check_key(key):
            return self.send_error(400, '{"error":"Invalid key"}')

        content_length = int(self.headers.get('Content-Length', 0))
        if content_length > 16 * 1024 * 1024:  # 16 MB max
            return self.send_error(413, '{"error":"Payload too large"}')

        with CACHE_LOCK:
            cache_dir = ensure_cache_dir()
            index = load_index(cache_dir)

            # Read the body
            body = self.rfile.read(content_length)
            file_hash = sha256_key(key)
            bin_path = os.path.join(cache_dir, f'{file_hash}.bin')
            json_path = os.path.join(cache_dir, f'{file_hash}.json')

            # Write atomically
            tmp_bin = bin_path + '.tmp'
            tmp_json = json_path + '.tmp'

            try:
                with open(tmp_bin, 'wb') as f:
                    f.write(body)

                content_type = self.headers.get('Content-Type', 'application/octet-stream')
                meta = {
                    'key': key,
                    't': time.time(),
                    'size': len(body),
                    'type': content_type
                }

                with open(tmp_json, 'w') as f:
                    json.dump(meta, f)

                os.replace(tmp_bin, bin_path)
                os.replace(tmp_json, json_path)

                index[key] = meta
                save_index(cache_dir, index)
                evict_if_needed(cache_dir, index)

                self.send_response(200)
                self.end_headers()
            except Exception as e:
                # Clean up temp files if they exist
                if os.path.exists(tmp_bin):
                    os.remove(tmp_bin)
                if os.path.exists(tmp_json):
                    os.remove(tmp_json)
                self.send_error(500, f'{{"error":"{str(e)}"}}')

    def do_POST(self):
        if self.path == '/cache/clear':
            if not self._check_host():
                return self.send_error(403, '{"error":"Host not allowed"}')

            with CACHE_LOCK:
                cache_dir = ensure_cache_dir()
                index = load_index(cache_dir)

                for key in list(index.keys()):
                    file_hash = sha256_key(key)
                    bin_path = os.path.join(cache_dir, f'{file_hash}.bin')
                    json_path = os.path.join(cache_dir, f'{file_hash}.json')
                    try:
                        if os.path.exists(bin_path):
                            os.remove(bin_path)
                        if os.path.exists(json_path):
                            os.remove(json_path)
                    except:
                        pass

                index.clear()
                save_index(cache_dir, index)

                self.send_response(200)
                self.end_headers()
        else:
            return super().do_POST()

port = int(sys.argv[1]) if len(sys.argv) > 1 else 8790
srv = http.server.ThreadingHTTPServer(("127.0.0.1", port), functools.partial(H, directory=ROOT))
print(f"serving {ROOT} on http://127.0.0.1:{port}/ (localhost only)", flush=True)
try: srv.serve_forever()
except KeyboardInterrupt: pass
