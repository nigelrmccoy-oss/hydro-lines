"""Offline test for tools/fetch_live.py (HL 29). No network. Usage: python3 tests/live_parse.py"""
import json, os, shutil, subprocess, sys, tempfile
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "data", "raw")
DAY = "2026-11-16"
if not os.path.exists(os.path.join(RAW, "ieso_PUB_GenOutputCapability_20261116.xml")):
    print("SKIP: no raw files"); sys.exit(0)
live = os.path.join(ROOT, "data", "live"); now = os.path.join(live, "now.json")
bak = tempfile.mkdtemp(); had_live = os.path.exists(live)
if had_live: shutil.copytree(live, os.path.join(bak, "live"))
fails = []
def ok(c, m):
    print(("ok " if c else "FAIL ") + m)
    if not c: fails.append(m)
try:
    r = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "fetch_live.py"), "--from-dir", RAW, "--date", DAY, "--quiet"], cwd=ROOT, capture_output=True, text=True, timeout=120)
    ok(r.returncode == 0, "fetch_live --from-dir exit 0 " + r.stderr.strip())
    o = json.load(open(now))
    ok(o["id"] == "live" and o["date"] == DAY, "id live, date " + DAY)
    ok(o["latest_hour"] == 24, "latest_hour == 24 (got %s)" % o["latest_hour"])
    lists = [o["ontario_demand_h"]] + list(o["zonal_h"].values()) + [v for z in o["intertie_h"].values() for v in z.values()]
    ok(all(len(x) == 24 for x in lists), "all hourly lists length 24")
    ok("BRUCEA-G1" in o["units_h"] and len(o["units_h"]["BRUCEA-G1"]["out_h"]) == 24, "BRUCEA-G1 in units_h with 24 hours")
    prof = json.load(open(os.path.join(ROOT, "data", "day_profiles.json")))
    d = next(x for x in prof["days"] if x["id"] == DAY)
    ok(o["ontario_demand_h"][18] == d["ontario_demand_h"][18], "Ontario demand h19 %s matches day_profiles %s" % (o["ontario_demand_h"][18], d["ontario_demand_h"][18]))
    ok(set(o["intertie_h"]) == {"MICHIGAN", "NEW-YORK"}, "intertie_h has MICHIGAN and NEW-YORK")
    # missing files -> exit 2
    empty = tempfile.mkdtemp()
    r2 = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "fetch_live.py"), "--from-dir", empty, "--date", DAY, "--quiet"], cwd=ROOT, capture_output=True, text=True)
    ok(r2.returncode == 2 and len(r2.stderr.strip().splitlines()) == 1, "missing raw files exit 2 with one stderr line")
    shutil.rmtree(empty)
finally:
    shutil.rmtree(live, ignore_errors=True)
    if had_live: shutil.copytree(os.path.join(bak, "live"), live)
    shutil.rmtree(bak, ignore_errors=True)
print("LIVE PARSE FAIL " + "; ".join(fails) if fails else "LIVE PARSE PASS")
sys.exit(1 if fails else 0)
