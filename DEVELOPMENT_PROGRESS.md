# Development progress

Updated 2026-12-24.

## State

Playable. Baku/Sumqayit (Absheron, 80 x 48 km) has full road, building and land detail. The rest of the country has all drivable roads, buildings, terrain and land cover at coarser terrain resolution.

| Data | Absheron | Rest of country |
|---|---:|---:|
| Packs / size | 168 / 13.5 MB | 1,355 / 56.9 MB |
| Road pieces | 216,061 | 636,751 |
| Buildings | 554,183 | 1,626,901 |
| Terrain grid | 31 m | 62 m |

## Acceptance criteria

| # | Criterion | Status |
|---|---|---|
| 1, 2 | Opens from a URL, no install | Works as a static site |
| 3, 4 | No dedicated GPU, 8 GB laptop | **Not tested on physical hardware.** Runs on a software renderer; CPU, memory and draw budgets measured below |
| 5, 6, 9 | Vehicle, keyboard, camera | Browser-tested |
| 7 | Real Baku roads | OSM of 2026-12-05; street names asserted in tests |
| 8 | Terrain, road and wall collision | Unit-tested, plus about 23 km of simulated driving with no wall hit or reset |
| 10 | Minimap | Browser-tested |
| 11 | Does not load the country at start | 3-4 packs, 3-4 MB in total (browser test) |
| 12 | Low graphics | Default profile |
| 13, 14 | Production build, tests | See Tests |
| 15 | No paid runtime API | None used |

## Tests (final build, 2026-12-24)

- Unit: 34 of 34 pass. Browser: 8 of 8 pass.
- Autopilot soak on the final build: 4.1 km and 3.7 km, no wall hits, resets or load errors.

## Hosting

- `npm run build` gives `dist/` for any static HTTPS host. `node tools/bundle.mjs` then makes `dist-bundled/` (186 files) for hosts with a file limit.
- A private copy is on claude.ai. Its `.bin` map files are not served to visitors on a public link, so public play needs a normal static host.
- Checked in a local copy of the claude.ai viewer: that viewer refuses `.bin` files, so they were supplied by the test. Everything else worked. Loading them on claude.ai itself has not been checked.

## Benchmarks

| Final run (software rendering) | Script avg / p95 | Draw calls | Triangles | Menu / drive ready |
|---|---:|---:|---:|---:|
| Low | 1.9 / 2.9 ms | 54 | 53k | 0.8 / 3.1 s |
| Low, CPU 4x slower, 10 Mbit/s | 11.1 / 20.6 ms | 54 | 57k | 2.2 / 3.0 s |
| High | 3.1 / 7.6 ms | 109 | 168k | 1.0 / 6.6 s |

High was cut from 1,700 m to 1,500 m view distance to stay inside the 300k triangle and 150 call budget (up to 221k and 125 at the places checked).

`benchmarks/results.jsonl` holds every run. The development container has no GPU, so frames were drawn by SwiftShader on the CPU: **its FPS says nothing about a laptop GPU**. Useful figures are main-thread time, draw calls, triangles and memory. For a real number, open the game on the laptop and use Pause > Performance test.

## Known limits

- Only about 4% of buildings have a known height or floor count. The rest are estimated from footprint, land use and distance to the centre, so ordinary skylines are plausible, not exact.
- Facades are generic styles. Flame Towers, Heydar Aliyev Center and the TV Tower have simple dedicated shapes; other landmarks are plain extrusions.
- Tunnels and underpasses run at ground level. Bridges are raised only where they cross another road or railway.
- 39,618 footprints (1.7%) that overlapped a main road were removed.
- Lane counts and widths follow road class, because the source has none.
- Traffic does not obey lights or priority. There are no pedestrians.
- Texture memory is an estimate; browsers do not report it.
- A service worker needs a normal HTTPS host. Sandboxed hosts refuse it, and packs are then cached in IndexedDB only.

## Next

1. Performance test on a real 8 GB ThinkPad, then tune the Low profile.
2. Underpasses with real depth; traffic lights.
3. More dedicated landmarks (Maiden Tower, Government House, Crescent City).
