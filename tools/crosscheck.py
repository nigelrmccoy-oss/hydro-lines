"""Cross-check datasets and record conflicts.
Compares generators.json with plants_osm.geojson, substations with lines, and flags missing tags.
Output: data/crosscheck.json
"""
import json
import os
import re
from datetime import datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
R = lambda f: json.load(open(os.path.join(ROOT, "data", f)))
W = lambda f, o: json.dump(o, open(os.path.join(ROOT, "data", f), "w"), separators=(",", ":"))

def norm_name(name):
    """Normalize station name for fuzzy matching."""
    if not name:
        return ""
    s = str(name).lower()
    s = re.sub(r"[^\w\s-]", "", s)  # Remove punctuation
    s = re.sub(r"\s+", " ", s).strip()
    # Remove common suffixes
    for suffix in ["generating station", "gs", "nuclear", "power station", "ps"]:
        s = s.replace(suffix, "").strip()
    return s

def parse_mw(tag):
    """Parse MW value from tag string like '6550 MW'."""
    if not tag:
        return None
    try:
        return float(re.search(r"([\d,]+)", str(tag)).group(1).replace(",", ""))
    except:
        return None

def haversine(a, b):
    """Haversine distance in km between two [lon, lat] points."""
    from math import radians, sin, cos, sqrt, atan2
    lon1, lat1 = radians(a[0]), radians(a[1])
    lon2, lat2 = radians(b[0]), radians(b[1])
    dlon = lon2 - lon1
    dlat = lat2 - lat1
    a_val = sin(dlat/2)**2 + cos(lat1) * cos(lat2) * sin(dlon/2)**2
    c = 2 * atan2(sqrt(a_val), sqrt(1-a_val))
    return 6371 * c

def find_osm_plant(station, plants):
    """Find matching OSM plant by name or nearest point."""
    norm = norm_name(station["name"])
    # Try name match
    for p in plants:
        if norm_name(p["properties"]["name"]) == norm:
            return p, "name"
    # Try nearest point if both have coordinates
    if station.get("geometry") and station["geometry"].get("coordinates"):
        st_lon, st_lat = station["geometry"]["coordinates"]
        best = None
        for p in plants:
            if p.get("geometry") and p["geometry"].get("coordinates"):
                p_lon, p_lat = p["geometry"]["coordinates"]
                d = haversine([st_lon, st_lat], [p_lon, p_lat])
                if d <= 5 and (best is None or d < best[1]):
                    best = (p, d)
        if best:
            return best[0], "near"
    return None, "none"

def check_plants():
    """Cross-check plants vs IESO units."""
    gens = R("generators.json")
    plants = R("plants_osm.geojson")["features"]
    results = []
    for station in gens["stations"]:
        osm_plant, match = find_osm_plant(station, plants)
        ieso_mw = station.get("cap_mw_20261116", 0)
        osm_mw = parse_mw(osm_plant["properties"].get("plant:output:electricity")) if osm_plant else None
        delta = (osm_mw - ieso_mw) if osm_mw is not None else None
        results.append({
            "station": station["name"],
            "ieso_mw": ieso_mw,
            "osm_mw": osm_mw,
            "osm_id": osm_plant["properties"]["osm"] if osm_plant else None,
            "osm_url": osm_plant["properties"]["source_url"] if osm_plant else None,
            "delta_mw": delta,
            "match": match,
        })
    return results

def check_substations():
    """Check substation voltages vs connected lines."""
    subs = R("substations.geojson")["features"]
    lines = R("lines.geojson")["features"]
    results = []
    for sub in subs:
        sub_kvs = sub["properties"].get("kvs", [])
        if not sub_kvs:
            continue
        sub_lon, sub_lat = sub["geometry"]["coordinates"]
        line_kvs = set()
        for line in lines:
            coords = line["geometry"]["coordinates"]
            # Check if any endpoint is within 300 m
            for pt in [coords[0], coords[-1]]:
                if haversine([sub_lon, sub_lat], pt) <= 0.3:
                    line_kvs.update(line["properties"].get("kvs", []))
        if line_kvs and set(sub_kvs) != line_kvs:
            results.append({
                "name": sub["properties"].get("name"),
                "osm_url": sub["properties"].get("source_url"),
                "sub_kvs": sorted(sub_kvs),
                "line_kvs": sorted(line_kvs),
            })
    return results

def check_missing_tags():
    """Count lines missing key tags."""
    lines = R("lines.geojson")["features"]
    missing = {"name": [], "ref": [], "operator": [], "circuits": []}
    for line in lines:
        props = line["properties"]
        if not props.get("name"):
            missing["name"].append(props.get("source_url"))
        if not props.get("ref"):
            missing["ref"].append(props.get("source_url"))
        if not props.get("operator"):
            missing["operator"].append(props.get("source_url"))
        if not props.get("circuits"):
            missing["circuits"].append(props.get("source_url"))
    # Limit to 50 per field
    for k in missing:
        missing[k] = missing[k][:50]
    return missing

def main():
    """Run cross-checks and write output."""
    from tools.sources import S
    plants = check_plants()
    subs = check_substations()
    missing = check_missing_tags()
    summary = {
        "plants_checked": len(plants),
        "plants_matched": sum(1 for p in plants if p["match"] != "none"),
        "plants_by_match": {m: sum(1 for p in plants if p["match"] == m) for m in ["name", "near", "none"]},
        "substations_checked": len(subs),
        "substations_with_mismatch": len(subs),
        "lines_missing_name": len(missing["name"]),
        "lines_missing_ref": len(missing["ref"]),
        "lines_missing_operator": len(missing["operator"]),
        "lines_missing_circuits": len(missing["circuits"]),
    }
    output = {
        "generated": datetime.utcnow().isoformat() + "Z",
        "sources": [S["osm"], S["ieso_gen"]],
        "plants": plants,
        "substations": subs,
        "missing": missing,
        "summary": summary,
    }
    W("crosscheck.json", output)
    # Print summary
    print("Cross-check summary:")
    print(f"  Plants checked: {summary['plants_checked']}")
    print(f"  Plants matched by name: {summary['plants_by_match']['name']}")
    print(f"  Plants matched by proximity: {summary['plants_by_match']['near']}")
    print(f"  Plants unmatched: {summary['plants_by_match']['none']}")
    print(f"  Substations with voltage mismatch: {summary['substations_with_mismatch']}")
    print(f"  Lines missing name: {summary['lines_missing_name']}")
    print(f"  Lines missing ref: {summary['lines_missing_ref']}")
    print(f"  Lines missing operator: {summary['lines_missing_operator']}")
    print(f"  Lines missing circuits: {summary['lines_missing_circuits']}")
    print(f"  Output: data/crosscheck.json")

if __name__ == "__main__":
    main()
