#!/usr/bin/env python3
"""HL 27: Build data/gen_small.json from OSM power plants/generators + optional IESO ACGL xlsx.
Never emits supplier legal names or addresses. Drops units already in data/generators.json.
"""
import datetime
import difflib
import glob
import json
import math
import os
import re
import xml.etree.ElementTree as ET
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "data", "raw")
OUT = os.path.join(ROOT, "data", "gen_small.json")

KW_BBOX = (43.33, -80.65, 43.55, -80.25)   # s, w, n, e
GTA_BBOX = (43.55, -79.75, 43.90, -79.10)  # s, w, n, e


def in_bbox(lat, lon, bbox):
    s, w, n, e = bbox
    return s <= lat <= n and w <= lon <= e


def region_of(lat, lon):
    if in_bbox(lat, lon, KW_BBOX):
        return "KW"
    if in_bbox(lat, lon, GTA_BBOX):
        return "GTA"
    return None


def haversine_km(lat1, lon1, lat2, lon2):
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(min(1.0, math.sqrt(a)))


def parse_mw(val):
    if val is None:
        return None
    s = str(val).strip()
    if not s or s.lower() in ("yes", "no", "unknown"):
        return None
    m = re.match(r"([0-9]+(?:\.[0-9]+)?)\s*(gw|mw|kw|w)?", s.lower())
    if not m:
        return None
    num = float(m.group(1))
    unit = m.group(2) or "mw"
    if unit == "gw":
        return round(num * 1000.0, 3)
    if unit == "mw":
        return round(num, 3)
    if unit == "kw":
        return round(num / 1000.0, 4)
    if unit == "w":
        return round(num / 1e6, 6)
    return round(num, 3)


def norm_fuel(raw):
    s = (raw or "").strip().lower()
    if not s:
        return "other"
    if "solar" in s or "photovoltaic" in s or s == "pv":
        return "solar"
    if "wind" in s:
        return "wind"
    if "hydro" in s or "water" in s:
        return "hydro"
    if "nuclear" in s:
        return "nuclear"
    if "gas" in s or "natural" in s or "chp" in s or "cogen" in s:
        return "gas"
    if "bio" in s or "landfill" in s or "wood" in s or "waste" in s:
        return "biofuel"
    if "batt" in s or "stor" in s:
        return "storage"
    if "diesel" in s or "oil" in s:
        return "other"
    return "other"


def norm_name(s):
    return re.sub(r"[^a-z0-9]+", " ", (s or "").lower()).strip()


def load_major_names():
    p = os.path.join(ROOT, "data", "generators.json")
    names = set()
    if os.path.exists(p):
        g = json.load(open(p, encoding="utf-8"))
        for st in g.get("stations", []):
            for k in ("name", "osm_name"):
                if st.get(k):
                    names.add(norm_name(st[k]))
        for u in g.get("units", []):
            if u.get("station"):
                names.add(norm_name(u["station"]))
            if u.get("name"):
                names.add(norm_name(u["name"]))
    return {n for n in names if n}


def is_major(name, major_names):
    nn = norm_name(name)
    if not nn:
        return False
    if nn in major_names:
        return True
    for m in major_names:
        if len(m) >= 6 and (m in nn or nn in m):
            return True
    return False


def load_osm_sources():
    kwgta = os.path.join(RAW, "osm_gen_kwgta.json")
    files = [kwgta] if os.path.exists(kwgta) else [
        os.path.join(RAW, "osm_plants.json"),
        os.path.join(RAW, "osm_generators_big.json"),
    ]
    units = []
    towns = {}
    seen_osm = set()
    for path in files:
        if not os.path.exists(path):
            continue
        data = json.load(open(path, encoding="utf-8"))
        for e in data.get("elements", []):
            t = e.get("tags") or {}
            c = e.get("center") or e
            lat, lon = c.get("lat"), c.get("lon")
            if lat is None or lon is None:
                continue
            lat, lon = float(lat), float(lon)
            if t.get("place") in ("city", "town", "village") and t.get("name"):
                if region_of(lat, lon):
                    towns[norm_name(t["name"])] = (lat, lon)
                continue
            if t.get("power") not in ("plant", "generator"):
                continue
            if not region_of(lat, lon):
                continue
            osm_id = f"{e.get('type')}/{e.get('id')}"
            if osm_id in seen_osm:
                continue
            seen_osm.add(osm_id)
            name = t.get("name") or t.get("operator") or f"OSM {t.get('power')} {e.get('id')}"
            fuel = norm_fuel(
                t.get("plant:source") or t.get("generator:source") or t.get("source")
            )
            mw = parse_mw(
                t.get("plant:output:electricity") or t.get("generator:output:electricity")
            )
            units.append({
                "id": f"osm:{osm_id}",
                "name": name,
                "fuel": fuel,
                "mw": mw,
                "mw_est": mw is None,
                "lon": round(lon, 6),
                "lat": round(lat, 6),
                "pos_est": False,
                "src": ["osm"],
                "contract": None,
                "conn": None,
                "osm": f"https://www.openstreetmap.org/{osm_id}",
            })
    return units, towns


def parse_ieso_xlsx(path):
    ns = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
    rows = []
    with zipfile.ZipFile(path, "r") as z:
        shared = []
        if "xl/sharedStrings.xml" in z.namelist():
            root = ET.fromstring(z.read("xl/sharedStrings.xml"))
            for si in root.findall("m:si", ns):
                shared.append("".join(t.text or "" for t in si.findall(".//m:t", ns)))
        wb = ET.fromstring(z.read("xl/workbook.xml"))
        rels = ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))
        rel_map = {r.attrib["Id"]: r.attrib["Target"] for r in rels}
        target = None
        for sh in wb.findall(".//m:sheet", ns):
            if sh.attrib.get("name", "").strip().lower() == "contract data":
                rid = sh.attrib.get("{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id")
                target = "xl/" + rel_map[rid].lstrip("/")
                break
        if not target or target not in z.namelist():
            return rows
        sheet = ET.fromstring(z.read(target))
        for row in sheet.findall(".//m:sheetData/m:row", ns):
            vals = {}
            for cell in row.findall("m:c", ns):
                ref = cell.attrib.get("r", "")
                col = re.sub(r"[0-9]+", "", ref)
                t = cell.attrib.get("t")
                v = cell.find("m:v", ns)
                txt = v.text if v is not None else ""
                if t == "s" and txt.isdigit():
                    txt = shared[int(txt)]
                vals[col] = txt
            if vals:
                rows.append(vals)
    return rows


def load_ieso_units(towns):
    candidates = sorted(glob.glob(os.path.join(RAW, "ieso_ActiveContractedGenerationList*.xlsx")))
    if not candidates:
        return []
    raw_rows = parse_ieso_xlsx(candidates[-1])
    header_idx = None
    col_map = {}
    for idx, r in enumerate(raw_rows[:25]):
        normed = {k: (v or "").strip() for k, v in r.items()}
        vals_lower = {v.lower(): k for k, v in normed.items() if v}
        if "facility name" in vals_lower and "fuel type" in vals_lower:
            header_idx = idx
            col_map = {
                "contract": vals_lower.get("contract type"),
                "mw": vals_lower.get("contract capacity (mw)"),
                "name": vals_lower.get("facility name"),
                "fuel": vals_lower.get("fuel type"),
                "conn": vals_lower.get("connection type"),
                "city": vals_lower.get("closest city/town"),
            }
            break
    if header_idx is None:
        return []
    out = []
    for idx, r in enumerate(raw_rows[header_idx + 1 :], start=1):
        name = (r.get(col_map.get("name", ""), "") or "").strip()
        city = norm_name(r.get(col_map.get("city", ""), ""))
        if not name or city not in towns:
            continue
        lat, lon = towns[city]
        if not region_of(lat, lon):
            continue
        mw = parse_mw(r.get(col_map.get("mw", ""), ""))
        conn_raw = (r.get(col_map.get("conn", ""), "") or "").strip().lower()
        conn = "Tx" if "tx" in conn_raw or "trans" in conn_raw else ("Dx" if "dx" in conn_raw or "dist" in conn_raw else None)
        out.append({
            "id": f"ieso:acgl:{idx}",
            "name": name,
            "fuel": norm_fuel(r.get(col_map.get("fuel", ""), "")),
            "mw": mw,
            "mw_est": mw is None,
            "lon": round(lon, 6),
            "lat": round(lat, 6),
            "pos_est": True,
            "src": ["ieso_acgl"],
            "contract": (r.get(col_map.get("contract", ""), "") or "").strip() or None,
            "conn": conn,
            "osm": None,
        })
    return out


def main():
    major = load_major_names()
    osm_units, towns = load_osm_sources()
    ieso_units = load_ieso_units(towns)

    units = [u for u in osm_units if not is_major(u["name"], major)]
    for iu in ieso_units:
        if is_major(iu["name"], major):
            continue
        matched = None
        for ou in units:
            if ou["fuel"] != iu["fuel"]:
                continue
            if haversine_km(ou["lat"], ou["lon"], iu["lat"], iu["lon"]) > 2.0:
                continue
            sim = difflib.SequenceMatcher(None, norm_name(ou["name"]), norm_name(iu["name"])).ratio()
            cap_ok = (
                ou["mw"] is not None
                and iu["mw"] is not None
                and ou["mw"] > 0
                and abs(ou["mw"] - iu["mw"]) / max(ou["mw"], iu["mw"]) <= 0.10
            )
            if sim >= 0.6 or cap_ok:
                matched = ou
                break
        if matched is not None:
            if iu["mw"] is not None:
                matched["mw"] = iu["mw"]
                matched["mw_est"] = False
            if "ieso_acgl" not in matched["src"]:
                matched["src"].append("ieso_acgl")
            if iu["contract"] and not matched["contract"]:
                matched["contract"] = iu["contract"]
            if iu["conn"] and not matched["conn"]:
                matched["conn"] = iu["conn"]
        else:
            units.append(iu)

    for u in units:
        u.pop("supplier", None)

    doc = {
        "note": "Small/embedded generators in KW and GTA bboxes from public OSM (and IESO Active Contracted Generation List when present); not dispatched. EST flags denote estimated capacity or town-centroid position.",
        "accessed": datetime.date.today().isoformat(),
        "units": units,
    }
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(doc, f, indent=2)
        f.write("\n")

    kw = sum(1 for u in units if region_of(u["lat"], u["lon"]) == "KW")
    gta = sum(1 for u in units if region_of(u["lat"], u["lon"]) == "GTA")
    print(f"gen_small: KW={kw} GTA={gta} total={len(units)} -> {OUT}")


if __name__ == "__main__":
    main()
