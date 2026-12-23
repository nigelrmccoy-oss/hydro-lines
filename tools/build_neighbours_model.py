"""Build data/neighbours_model.json: an Eastern Interconnection equivalent around Ontario (the Lake Erie loop:
Ontario -> Michigan -> Ohio -> Pennsylvania -> New York -> Ontario). All values are ESTIMATE (est: true).
Real hourly data later: EIA-930 hourly demand/generation by balancing authority, plus MISO, PJM and NYISO public data.
Intertie branch ids are read from data/grid_model.json, not guessed. Usage: python3 tools/build_neighbours_model.py [--check]
--check rebuilds in memory and exits 1 if the committed file differs."""
import json, os, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
D = lambda *p: os.path.join(ROOT, "data", *p)

# (id, label, load_mw, gen_mw) typical summer afternoon, ESTIMATE; net injection kept small so the region roughly balances
BUSES = [
    ("MI-SE", "DTE, Detroit", 8000, 7500),
    ("MI-W", "Consumers, west Michigan", 6000, 5500),
    ("OH-N", "FirstEnergy, Cleveland-Akron", 7000, 6500),
    ("OH-S", "AEP and Dayton", 9000, 8500),
    ("PA-W", "PJM west, plus Erie", 10000, 9500),
    ("NY-W", "NYISO zones A-B, Niagara and Buffalo", 8500, 8000),
    ("NY-C", "NYISO zones C-F, central and Albany", 12000, 11500),
    ("NY-SE", "NYISO zones G-K, NYC and Long Island", 15000, 14500),
    ("QC", "Hydro-Quebec, DC and radial ties", 5000, 6000),
    ("MB-MN", "Manitoba and Minnesota via Northwest Ontario", 3000, 3500),
    ("EI", "Rest of the Eastern Interconnection (slack)", 0, 0),
]
# (a, b, x_pu on 100 MVA, limit_mw) generic equivalents, ESTIMATE
BRANCHES = [
    ("MI-W", "MI-SE", 0.005, 4000), ("MI-SE", "OH-N", 0.008, 3000), ("MI-W", "OH-S", 0.006, 3500),
    ("OH-N", "OH-S", 0.006, 3500), ("OH-N", "PA-W", 0.007, 3000), ("OH-S", "PA-W", 0.006, 3500),
    ("PA-W", "NY-W", 0.008, 3000), ("PA-W", "NY-C", 0.007, 3500), ("NY-W", "NY-C", 0.004, 5000),
    ("NY-C", "NY-SE", 0.005, 4000), ("EI", "OH-S", 0.003, 6000), ("EI", "PA-W", 0.003, 6000),
    ("EI", "MI-W", 0.003, 6000), ("EI", "NY-SE", 0.003, 6000),
]
# Ontario model buses that terminate the interties -> neighbour equivalent
TIES = [  # (id, ontario bus, neighbour bus, x_pu, limit_mw, note)
    ("MI-MI-SE", "MI", "MI-SE", 0.002, 3000, "ESTIMATE: links the Ontario model's Michigan intertie bus MI to the MI-SE equivalent"),
    ("NY-NY-W", "NY", "NY-W", 0.002, 3000, "ESTIMATE: links the Ontario model's New York intertie bus NY to the NY-W equivalent"),
    ("REST-QC", "REST", "QC", 0.01, 2500, "ESTIMATE: Quebec ties via the rest-of-Ontario equivalent (DC and radial ties, simplified as AC link)"),
    ("REST-MB-MN", "REST", "MB-MN", 0.01, 2500, "ESTIMATE: Manitoba/Minnesota ties via Northwest Ontario (rest-of-Ontario equivalent)"),
]

def build():
    gm = json.load(open(D("grid_model.json")))
    bus_ids = {b["id"] for b in gm["buses"]}
    for b in ("MI", "NY", "REST"): assert b in bus_ids, b
    mi = [b["id"] for b in gm["branches"] if "MI" in (b["a"], b["b"])]
    ny = [b["id"] for b in gm["branches"] if "NY" in (b["a"], b["b"])]
    assert mi and ny, "intertie branches not found in grid_model.json"
    out = {
        "buses": [{"id": i, "name": n, "load_mw": l, "gen_mw": g, "est": True} for i, n, l, g in BUSES],
        "branches": [{"id": f"{a}-{b}", "a": a, "b": b, "x_pu": x, "limit_mw": lim, "est": True} for a, b, x, lim in BRANCHES]
                   + [{"id": i, "a": a, "b": b, "x_pu": x, "limit_mw": lim, "est": True, "tie": True, "note": note} for i, a, b, x, lim, note in TIES],
        "intertie_map": {"MICHIGAN": "MI-SE", "NEW-YORK": "NY-W", "QUEBEC": "QC", "MANITOBA-MINNESOTA": "MB-MN"},
        "intertie_branches": {"MICHIGAN": mi, "NEW-YORK": ny},
        "slack": "EI",
        "est": True,
        "note": ("Eastern Interconnection equivalent around Ontario (Lake Erie loop). All values ESTIMATE. "
                 "Real hourly data later: EIA-930 hourly demand/generation by balancing authority, plus MISO, PJM and NYISO public data. "
                 "intertie_branches are the Ontario intertie branch ids in grid_model.json (MICHIGAN ties end at bus MI, NEW-YORK ties at bus NY); "
                 "MI-MI-SE and NY-NY-W join those buses to the equivalents, REST-QC and REST-MB-MN join the rest-of-Ontario equivalent."),
    }
    return out

if __name__ == "__main__":
    m = build()
    if "--check" in sys.argv:
        same = json.load(open(D("neighbours_model.json"))) == m
        print("neighbours_model.json", "matches builder" if same else "DIFFERS from builder"); sys.exit(0 if same else 1)
    json.dump(m, open(D("neighbours_model.json"), "w"), indent=2, ensure_ascii=False); open(D("neighbours_model.json"), "a").write("\n")
    print("wrote data/neighbours_model.json:", len(m["buses"]), "buses,", len(m["branches"]), "branches")
