# HYDRO-LINES v0.1.1: Ontario power grid game (SW Ontario + GTA slice)

Interactive 3D globe (CesiumJS, vendored, **no API keys**; Esri World Imagery + AWS Terrain Tiles) with the real transmission network from OpenStreetMap and a small DC power-flow game engine driven by IESO public data. Same no-build pattern as `swo-pipelines`: vanilla ES modules, vendored libs. **Unofficial**, public data only, nothing beyond what public maps and reports show.

## Run
```bash
python3 tools/serve.py 8790          # http://127.0.0.1:8790/  (localhost only)
tools/run_tests.sh                   # engine + headless smoke (flock'd, 15-min cap, logs in logs/)
```

## What's in v0.1.0
- **Layers** (toggle buttons): OSM lines 500 / 345 / 230 / 115 kV (3,100 ways incl. Michigan/NY side, circuit refs such as B560V, M20D, D11K where mapped), stations (428 OSM substations), generation (20 grouped stations from 188 IESO units), **model flows** (real OSM geometry recoloured by loading; dashed = schematic), **Planned** (31 projects from IESO/Hydro One/OEB/OPG/Bruce Power), **History** (26 dated events with year slider; coal phase-out, Bruce-Milton 2012, Chatham-Lakeshore 2024).
- **Game**: pick a day (2026-11-16 IESO actuals; 2025 peak and minimum demand days), hour slider/play, load multiplier, Michigan/New York export sliders, per-station dispatch sliders, auto-balance (gas/hydro/storage), trip/restore any corridor from its popup. DC flow on a 27-bus / 41-branch equivalent; overloads highlighted red; FETT/QFW/ON-MI/ON-NY interface flows vs IESO APO capabilities; simple score.
- **Popups** are Name / Type / Value tables with source links; deep links `#view=kw&open=br:CHA-LAK&hour=7&day=2026-11-16&layers=...&year=2013`; `#tour` runs a scripted click-through.
- **Data**: `data/raw/` unmodified downloads (not published: regenerate with the fetch scripts below; only the Gridwatch snapshot JSON is committed); processed `data/*.geojson|json`; `data/registry.json` (flat entity index with tree paths, ready for the Explorer panel); `SOURCES.md` (every source URL and what is ESTIMATE).
- UI is a **placeholder shell**; the proposed design is in `design/` (DESIGN.md, mockup.html/png, mockup data built by `design/build_mockup_data.mjs`).

## Attribution
Map data **© OpenStreetMap contributors (ODbL)** (https://www.openstreetmap.org/copyright). Imagery: Esri World Imagery (Esri, Maxar, Earthstar Geographics, GIS User Community). Terrain: AWS Terrain Tiles (Mapzen/Tilezen). Demand, unit and intertie data: IESO public reports. Full list: `SOURCES.md`.

## Rebuild data
```bash
python3 tools/fetch_osm.py          # Overpass -> data/raw/osm_*.json: self-hosted 127.0.0.1:12346 first, then public mirrors (IPv4 forced, polite)
#   the local server is an Ontario-only extract; results missing the US side of the interties (St. Clair, Robert Moses) fall back to public
#   --local-only keeps local results anyway (build_model.py then lacks the MI/NY buses); --public-only skips the local server
tools/fetch_ieso.sh                 # IESO public reports -> data/raw/ieso_*
# (OSM extracts change over time, so a rebuild can differ slightly from the committed processed data)
python3 tools/build_osm.py          # lines/substations/plants GeoJSON + derived corridor topology
python3 tools/build_model.py        # grid model, generators, day profiles, history, planned, registry, SOURCES.md
python3 tools/check_links.py        # one polite GET per source URL -> logs/links.txt
```

## Limits (v0.1.0)
Reactances and most thermal limits are generic ESTIMATES (not Hydro One ratings); generator-to-bus mapping is ESTIMATE except Bruce, Darlington, Pickering and Beck; REST (rest of Ontario) is a slack equivalent; Michigan phase-angle regulators are not modelled; planned routes are straight schematic lines.
