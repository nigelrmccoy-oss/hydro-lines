"""HL 32: fetch the OpenStreetMap high-voltage grid of Ontario's neighbours (MI, OH, PA, NY, QC, MB/MN).
© OpenStreetMap contributors (ODbL). Public Overpass only, no keys.

  python3 tools/fetch_neighbours.py [REGION ...]        download -> data/raw/osm_neighbours_<REGION>.json
  python3 tools/fetch_neighbours.py --build [--raw-dir DIR] [--out-dir DIR]
                                                       -> <out-dir>/neighbours_lines.geojson + neighbours_subs.geojson (default data/)

Endpoint order follows tools/fetch_osm.py: local Overpass (127.0.0.1:12346) first, then public mirrors; IPv4 forced.
The local server is Ontario-only, so a region with fewer than 20 ways is re-fetched from the public mirrors.
One request at a time, 10 s between requests to public servers."""
import json, os, socket, sys, time, urllib.parse, urllib.request

_gai = socket.getaddrinfo
socket.getaddrinfo = lambda h, p, f=0, *a, **k: _gai(h, p, socket.AF_INET, *a, **k)  # IPv4 only, like fetch_osm.py
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOCAL = os.environ.get("OVERPASS_LOCAL", "http://127.0.0.1:12346/api/interpreter")
EPS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter"]
UA = "hydro-lines/0.1 (personal, unofficial)"
ATTRIBUTION = "© OpenStreetMap contributors (ODbL)"
KEEP = ("voltage", "name", "ref", "operator", "circuits", "cables")
MIN_WAYS = 20
# region -> (S, W, N, E), minimum kV kept
REGIONS = {
    "MI": ((41.6, -90.5, 47.5, -82.1), 230),
    "OH": ((38.4, -84.9, 42.0, -80.5), 345),
    "PA": ((39.7, -80.6, 42.3, -77.0), 345),
    "NY": ((40.5, -79.8, 45.1, -71.8), 230),
    "QC": ((45.0, -79.6, 49.0, -71.0), 315),
    "MBMN": ((46.5, -97.5, 50.5, -89.0), 230),
}

def query(region):
    b = "%s,%s,%s,%s" % REGIONS[region][0]
    return ('[out:json][timeout:300];(way["power"="line"]["voltage"](%s);node["power"="substation"]["voltage"](%s);'
            'way["power"="substation"]["voltage"](%s););out tags geom center;') % (b, b, b)

def max_kv(tags):
    vals = []
    for v in str((tags or {}).get("voltage", "")).split(";"):
        try: vals.append(float(v.strip()))
        except ValueError: pass
    return max(vals) / 1000 if vals else None

def post(ep, q, timeout=300):
    req = urllib.request.Request(ep, data=urllib.parse.urlencode({"data": q}).encode(), headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=timeout) as r: return json.load(r)

def n_ways(d): return sum(1 for e in d.get("elements", []) if e.get("type") == "way" and e.get("tags", {}).get("power") == "line")

def fetch(region):
    q = query(region)
    try:
        d = post(LOCAL, q, 600)
        if "remark" not in d and n_ways(d) >= MIN_WAYS: return d, LOCAL
        print("  %s: local Overpass gave %d ways; using public mirrors" % (region, n_ways(d)), file=sys.stderr)
    except Exception as e:
        print("  ", LOCAL, "fail", e, file=sys.stderr)
    for ep in EPS:
        for _ in range(2):
            time.sleep(10)
            try:
                d = post(ep, q)
                if "remark" not in d and d.get("elements"): return d, ep
            except Exception as e: print("  ", ep, "fail", e, file=sys.stderr)
    raise RuntimeError("all Overpass endpoints failed for " + region)

def slim(e):
    o = {k: e[k] for k in ("type", "id", "lat", "lon", "center", "geometry") if k in e}
    o["tags"] = {k: v for k, v in (e.get("tags") or {}).items() if k in KEEP + ("power",)}
    return o

def build(raw_dir, out_dir):
    lines, subs, used = [], [], []
    for region, (_, min_kv) in REGIONS.items():
        p = os.path.join(raw_dir, "osm_neighbours_%s.json" % region)
        if not os.path.exists(p): continue
        used.append(region)
        for e in json.load(open(p)).get("elements", []):
            tags = e.get("tags") or {}
            kv = max_kv(tags)
            if kv is None or kv < min_kv: continue
            props = {k: tags[k] for k in KEEP if k in tags}
            props.update({"region": region, "kv": kv, "src": "osm", "osm": "%s/%s" % (e.get("type"), e.get("id"))})
            if tags.get("power") == "line" and e.get("type") == "way" and e.get("geometry"):
                lines.append({"type": "Feature", "properties": props, "geometry": {"type": "LineString", "coordinates": [[round(g["lon"], 5), round(g["lat"], 5)] for g in e["geometry"] if g]}})
            elif tags.get("power") == "substation":
                c = e.get("center") or e
                if c.get("lat") is None: continue
                subs.append({"type": "Feature", "properties": props, "geometry": {"type": "Point", "coordinates": [round(c["lon"], 5), round(c["lat"], 5)]}})
    os.makedirs(out_dir, exist_ok=True)
    for name, feats in (("neighbours_lines.geojson", lines), ("neighbours_subs.geojson", subs)):
        with open(os.path.join(out_dir, name), "w") as f:
            json.dump({"type": "FeatureCollection", "attribution": ATTRIBUTION, "regions": used, "features": feats}, f)
    print("build: regions %s, lines %d, substations %d" % (",".join(used) or "none", len(lines), len(subs)))
    return lines, subs

def main(argv):
    def opt(name, default):
        return argv[argv.index(name) + 1] if name in argv and argv.index(name) + 1 < len(argv) else default
    if "--build" in argv:
        build(opt("--raw-dir", os.path.join(ROOT, "data", "raw")), opt("--out-dir", os.path.join(ROOT, "data")))
        return 0
    regions = [a for a in argv if not a.startswith("--")] or list(REGIONS)
    raw = os.path.join(ROOT, "data", "raw"); rc = 0
    for i, region in enumerate(regions):
        if region not in REGIONS: print("unknown region", region, file=sys.stderr); rc = 2; continue
        try:
            d, ep = fetch(region)
        except Exception as e:
            print("fetch_neighbours: %s: %s" % (region, e), file=sys.stderr); rc = 2; continue
        d["elements"] = [slim(e) for e in d.get("elements", [])]
        d["_endpoint"] = ep; d["_fetched"] = time.strftime("%Y-%m-%dT%H:%M:%S%z"); d["_region"] = region; d["attribution"] = ATTRIBUTION
        with open(os.path.join(raw, "osm_neighbours_%s.json" % region), "w") as f: json.dump(d, f)
        print(region, n_ways(d), "ways", ep)
    return rc

if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
