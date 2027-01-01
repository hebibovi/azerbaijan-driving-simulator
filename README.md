# Abşeron GT

(Called Azerbaijan Driving Simulator, ADS, before version 1.23.0.)

A browser driving game on the real road network of Baku and the rest of Azerbaijan. React, TypeScript, Vite, Three.js (WebGL 2), Zustand. No game engine, no remote map API, no paid service.

```bash
npm install
npm run build && npm run preview   # http://localhost:4173
npm test                           # unit tests on physics, meshing, map data, routing
npm run e2e                        # browser tests (needs a build)
npm run bench -- low 45 4 10       # profile, seconds, CPU throttle, Mbit/s
```

The site is static: upload `dist/` to any HTTPS host. `dist/data` (about 76 MB) is streamed in packs, never loaded at once. `.github/workflows/pages.yml` tests, builds and deploys it to GitHub Pages on every push to `main` (Settings > Pages > Source: GitHub Actions). For hosts with a file-count limit, run `node tools/bundle.mjs` and upload `dist-bundled/` instead.

## Layout

| Path | Purpose |
|---|---|
| `src/world/stations.ts`, `stationView.ts` | Filling and repair stations; `tools/place_stations.ts` places them |
| `tools/gis/` | Offline pipeline: `fetch_overture.py` -> `roads.py` -> `build.py` -> `regions.py` -> `infra.py` |
| `public/data/` | Built map packs, far terrain, navigation graph, place names, districts |
| `src/world/` | Pack decoder, worker-side mesher, streamer, materials, ground queries |
| `src/vehicle/` | Fixed-step arcade physics, car models, vehicle registry (`registry.ts`: add a vehicle here), appearance options (`customization.ts`), number plates (`plate.ts`, `regions.ts`), fuel and damage (`service.ts`, `dents.ts`) |
| `src/traffic/` | Traffic: `lanes.ts` lane graph, `path.ts` planned line, `signals.ts` lights, `traffic.ts` pool and drivers; `tools/place_signals.ts` places the lights |
| `src/nav/` | Routing, search and map tiles in a worker |
| `src/game/`, `src/ui/` | Game loop, camera, input, audio; React interface |

## Rebuilding the map

```bash
pip install pyarrow shapely scipy pillow numpy
mkdir -p .gisdata/hgt
python tools/gis/fetch_overture.py .gisdata 2026-12-16.0
# SRTM tiles N38..N41 / E044..E050 go into .gisdata/hgt as N40E049.hgt.gz (s3 bucket elevation-tiles-prod, skadi/)
python tools/gis/roads.py .gisdata
python tools/gis/build.py .gisdata public/data
python tools/gis/regions.py .gisdata public/data
python tools/gis/infra.py .gisdata public/data src/world   # signs, lights, crossings, barriers, parking
```

## Data and licences

- Roads, place names, water, land use and part of the buildings: (c) OpenStreetMap contributors, ODbL 1.0, taken from Overture Maps release 2026-12-16.0 (OSM planet of 2026-12-05). The derived files in `public/data` are an ODbL derivative database: keep the attribution and share changes to them under ODbL.
- Most building footprints: Microsoft ML Buildings (ODbL), via Overture Maps.
- Land cover: ESA WorldCover, CC BY 4.0, via Overture Maps.
- Elevation: SRTM and other sources via the Mapzen/AWS Terrain Tiles data set.
- Font: Overpass, SIL OFL 1.1.
