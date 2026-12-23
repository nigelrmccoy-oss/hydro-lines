"""Fetch today's IESO public reports and write data/live/now.json (one "day" shaped like data/day_profiles.json days[]).
Python standard library only; public IESO reports, no keys.
Usage: python3 tools/fetch_live.py [--quiet] [--from-dir DIR --date YYYY-MM-DD]
  --from-dir parses files already on disk (undated PUB_* names or dated ieso_PUB_*_YYYYMMDD names) instead of downloading.
Exit 0 on success; on any download/parse error prints one line to stderr, leaves the old now.json untouched, and exits 2."""
import argparse, collections, csv, datetime as dt, json, os, sys, urllib.request, xml.etree.ElementTree as ET
from zoneinfo import ZoneInfo

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LIVE = os.path.join(ROOT, "data", "live")
BASE = "https://reports-public.ieso.ca/public/"
UA = "hydro-lines/0.1 (unofficial)"
ZONES = ["Ontario Demand", "Northwest", "Northeast", "Ottawa", "East", "Toronto", "Essa", "Bruce", "Southwest", "Niagara", "West"]

# ---- parsers copied from tools/build_model.py (not imported: that module runs the whole build at import time) ----
def ieso_units(path):
    t = ET.parse(path).getroot()
    for x in t.iter(): x.tag = x.tag.split("}")[1]
    out = {}
    for g in t.iter("Generator"):
        n = g.findtext("GeneratorName"); f = g.findtext("FuelType")
        def series(tag):
            s = [None] * 24
            for c in g.iter(tag):
                h = int(c.findtext("Hour")); v = c.findtext("EnergyMW"); s[h-1] = float(v) if v not in (None, "") else None
            return s
        out[n] = {"fuel": f, "out": series("Output"), "cap": series("Capability"), "avail": series("AvailCapacity")}
    return out

def demand(path, day):
    rows = [r for r in csv.reader(open(path)) if r and r[0] == day]; return [float(r[3]) for r in sorted(rows, key=lambda r: int(r[1]))]

def zonal(path, day):
    rd = [r for r in csv.reader(open(path)) if r and not r[0].startswith("\\")]; hdr = rd[0]
    rows = [dict(zip(hdr, r)) for r in rd[1:] if r[0] == day]; rows.sort(key=lambda r: int(r["Hour"]))
    return {z: [float(r[z]) for r in rows] for z in ZONES if z in hdr}

def intertie(path):
    t = ET.parse(path).getroot()
    for x in t.iter(): x.tag = x.tag.split("}")[1]
    out = {}
    for z in t.iter("IntertieZone"):
        n = z.findtext("IntertieZoneName"); h = collections.defaultdict(list)
        for a in z.iter("Actual"): h[int(a.findtext("Hour"))].append(float(a.findtext("Flow") or 0))
        sch = {int(s.findtext("Hour")): float(s.findtext("Export") or 0) - float(s.findtext("Import") or 0) for s in z.iter("Schedule")}
        out[n] = {"actual_flow_h": [round(sum(h[i]) / len(h[i]), 1) if h[i] else None for i in range(1, 25)], "sched_net_export_h": [sch.get(i) for i in range(1, 25)]}
    return out

def xml_date(path):
    t = ET.parse(path).getroot()
    for x in t.iter():
        if x.tag.split("}")[-1] == "Date" and x.text: return x.text.strip()[:10]
    return None
# ---- end copied parsers ----

def pad(lst):
    lst = list(lst or [])[:24]
    return lst + [None] * (24 - len(lst))

def find_file(d, names):
    for n in names:
        p = os.path.join(d, n)
        if os.path.exists(p): return p
    return None

def local_files(d, day):
    ymd = day.replace("-", ""); year = day[:4]
    f = {
        "gen": find_file(d, ["PUB_GenOutputCapability.xml", f"ieso_PUB_GenOutputCapability_{ymd}.xml", f"ieso_PUB_GenOutputCapability_{ymd}_partial.xml"]),
        "intertie": find_file(d, ["PUB_IntertieScheduleFlow.xml", f"ieso_PUB_IntertieScheduleFlow_{ymd}.xml"]),
        "demand": find_file(d, ["PUB_Demand.csv", "ieso_PUB_Demand.csv", f"ieso_PUB_Demand_{year}.csv"]),
        "zonal": find_file(d, [f"PUB_DemandZonal_{year}.csv", f"ieso_PUB_DemandZonal_{year}.csv"]),
    }
    missing = [k for k, v in f.items() if v is None]
    return f, missing

def download(today):
    raw = os.path.join(LIVE, "raw"); os.makedirs(raw, exist_ok=True)
    urls = {
        "gen": "GenOutputCapability/PUB_GenOutputCapability.xml",
        "intertie": "IntertieScheduleFlow/PUB_IntertieScheduleFlow.xml",
        "demand": "Demand/PUB_Demand.csv",
        "zonal": f"DemandZonal/PUB_DemandZonal_{today[:4]}.csv",
    }
    files = {}
    for k, u in urls.items():
        req = urllib.request.Request(BASE + u, headers={"User-Agent": UA})
        with urllib.request.urlopen(req, timeout=60) as r: data = r.read()
        p = os.path.join(raw, os.path.basename(u))
        with open(p + ".tmp", "wb") as fh: fh.write(data)
        os.replace(p + ".tmp", p); files[k] = p
    return files

def build(files, day):
    xd = xml_date(files["gen"]) if files.get("gen") else None
    if xd: day = xd
    dem = pad(demand(files["demand"], day))
    zon = {z: pad(v) for z, v in zonal(files["zonal"], day).items()}
    it = intertie(files["intertie"])
    units = ieso_units(files["gen"])
    latest = max([i + 1 for i, v in enumerate(dem) if v is not None] or [0])
    now = dt.datetime.now(ZoneInfo("America/Toronto"))
    return {
        "id": "live", "label": f"Live: {day} (IESO public reports, updated {now:%H:%M} ET)", "date": day,
        "fetched_utc": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), "latest_hour": latest,
        "ontario_demand_h": dem, "zonal_h": zon,
        "intertie_h": {k: {kk: pad(vv) for kk, vv in it[k].items()} for k in ("MICHIGAN", "NEW-YORK") if k in it},
        "other_net_export_h": pad([round(sum((it[k]["sched_net_export_h"][i] or 0) for k in it if k not in ("MICHIGAN", "NEW-YORK")), 1)
                                   if any(it[k]["sched_net_export_h"][i] is not None for k in it if k not in ("MICHIGAN", "NEW-YORK")) else None for i in range(24)]),
        "units_h": {n: {"out_h": pad(u["out"]), "cap_h": pad(u["cap"])} for n, u in units.items()},
        "dispatch": "ieso_actual", "src": ["ieso_gen", "ieso_intertie", "ieso_demand", "ieso_zonal"],
    }

def write_atomic(obj):
    os.makedirs(LIVE, exist_ok=True)
    tmp = os.path.join(LIVE, "now.json.tmp")
    with open(tmp, "w") as f: json.dump(obj, f, indent=1)
    os.replace(tmp, os.path.join(LIVE, "now.json"))

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--from-dir"); ap.add_argument("--date"); ap.add_argument("--quiet", action="store_true")
    a = ap.parse_args()
    today = a.date or dt.datetime.now(ZoneInfo("America/Toronto")).strftime("%Y-%m-%d")
    try:
        if a.from_dir:
            files, missing = local_files(a.from_dir, today)
            if missing: raise FileNotFoundError("missing raw files in %s: %s" % (a.from_dir, ", ".join(missing)))
        else:
            files = download(today)
        obj = build(files, today)
        write_atomic(obj)
    except Exception as e:
        print(f"fetch_live: {type(e).__name__}: {e}", file=sys.stderr); return 2
    if not a.quiet: print(f"wrote data/live/now.json for {obj['date']} (latest hour {obj['latest_hour']}, {len(obj['units_h'])} units)")
    return 0

if __name__ == "__main__":
    sys.exit(main())
