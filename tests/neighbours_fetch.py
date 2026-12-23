"""HL 32: offline test of tools/fetch_neighbours.py --build on a tiny fixture. No network."""
import json, os, subprocess, sys, tempfile
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
fails = []
def ok(c, m):
    print(("ok " if c else "FAIL ") + m)
    if not c: fails.append(m)
tmp = tempfile.mkdtemp(); raw = os.path.join(tmp, "raw"); os.makedirs(raw)
fx = {"elements": [
    {"type": "way", "id": 1, "tags": {"power": "line", "voltage": "345000", "operator": "Test", "name": "A"}, "geometry": [{"lon": -83.0, "lat": 42.3}, {"lon": -83.1, "lat": 42.4}]},
    {"type": "way", "id": 2, "tags": {"power": "line", "voltage": "115000;230000"}, "geometry": [{"lon": -83.2, "lat": 42.3}, {"lon": -83.3, "lat": 42.4}]},
    {"type": "way", "id": 3, "tags": {"power": "line", "voltage": "120000"}, "geometry": [{"lon": -83.2, "lat": 42.3}, {"lon": -83.3, "lat": 42.4}]},
    {"type": "node", "id": 4, "lat": 42.33, "lon": -83.05, "tags": {"power": "substation", "voltage": "230000;115000", "name": "Sub"}},
    {"type": "node", "id": 5, "lat": 42.34, "lon": -83.06, "tags": {"power": "substation", "voltage": "13800"}},
]}
json.dump(fx, open(os.path.join(raw, "osm_neighbours_MI.json"), "w"))
oh = {"elements": [{"type": "way", "id": 6, "tags": {"power": "line", "voltage": "230000"}, "geometry": [{"lon": -82.0, "lat": 40.0}, {"lon": -82.1, "lat": 40.1}]}]}
json.dump(oh, open(os.path.join(raw, "osm_neighbours_OH.json"), "w"))
r = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "fetch_neighbours.py"), "--build", "--raw-dir", raw, "--out-dir", tmp], capture_output=True, text=True)
ok(r.returncode == 0, "build exit 0 " + r.stderr.strip())
L = json.load(open(os.path.join(tmp, "neighbours_lines.geojson"))); S = json.load(open(os.path.join(tmp, "neighbours_subs.geojson")))
ids = sorted(f["properties"]["osm"] for f in L["features"])
ok(ids == ["way/1", "way/2"], "MI kV filter keeps >=230 kV lines, drops 120 kV and OH 230 kV (<345): %s" % ids)
ok(all(f["properties"]["region"] == "MI" and f["properties"]["src"] == "osm" for f in L["features"]), "region MI and src osm tagged")
ok(sorted(f["properties"]["kv"] for f in L["features"]) == [230.0, 345.0], "kv is max of ;-separated voltages, in kV")
ok([f["properties"]["osm"] for f in S["features"]] == ["node/4"] and S["features"][0]["properties"]["region"] == "MI", "substation kV filter + region")
ok("OpenStreetMap" in L.get("attribution", "") and "OpenStreetMap" in S.get("attribution", ""), "ODbL attribution present")
ok(set(L["features"][0]["properties"]) <= {"voltage", "name", "ref", "operator", "circuits", "cables", "region", "kv", "src", "osm"}, "only allowed tags kept")
print("NEIGHBOURS FETCH FAIL " + "; ".join(fails) if fails else "NEIGHBOURS FETCH PASS")
sys.exit(1 if fails else 0)
