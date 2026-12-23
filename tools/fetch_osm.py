"""Fetch raw OSM extracts (Overpass API) for Ontario and neighbouring regions -> data/raw/*.json. © OpenStreetMap contributors (ODbL).
Endpoint order: self-hosted Overpass at http://127.0.0.1:12346/api/interpreter first (localhost, no rate limit),
then the public mirrors (IPv4 forced; polite: one query at a time, pauses between queries).
The local server holds an Ontario-only extract; neighbour queries (US/Michigan, US/New York, Canada/Quebec)
go straight to the public mirrors unless --local-only is passed.
Usage: python3 tools/fetch_osm.py [--local-only|--public-only] [lines cables substations plants generators_big neighbours neighbour_subs line_nodes_kwgta circuit_rels_kwgta]"""
import json, os, sys, time, socket, urllib.request, urllib.parse
LOCAL = os.environ.get("OVERPASS_LOCAL", "http://127.0.0.1:12346/api/interpreter")
_gai = socket.getaddrinfo
socket.getaddrinfo = lambda h, p, f=0, *a, **k: _gai(h, p, socket.AF_INET, *a, **k)  # IPv4 only: the IPv6 route to the public Overpass mirrors hangs on this host
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BBOX = (41.9, -83.5, 46.6, -74.3)   # S,W,N,E  (expanded to cover Lennox, Kingston, Ottawa, Cornwall/St. Lawrence, Hanmer/Sudbury, North Bay)
EPS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter"]
B = "%s,%s,%s,%s" % BBOX
ONB = '41.6,-95.2,56.9,-74.3'  # Ontario bounding box (includes some US/QC; filtered by name/IESO match later)
MI_B = '41.7,-84.6,43.6,-82.3'  # Michigan (Detroit, Monroe, Belle River, St. Clair, Ludington excluded)
NY_B = '42.5,-79.3,45.1,-73.6'  # New York (Niagara/Packard, Rochester, Oswego, Massena/Moses-Saunders, Marcy)
QC_B = '44.9,-76.5,46.2,-73.3'  # Quebec (Beauharnois, Outaouais, Les Cèdres)
Q = {
  "lines": f'[out:json][timeout:300];way["power"="line"]["voltage"~"(^|;)(500000|345000|230000|115000)(;|$)"]({B});out tags geom;',
  "cables": f'[out:json][timeout:300];way["power"="cable"]["voltage"~"(500000|345000|230000|115000)"]({B});out tags geom;',
  "substations": f'[out:json][timeout:240];(nwr["power"="substation"]["voltage"~"(500000|345000|230000|115000)"]({B}););out tags center;',
  "plants": f'[out:json][timeout:300];nwr["power"="plant"]({ONB});out tags center;',
  "generators_big": f'[out:json][timeout:300];nwr["power"="generator"]["generator:output:electricity"~"^[0-9.]+ ?MW"]({ONB});out tags center;',
  "neighbours": f'[out:json][timeout:300];(way["power"="line"]["voltage"~"(500000|345000|765000|230000)"]({MI_B});(way["power"="line"]["voltage"~"(500000|345000|765000|230000)"]({NY_B});(way["power"="line"]["voltage"~"(500000|345000|765000|230000)"]({QC_B}););out tags geom;',
  # HL 26: node-level line extract for circuit endpoints/taps (KW + GTA)
  "line_nodes_kwgta": '[out:json][timeout:300];(way[power=line][voltage~"(115000|230000|500000)"](43.33,-80.65,43.55,-80.25);way[power=line][voltage~"(115000|230000|500000)"](43.55,-79.75,43.90,-79.10););out body geom;node(w)[line_management];out tags;(nwr[power=substation](43.33,-80.65,43.55,-80.25);nwr[power=substation](43.55,-79.75,43.90,-79.10););out tags center;',
  "circuit_rels_kwgta": '[out:json][timeout:300];(relation[route=power](43.33,-80.65,43.55,-80.25);relation[power=circuit](43.33,-80.65,43.55,-80.25);relation[route=power](43.55,-79.75,43.90,-79.10);relation[power=circuit](43.55,-79.75,43.90,-79.10););out body;',
  "neighbour_subs": f'[out:json][timeout:300];(nwr["power"="substation"]["voltage"~"(500000|345000|230000)"]({MI_B});(nwr["power"="substation"]["voltage"~"(500000|345000|230000)"]({NY_B});(nwr["power"="substation"]["voltage"~"(500000|345000|230000)"]({QC_B}););(nwr["power"="plant"]["voltage"~"(500000|345000|230000)"]({MI_B});(nwr["power"="plant"]["voltage"~"(500000|345000|230000)"]({NY_B});(nwr["power"="plant"]["voltage"~"(500000|345000|230000)"]({QC_B}););out tags center;',
}
US_OPS = ("ITC", "DTE", "National Grid", "NYSEG", "Penelec", "Pennsylvania", "Niagara Mohawk", "New York Power", "Consumers")
NEED_SUBS = ("Saint Clair Power Plant Substation", "Robert Moses Substation")  # MI / NY intertie buses used by tools/build_model.py
def covered(k, d):
    """Coverage check for a local (Ontario-only) result: the slice must include the US side of the interties."""
    els = d.get("elements", [])
    if not els: return False, "empty result"
    if k == "substations":
        names = {e.get("tags", {}).get("name") for e in els}; miss = [n for n in NEED_SUBS if n not in names]
        return (not miss), ("missing " + ", ".join(miss) if miss else "")
    if k in ("lines", "cables", "plants", "generators_big"):
        us = sum(1 for e in els if any(o in (e.get("tags", {}).get("operator") or "") for o in US_OPS))
        need = {"lines": 100, "cables": 1}.get(k, 20)  # full public data for this slice has ~500 US-operator line ways; an Ontario-only extract has ~10 border stubs
        return us >= need, (f"only {us} US-side elements (< {need}; Ontario-only extract?)" if us < need else "")
    return True, ""
def post(ep, q, timeout):
    req = urllib.request.Request(ep, data=urllib.parse.urlencode({"data": q}).encode(), headers={"User-Agent": "hydro-lines/0.1 (personal, unofficial)"})
    with urllib.request.urlopen(req, timeout=timeout) as r: return json.load(r)
def run(k, q, mode):
    # Skip local Overpass for neighbour queries (it only has Ontario data)
    if k in ("neighbours", "neighbour_subs") and mode != "local":
        for ep in EPS:
            for t in range(2):
                try: return post(ep, q, 300), ep
                except Exception as e: print("  ", ep, "fail", e, file=sys.stderr); time.sleep(10)
        raise SystemExit("all Overpass endpoints failed")
    if mode != "public":
        try:
            d = post(LOCAL, q, 600); ok, why = covered(k, d)
            if ok or mode == "local": return d, LOCAL
            print(f"   {k}: local Overpass result rejected ({why}); falling back to public mirrors", file=sys.stderr)
        except Exception as e:
            if mode == "local": raise SystemExit(f"local Overpass failed: {e}")
            print("  ", LOCAL, "fail", e, file=sys.stderr)
    for ep in EPS:
        for t in range(2):
            try: return post(ep, q, 300), ep
            except Exception as e: print("  ", ep, "fail", e, file=sys.stderr); time.sleep(10)
    raise SystemExit("all Overpass endpoints failed")

KWGTA = ("line_nodes_kwgta", "circuit_rels_kwgta")
def run_kwgta(q):
    """HL 26: local Overpass first (skipped when it errors or returns nothing, e.g. an Ontario-only or damaged extract), then public mirrors."""
    if mode != "public":
        try:
            d = post(LOCAL, q, 600)
            if d.get("elements") and "remark" not in d: return d, LOCAL
            print("   kwgta: local Overpass result empty or with remark; falling back to public mirrors", file=sys.stderr)
        except Exception as e:
            if mode == "local": raise SystemExit(f"local Overpass failed: {e}")
            print("  ", LOCAL, "fail", e, file=sys.stderr)
    if mode == "local": raise SystemExit("local Overpass returned no kwgta data")
    for ep in EPS:
        for t in range(2):
            try:
                d = post(ep, q, 300)
                if d.get("elements") and "remark" not in d: return d, ep
            except Exception as e: print("  ", ep, "fail", e, file=sys.stderr)
            time.sleep(10)
    raise SystemExit("all Overpass endpoints failed")
args = sys.argv[1:]; mode = "local" if "--local-only" in args else "public" if "--public-only" in args else "auto"
only = [a for a in args if not a.startswith("--")]
for k, q in Q.items():
    if only and k not in only: continue
    d, ep = run_kwgta(q) if k in KWGTA else run(k, q, mode); d["_query"] = q; d["_endpoint"] = ep; d["_fetched"] = time.strftime("%Y-%m-%dT%H:%M:%S%z")
    json.dump(d, open(os.path.join(ROOT, "data/raw", f"osm_{k}.json"), "w"))
    print(k, len(d.get("elements", [])), ep); time.sleep(0 if ep == LOCAL else 5)
