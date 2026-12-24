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

## Tests (visual update, 2026-12-24)

- Unit: 46 of 46 pass. Browser: 8 of 8 pass.
- Autopilot soak: 3.9 km, no wall hits, resets or load errors.

## Visual update

- Cars: four curved bodies (sports saloon for the player; saloon, hatchback, SUV and taxi in traffic). Windows and door lines are cut in the shader.
- Real car models (2026-12-24): the player drives an E60-shape 5-series; traffic is a VAZ 2107, a Veloster, a Q3 and a Q3 taxi. Converted by `tools/convert_car.py`, about 0.7 MB for all four, credits in `CREDITS.md`. Badges removed; design rights of the car makers are not cleared, which matters if the game is ever sold. If a file fails to load, the built-in body is used.
- Buildings: sharper facades with painted depth, street-level shops, cornices, tiled roofs, sky reflections. Shop signs are generic words, not real businesses.
- Trees: leaf-card crowns, cypresses, palms by the sea, bushes, light wind sway, ground shadows.
- Roads: kerbs, wheel tracks, light cracks, softer seams. Filmic tone mapping.

## Hosting

- `npm run build` gives `dist/` for any static HTTPS host. `node tools/bundle.mjs` then makes `dist-bundled/` (186 files) for hosts with a file limit.
- A private copy is on claude.ai. Its `.bin` map files are not served to visitors on a public link, so public play needs a normal static host.
- Checked in a local copy of the claude.ai viewer: that viewer refuses `.bin` files, so they were supplied by the test. Everything else worked. Loading them on claude.ai itself has not been checked.

## Benchmarks

| Visual update (software rendering) | Script avg / p95 | Draw calls | Triangles | Menu / drive ready |
|---|---:|---:|---:|---:|
| Low | 2.3 / 6.3 ms | 64 | 88k | 1.0 / 3.4 s |
| Low, CPU 4x slower, 10 Mbit/s | 9.5 / 18.7 ms | 71 | 93k | 3.2 / 3.7 s |
| High | 3.2 / 7.0 ms | 116 | 230k | 0.9 / 6.3 s |

With the real car models: Low 104k triangles / 61 calls, script 2.4 ms average; Low with 4x slower CPU 10.9 ms average, 21.1 ms p95; High 243k / 113. The heaviest High views checked reach 311k-316k, slightly over the 300k budget.

Low now draws about 60% more triangles than before the update, still inside the 150k-300k budget. The effect on a real laptop GPU is not measured.

High was cut from 1,700 m to 1,500 m view distance to stay inside the 300k triangle and 150 call budget (up to 291k and 149 at the places checked after the visual update).

`benchmarks/results.jsonl` holds every run. The development container has no GPU, so frames were drawn by SwiftShader on the CPU: **its FPS says nothing about a laptop GPU**. Useful figures are main-thread time, draw calls, triangles and memory. For a real number, open the game on the laptop and use Pause > Performance test.

## Car choice

The menu opens a car screen (`src/ui/Garage.tsx`, list in `src/vehicle/garage.ts`): seventeen cars, nine colours, drag to turn, choice kept between visits. Each car has its own acceleration and top speed; these are game values, not measured data. Only the chosen car's detailed mesh is downloaded (280-390 KB). Hyundai Elantra and Changan UNI-Z are missing: no freely downloadable model was found without a Sketchfab login.

## Fixed after the car choice update

- Blank frame each time the adaptive resolution changed (canvas was resized after drawing).
- Changing graphics or hiding the tab in the menu overwrote the place kept for Continue.
- A new drive kept the old route and autopilot, so the car drove off by itself.
- Leaving a running performance test left the game stuck on loading. Escape now ends the test, and the car returns to where it was.
- Chase and car choice cameras no longer go through buildings; the car stays visible above the bar on low screens.
- Driving keys take over from the autopilot. Turning adaptive resolution off restores full resolution.
- Map search: Enter always uses the typed text, late results no longer reopen the list.
- High view distance is 1,340 m, to stay inside 300k triangles in the heaviest views checked.

## Touch controls

Phones and tablets get steering and pedal pads plus camera, reset, pause and (on a route) autopilot buttons (`src/ui/Touch.tsx`). They also appear after a touch on a laptop screen and go away on a driving key. Checked in an emulated phone only, not on a real one.

## Driving, traffic and time of day update

- Pedals: the brake only stops the car and then holds it, on hills too. Reverse needs a second press after standing still.
- Hills: terrain near the car is smoothed to 7.8 m, roads follow it with a centre line and rows at most 24 m apart, closer where the ground bends, and the body never sits lower than the road under its middle. Two autopilot drives (1.3 km, up to 7 degrees) found no wheel below the road in 7,700 samples.
- Drifting: handbrake in a turn, then hold the throttle. Tyre smoke and skid marks, one draw call each (`src/world/effects.ts`).
- Water: the sea and the lakes are not drivable; the car returns to the last piece of road.
- Time of day (`src/world/daytime.ts`): day, sunset, night and an automatic 12-minute cycle; menu, pause screen or key N. At night windows, shops, street lamps, headlights and the Flame Towers light up. No real lights are added, so the cost stays in the existing shaders.
- Traffic (`src/traffic/fleet.ts`): 12, 16 or 22 cars by quality instead of 4-6, drawn with instanced meshes and a light version beyond 55 m. Six kinds, taxis included. They yield at crossings and stop for the player.
- Cars: ten more models. A dark inner body (`tools/fill_car.py`) closes gaps in converted meshes.
- Baku: Maiden Tower, Olympic Stadium and Crystal Hall have their own simple shapes; eight more start places. The roads and buildings of the whole city were already in the data.
- Ground mesh: flat ground uses large blocks and curved ground small ones; a test checks for cracks and for the distance to the driving surface.
- Measured in software rendering at 960x540, old version against new, Low: frame time 100/154/120/138 ms before and 109/123/117/145 ms after (Boulevard, Flame Towers, Heydar Aliyev Center, Ganjlik), so about equal with 12 cars instead of 4. Script time per frame 1.2-1.4 ms before, 1.4-1.9 ms after. Triangles on Low 125k-189k, 74-88 draw calls. High at Flame Towers: 331k triangles, 131 draw calls, slightly above the 300k budget. These are not hardware frame rates.
- Drawing order: buildings first, sky last, so hidden surfaces are not shaded.

## Known limits

- Only about 4% of buildings have a known height or floor count. The rest are estimated from footprint, land use and distance to the centre, so ordinary skylines are plausible, not exact.
- Facades and shop signs are generic. Flame Towers, Heydar Aliyev Center, TV Tower, Maiden Tower, Olympic Stadium and Crystal Hall have simple dedicated shapes; other landmarks are plain extrusions.
- Tunnels and underpasses run at ground level. Bridges are raised only where they cross another road or railway.
- 39,618 footprints (1.7%) that overlapped a main road were removed.
- Lane counts and widths follow road class, because the source has none.
- Traffic has no traffic lights and only simple priority at crossings. There are no pedestrians.
- Texture memory is an estimate; browsers do not report it.
- A service worker needs a normal HTTPS host. Sandboxed hosts refuse it, and packs are then cached in IndexedDB only.

## Next

1. Performance test on a real 8 GB ThinkPad, then tune the Low profile.
2. Underpasses with real depth; traffic lights.
3. More dedicated landmarks (Government House, Crescent City).
