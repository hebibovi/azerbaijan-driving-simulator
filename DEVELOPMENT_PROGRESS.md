# Development progress

Updated 2027-01-01.

## Red lights, speed cameras, police, and people who can be hit (v1.24.0, 2027-01-01)

- People on the pavements (`src/world/people.ts`, drawn by `src/world/crowd.ts`) are eight figures from `tools/people.py` (`p0` to `p7`, about 2,700 triangles each, 520 to 1,230 from afar, about 100 KB with picture), with other shirts, trousers and hair per person. They are drawn many at a time; the graphics card moves them from a table of bone positions made on loading. They walk, stop, run, fall and get up.
- A car can hit them. Most jump aside if they see it in time; below 2.5 m/s they are only pushed away. Up to 47 km/h they get up after some seconds and run off, above that they stay down until the player is far away. No blood. Others near by run. Counts as a knock in missions.
- `src/police/law.ts` holds the rules. Crossing a stop line more than 0.4 s after the light turned red: 200 coins. Passing a camera more than 9 km/h over the limit: 100 to 600. Nobody pays more than they have. Not in lessons, highway challenges and the performance test. The autopilot now keeps to the speed limit.
- 346 speed cameras (`tools/place_radars.ts`, `radarData.ts`), 150 of them in the city. Roads and limits are real, **which spots have a camera is made up**: the real places could not be fetched. Warning 320 m before, marks on both maps.
- Police (`police.ts`, `chase.ts`, `roads.ts`): one camera fine brings nobody. Hitting a person, several offences in a row, or an offence next to a patrol car does. One to three stars, as many cars, top speed 90, 112 and 137 km/h. They find their way on the loaded streets, go round obstacles and back out when wedged. Standing within 8.5 m of one for 3 s is being caught: 250 coins a star and the offences no camera has billed. Out of sight for 12, 18 or 25 s is getting away. Works on foot as well. Not saved.
- Measured in Node with 8 drives per speed in the centre: a player who stays put was caught in 15 of 16 tries; at a steady 45 km/h half were caught and nobody got away; the faster the drive, the more get away. Up to 0.1 ms per frame on average.
- Limits: police do not get out of their cars and set up no road blocks; the siren is calculated and was not listened to. Not measured on a real GPU or a ThinkPad.

## New name and logo: Abşeron GT (v1.23.0, 2027-01-01)

- The game was called Azerbaijan Driving Simulator (ADS). The address, the repository and the names under which the browser keeps saved games are unchanged, so old links and saves go on working.
- `tools/make_logo.py` draws the word mark (`src/ui/mark.ts`, shown by `src/ui/Logo.tsx`) and `public/icon.svg`. The bar of the A is the Absheron peninsula, a beak that points out to sea. `icon-32.png` and `icon-180.png` are pictures of the same icon.

## Hit sound, other people's cars, new figures (v1.21.0, 2026-12-30)

- The car runs into something hard enough (`s.impact > 1.5`): the first 1.5 s of the owner's recording are heard (`car-hit` in the sound list, cue `hit`, `struck` in `src/audio/play.ts`), once at a time and also without Meme Mode, whose joke follows it. The piece was chosen by its waveform, nobody listened to it here. Like every sound it can be swapped or turned down on the sound board.
- No car is locked any more. A parked car is taken as it stands; with somebody at the wheel the driver gets out first, protests and walks away. The car keeps its colour, is the player's from then on and is saved with the others. One car per model: taking a second one of the same model leaves the first one in its place. Roadside cars that were taken stay away for the session and their walls in the chunk data go too (`src/world/towed.ts`).
- The Toyota Camry can be driven (19 cars), as it is one of the cars in the traffic.
- New figures: `tools/people.py` builds a man, three drivers and the cockroach from MakeHuman data (CC0, see `CREDITS.md`) with real proportions, faces, hands, clothes and pictures of skin and cloth. 6,400 to 9,916 triangles, 130 to 195 KB and a picture of 32 to 93 KB each, loaded when first needed. The figures made of simple shapes are gone. One skeleton and one set of movements still serves all of them.
- Not measured on a real GPU or a ThinkPad.

## Sounds (ADS Update 24, v1.20.0, 2026-12-30)

- One audio engine for the whole page (`src/audio/engine.ts`): one AudioContext, five channels (meme, character, vehicle, interface, music). The calculated engine, tyre, rain and horn noise (`src/game/audio.ts`) now goes into its vehicle channel; before it had a context of its own.
- 31 sounds of our own from `tools/make_sounds.py`, about 430 KB, and the recording of v1.19.1 (150 KB). The list with licences is `public/assets/audio/manifest.json`; how to swap one is in the README beside it. Since v1.22.0 the dance plays the same recording (9.3 s, so it lasts as long); our own Lülülülü stays on the sound board and stands in when the recording cannot be read. A first quick key still on our own sound moves to the recording once.
- Nothing is fetched before the first click. Then the list and seven very short sounds; the rest when first played. At most 6 MB of unpacked sound is kept, at most 12 sounds play at once, never the same one twice.
- `src/audio/play.ts` follows the state of the game (start, finish, water, pause), so the game itself knows little about sounds. Jokes at a crash and the like come only in Meme Mode, which is off at first; so is the music.
- Movements: `src/audio/dance.ts` starts the figure (`src/foot/foot.ts`, `dancer`) and the sound together, after the sound is unpacked. The Lülülülü dance lasts exactly as long as its sound, measured 6.02 s for a 6 s file; the clip runs a little faster or slower so that whole rounds fit. Walking, jumping, the door, the key again and "stop all" end both. Without a file it says so and dances in silence.
- The sounds of the movements from v1.18.0 to v1.19.2 (`src/foot/meme.ts`, with its own settings) are gone; there is one system. A file the player had chosen there and the volume are taken over on the next visit (`kept` in `engine.ts`, `cleanAudio`). Steps, jump, landing, getting in and out, and the song on getting out (`src/audio/song.ts`: it repeats on foot, waits in the pause, key 9 silences it until the next time; our own tune if the recording cannot be read), come from files; car doors, other people's horns and the lock are still calculated.
- Keys: 1 to 4 quick sounds, 9 stops all, 0 opens the sound board; all can be changed.

## The song goes on (v1.19.2, 2026-12-30)

- The sound of getting out repeats for as long as the player is on foot (`Memes.song`, asked every frame). It stops on getting in, in the pause and in the menu, gives way to the sound of a movement and starts again after it.

## The sound of the video on getting out (v1.19.1, 2026-12-30)

- Getting out of the car now plays the sound of the video: `src/assets/exit.mp3` (9.3 s, 150 KB), cut from a screen recording the project owner supplied. The owner states that they have permission to use it in the game; that was not checked independently. The recording lacks about 0.6 s at the start and 1.7 s at the end of the video.
- `TAPES` in `src/foot/meme.ts` lists the recordings that come with the game. The tune written for the game plays only if the file cannot be read. A player's own file still goes first.

## The cockroach of the video, and a song on getting out (v1.19.0, 2026-12-30)

- The cockroach now looks like the one in the video the user named ("Lülülü doktor yok mu"): ringed cream belly, large white eyes, wing cases, four arms, red trainers, no vest. It is modelled anew in code (`roach()` in `src/foot/figure.ts`) after still pictures; no file, mesh or picture of the video is in the game. The trunk bends softly now.
- It is the character the game starts with. The choice is kept as `who`; `hero` of v1.18.0 is not read, so everyone starts with the cockroach once.
- A song starts when the player gets out and ends when they get in again: cue `exit` in `src/foot/meme.ts`. The built-in one is a tune written for this game. (Replaced in v1.19.1.) A player can choose an own file for this moment in the settings (4 MB, now up to 60 s), and it stays in the browser.

## On foot, and the cockroach (v1.18.0, 2026-12-30)

- The player can leave the car. `src/foot/`: `walker.ts` (walking, running, jumping against the same walls, heights and water as the car), `board.ts` (the steps of getting in and out), `foot.ts` (keys, the player's cars, reactions), `rig.ts` and `figure.ts` (one skeleton and 14 movements for every figure; one mesh per figure: cockroach 4,836 triangles, human 2,226), `npc.ts` (drivers of other cars), `meme.ts` (sounds).
- The cockroach is a design of its own, made in code: ringed belly, big eyes, four arms, blue vest, slippers. Nobody's model or picture was used.
- E: get in or out. The figure walks round the car to the driver's door, opens it, sits down and shuts it; the other door is used when a wall or a car is in the way. The doors are real pieces of each body, cut out while they are open (`src/vehicle/door.ts`), for all 18 cars. At a station with something to buy, or with an empty tank, E still refuels and repairs first.
- The player's cars stay where they are left, with fuel, damage and look, also after a reload (`yard` in IndexedDB). "Bring a car" sets one of the player's cars down at a kerb nearby; at most three others stand close together. Choosing a car in the garage of the menu still swaps it in place, as before.
- Not possible: getting out in lessons, highway challenges, missions and while moving. Jobs and trips wait while the player walks.
- Drivers: one (Low) or two (Medium, High) cars at a time pull over, their driver gets out, walks off, comes back and joins the traffic again. Their cars and roadside cars are locked for the player; drivers in traffic answer. These cars have a plain door panel, not a cut-out one. Everybody else in the traffic stays a car without a visible driver.
- Y: wheel of movements (dance, doctor, panic, celebration, silly idle, jump). Settings: character, reactions of people, meme sounds with volume, and an own sound file per movement (4 MB, 30 s), kept in the browser only. The built-in sounds are tones made for this game, not the viral recording.
- Cost in the driver's seat: 3 draw calls and 7,000 triangles more with shadows and mirror on (the driver in the picture, the shadow and the mirror).
- Found while testing: right after a change of cars the new car was still listed as an obstacle and pushed itself 4.5 m away.
- Limits: figures are simple, hands do not grip the wheel or the handle exactly, tall figures are made smaller in low cars, and the player cannot be hurt by traffic. Not measured on a real graphics card.

## Fast driving (v1.17.1, 2026-12-30)

- Measured on the built game at real frame rate with the drawing left out and a processor made four times slower, 22 s at 120 km/h from Nizami street, three runs each: frames over 50 ms 16, 16, 19 before and 1, 3, 6 after; work in long stretches 1.4 to 1.8 s before and about 0.4 s after.
- What it was: the traffic lanes were worked out again for the whole city at every new street (now each street once, roundabouts 1 ms per frame); the made-up houses got their colours anew every 20 m (now once per street); everything that follows from a new street ran in one frame (now one piece per frame, `Game.due`).
- Going down to the plain step built five shaders on the road (874 ms with the software renderer). It is now drawn once on the loading screen, and `Streamer.keep` holds the shaders of the ground.
- Streets in full detail start further ahead the faster the car is: at 120 km/h at least 650 m instead of 425 m. They stay in full when the car stops, instead of being built again.
- Parked cars are seen from 165 to 330 m instead of 45 to 158 m; beyond 85 m they are a few boxes in one draw call.
- The menu showed the hour as 9 and an undamaged car for the first seconds on a slow computer; the saved values now come with the first frame.
- These figures were taken before v1.17.0 was merged in.
- Not measured on a real graphics card.

## Behind the glass, and the new centre (v1.17.0, 2026-12-29)

- Windows and shop windows (`src/world/interiors.ts`): behind each pane the shader looks into a box with a back wall, sides, floor and ceiling. Flats have furnished rooms, offices run along the whole floor, and the shop fits its sign: medicine behind APTEK, bread behind ÇÖRƏK, mannequins behind GEYİM. Six more layers of the facade picture (512 x 512 each), painted at start; nothing to download. Beyond 55 m, and on the plain step, only a flat picture.
- By day glass mostly mirrors the sky. At night rooms are lit one by one; a room is lit as a whole (before, bands of light cut through a window). The seed per house is in the alpha of its colour.
- Signs of shops are boxes that stand out from the wall; every fourth quiet shop has a real awning.
- 25 more well-known buildings, from their mapped outlines: FinTech Plaza, Port Baku towers, Ritz-Carlton, Property Tower, Raffle Tower, Marriott Absheron, Hilton, Dəmirçi Plaza, Azure, Globus Center, Caspian Plaza, ISR Plaza, Landmark, Central Bank, Azercell, 28 Mall, Park Bulvar, Gənclik Mall, Crescent Mall, Gymnastics Arena, Convention Center, Aquatic Palace, Tofiq Bahramov stadium, Museum Centre. The TV tower has a better model in place of the old one. Names are plain letters, not company logos.
- Not exact: shapes are simplified and made from outline, height and general knowledge, without plans or photos. FinTech Plaza stands on the outline mapped as "E-manat" in Narimanov, because news reports say the renovated eManat building got that name; its height (26 m) and its front are guesses. The published heights of the Port Baku towers differ between sources (120 and 167 m used).
- Cost in software rendering, v1.16.1 against this version in turns, 960x540, start place, by day: plain step 216 against 224 ms a frame (+4%), step 2 about 520 against 580 ms (+11%). A first build was slower and failed four browser tests; so the plain step now skips rooms by day, rooms go flat from 55 m, and towers beyond 800 m are drawn without their fins. The first picture of the menu comes 0.2 to 0.3 s later; one browser test now waits up to 20 s for it instead of 5, as v1.16.1 already needed 4.9 to 5.3 s. The upgrades test may take 3 minutes instead of 2 (1.7 minutes before, 1.8 to 2.1 now). No real graphics card was at hand.

## Smoother driving (v1.16.1, 2026-12-29)

- The picture stopped for a moment at almost every new piece of street: the shader of the fading walls was thrown away after each one and built again for the next. The wall materials are now used again (`Fader` in `streamer.ts`). All other shaders are built on the loading screen (`Game.warm`).
- Measured with the software renderer, 30 s at 100 km/h in Nizami street, Medium: before 10 stops, longest 464 ms; after none, longest frame 180 ms (an ordinary one takes 136 ms).
- The road mirror is drawn in every frame, smaller on Low, instead of every other one. Houses follow a new street one frame later. The effects ladder also counts late frames that keep coming back, and no longer tries a step that was too slow every few seconds.
- Not measured on a real graphics card.

## Street visuals (v1.16.0, 2026-12-28)

- Made-up houses, parked cars and lamps fill the empty ground along town streets (`src/world/infill.ts`, in the chunk worker; drawn instanced by `infillView.ts`): eight kinds, own size, colour and windows each, a simple shape far away. They are invented, not mapped. They keep off roads, mapped buildings, stations, parks, landmarks, the Old City and every place a task needs. They stop the car like other walls.
- Surfaces: colour, normal and roughness pictures for asphalt, paving, brick, stone, plaster, concrete, gravel, grass and car dirt (`tools/pbr_textures.py`, computed, nothing licensed). Metalness is a value per part, not a picture.
- Reflections: a live HDR cube of the street around the car instead of a stock HDRI; a planar mirror for the road (`src/game/mirrors.ts`), sharp in puddles and blurred on wet asphalt. New weather "after rain", now the one a game starts with; the grip is that of a dry road.
- `src/game/post.ts`: bloom only from surfaces marked as light, beams of street lamps and headlights, shaded corners, ACES with cool shadows and warm light, blur towards the edges at speed. Light haze that grows with the distance.
- Camera on a soft spring, wider view with speed, slight shake; the shake, the blur and most of the widening are off when the system asks for reduced motion.
- Spray behind wheels, rain lit by lamps and headlights, more traffic and people.
- Speed: five steps of effects (`src/game/tiers.ts`); the lowest uses flat colours instead of the surface pictures and is where computers without a graphics card start; the game climbs down while a frame takes too long, before it lowers the resolution. Ground is drawn after roads, so nothing hidden is shaded.
- Measured with the software renderer (processor only, 1280x720, Medium, Nizami street, time for one picture): v1.13.0 273 ms; everything on without the savings 1,370 ms and 3.7 M triangles; top step of Medium 777 ms and 0.76 M; second lowest 465 ms; lowest 271 ms.
- Not done: speed on a real graphics card was not measured, so 60 frames per second on an ordinary laptop is the aim, not a result. The new picture costs clearly more than the one before it.
- The glow added in v1.15.0 gave way to the one in `post.ts`; the lamps it mirrors one by one stay for the two lowest steps, which draw no mirror picture.
## Night lights (v1.15.0, 2026-12-28)

- A wet road mirrors street lamps, traffic lights, the lamps of other cars and the player's tail lamps (`src/world/nightLights.ts`, `Shine`). Each lamp is worked out in the shader of the road and the pavement; the scene is not drawn twice. The nearest 6 / 10 / 20 lamps on Low / Medium / High, within 150 m. The player's car hides the lamps behind it; buildings and other cars do not.
- Medium and High: light spills over around lamps, windows and signs (`Bloom`), only while the lamps are on. It switches itself off when the picture has to be made much less sharp to keep up. Low has a wider halo around lamps instead.
- Shop signs are lit at night, shop windows light the pavement, and lamp light on the ground no longer burns out to white.
- Cost with a software renderer: reflections about 10 % of a frame on a wet night, glow about 10 % at night; nothing by day. Not measured on a real integrated GPU.

## Fronts of ordinary buildings (v1.14.0, 2026-12-28)

- Eight more pictures of fronts (`facadeTexture` in `materials.ts`): arched classic, plaster, stone-clad tower, tiled panels, offices, balconies, ground floor with entrance, quieter shops. The kind is chosen per building from its mapped type and height; which one a real building has is not known.
- Stacks of balconies stand out from the wall as real shapes (`mesher.ts`), near the car only.
- Shops only where a wall looks on a town street, in groups, with entrances and barred windows between them. Names are general words, not real shops.
- Floors are fitted to the height of the building, so the ground no longer cuts windows in half. Less yellow stone, less blue glass, dimmer shop windows at night.

## Cars and Flame Towers (v1.13.0, 2026-12-28)

- Why the cars looked like clay: the converted meshes kept their shading normals in 1/24 steps, partly from the wrong surface; the mirrored street was painted with hard-edged blocks; the traffic cars drawn beyond 38 m had been simplified until the panels tore; and the near traffic wheels had lost their shape.
- `tools/car_mesh.py` works the normals out again from the panels, evens them out and stores them in 16 bits (all 29 files; `parseCar` reads both forms). All car files together grew from 6.7 to 10 MB; only the cars in use are loaded.
- `tools/far_car.py` no longer needs Blender. Distant cars have about 5,000 triangles with whole panels (before: about 1,900); near traffic wheels come from the detailed models (900 to 1,800 triangles, before 500 to 900).
- Paint mirrors a smooth sky and road; alloys, chrome and lamp reflectors are metal; tail lamps are a red cover over reflectors, brighter when braking.
- Flame Towers: own shape (round skins meeting in one sharp edge) and own glass (`Materials.towers`): panes, frames, floor strips, reflections of sky, clouds, sun, town and bay worked out from the mirrored view, no second scene pass. The town in the glass is a pattern, not the real houses. At night the fire show runs along the floors.
- Checked: 450 of 450 unit tests, 73 of 73 browser tests.
- Not done: speed on a real integrated GPU was not measured. The panel shapes of the cars are the same as before.

## Old City (v1.12.0, 2026-12-28)

- The double gate can be driven through: the mapped wall ran across its two passages and used to block the street. Openings, piers and collision are made to the mapped width.
- Western wall, about 620 m, with towers and the gate by the metro station. It is not in the map data. Its line is derived: 6.5 m outside Kiçik Qala street, which runs along its foot; the mapped gate by the metro lies 3 m from it. Tower positions and wall height (9.4 m) are assumed.
- Palace of the Shirvanshahs: dwelling, Divankhana and its gallery, mosque with minaret, royal tomb, tomb of Seyid Yahya Bakuvi, court wall and Murad gate, on their mapped outlines. New model of the Maiden Tower. Muhammad and Seyid Murtuza mosques, four caravanserais.
- Houses inside the walls: stone fronts, at most four floors, no shop signs; paved ground. The map packs had guessed heights of up to 13 floors there.
- Not done: many houses in the middle of the Old City are missing in the map data and were not made up. The sea wall no longer stands in reality and is left out.

## Well-known buildings of Baku (v1.11.0, 2026-12-28)

- 28 mapped buildings and pieces of wall now have a model of their own, plus the State Flag and the Baku Eye wheel: Government House, Flame Towers, Heydar Aliyev Center, Crescent hotel and tower, SOCAR, four more towers, Carpet Museum, Deniz Mall, circus, Philharmonic, Ismailiyya, opera, city hall, Lutheran church, six mosques, two pieces of the Old City wall.
- Place and outline come from the map packs (OpenStreetMap, Overture Maps): `tools/find_landmarks.ts` writes `src/world/landmarkData.ts`. Shapes are built by code in `src/world/landmarks.ts` and drawn by `src/world/landmarkView.ts`; the ordinary block is left out in `mesher.ts`, its walls still stop the car.
- The shapes are simplified and made from general knowledge, not from surveys or photographs of record: details, colours and the heights of domes, minarets and spires are approximate. Flag mast 195 m, flag 72 x 36 m, from press reports that differ a little.
- Towers can be seen from 5 km, small buildings from the normal view distance. About 100,000 triangles for all of them together, one draw call each. Floodlit at night.

## Jobs (v1.10.0, 2026-12-28)

Main menu: Jobs, or the pause screen while driving. Seven trades: courier, food, cargo, taxi, repairs, rounds, medicine. Go to the place, stop beside the road, load or let the person in, drive to the next place, hand over, get paid.

- 67 real places in and around Baku from Overture land use / OpenStreetMap (`tools/job_sites.json`). `tools/find_sites.ts` puts each on a road where a car can stop and works out all distances with the game's own road graph (`src/jobs/siteData.ts`). Places more than 400 m from such a road were left out.
- Rules in `src/jobs/jobs.ts` (no drawing), connection to the game in `src/game/jobRun.ts`, screens in `src/ui/Jobs.tsx`, waiting goods and people in `src/world/waiting.ts`. Goods only come from places that would have them. The job under way and the history are in IndexedDB (`jobs`).
- The orders themselves (who wants what) are made up; the places, roads and distances are real.
- Not done: nobody has driven a job by hand, only scripts.

## Picture (v1.10.0, 2026-12-28)

- Colour: a film curve with deeper shade, cool shadows and warm lights, inside the normal shaders, no extra pass. New sun, sky and night values in `daytime.ts`.
- Sky: clouds from one small texture made at the start, lit from the sun's side, with thin high clouds above. Deeper blue sea.
- Streets: rows of trees along the pavements of town streets (palms near the sea), paving from the pavement to the house fronts, shade under the eaves. Tree positions are made up, not mapped. Full crowns only within 70 to 110 m of the car.
- People (`src/world/people.ts`): 16 on Low, 26 on Medium, 48 on High, one draw call. Fewer at night and under cloud. They keep to the pavement and always step out of the way; they cannot be hit. None during races and lessons. They cast no shadow.
- Hillside roads: the ground under a road is now level from side to side, with a bank beside it (`level` in `mesher.ts`), for the picture and the physics alike. In central Baku the sideways tilt fell from 5.5 to 1.8 degrees at the 90th percentile and from 17.8 to 6.2 at the 99th. Height along the road is almost unchanged. At the edge of a map pack (every few km) the old tilt remains over 40 m.
- Cost on Low, five places in Baku: 73 to 97 draw calls, 140,000 to 203,000 triangles (before: 73 to 88 and 124,000 to 167,000). One frame at 1280 x 720 on a software renderer takes about 15% longer (140 against 122 ms). Not measured on a real integrated GPU.

## Sharp picture (v1.11.1)

- Cause of the blur: Low was drawn with at most 1280 x 720, and the adaptive resolution could take that down to 767 x 431 on a Full HD screen. After each step it judged old frame times again, and on High it could never go back up on a 60 Hz screen.
- Now (`src/game/sharpness.ts`): sizes are pixel budgets. Full HD is drawn 1:1 on Medium and High and with 1600 x 900 on Low, all with smooth edges. Low stays at 1280 x 720 or more unless the game drops below 20 frames per second.
- Only driving is judged, by the middle frame time; a size that was too slow is not tried again at once; if fewer pixels bring nothing, the full size returns.
- The frame rate on a real weak graphics card has not been measured.

## Road Trip (v1.9.0, 2026-12-25)

Main menu: Road Trip. Ten cities (Baku, Sumqayit, Ganja, Gabala, Shamakhi, Guba, Shaki, Lankaran, Gusar, Ismayilli), any of them as start and as destination: 90 trips.

- Route, distance and time come from the packed OpenStreetMap road graph (`NavGraph`), worked out on the player's device. No distance is written down for the planner. `src/trip/cities.ts` only holds a point on a main street of each centre. The menu card needs km and minutes before the graph is loaded; `tests/journal.test.ts` checks those nine against the graph.
- Rules in `src/trip/trip.ts` (no drawing or game objects), connection to the game in `src/game/tripRun.ts`, screens in `src/ui/Trips.tsx`, route map `RouteMap` in `src/ui/MapView.tsx`.
- Planner: origin, destination, swap, map of the whole route, distance, time, fuel estimate with the number of stops, all directions, reward. On the road: normal navigation sign and map, plus a panel with progress, distance and time left and whether the fuel is enough.
- Fuel: `fuelFor` drives the route on paper with the car's own consumption, upgrades, bends, hills and engine braking. On a trip fuel burns at its natural pace (`TRIP_PACE` 1, elsewhere 5): with the old pace some cars could not reach the next filling station, which can be 116 km away.
- The car is only moved by the player. Autopilot and "Jump here" are off. The player may drive elsewhere, for fuel for example; the route comes back afterwards. Chunks are streamed by the existing system, which was not changed.
- Arrival: within 40 m of the point in the centre, and only after at least the straight-line distance has been driven, so jumping there does not count.
- Reward: 100 coins per km of the planned route the first time, half on a repeat, on top of the coins per km driven. City, arrival, achievements and level count as before. "Reach every city" now asks for nine cities instead of six.
- The trip under way is in IndexedDB (`trips`) and can be carried on after a reload, a free drive or another graphics level. The last 30 finished trips are kept.
- Tests: all 90 routes go edge by edge along the graph, never against a one-way street, and their length is the sum of the edges. Sumqayit-Baku, Guba-Gusar and Gusar-Guba are driven from start to arrival with the real map and physics by a script, without other traffic: time within 5% and fuel within 12% of the plan.
- One-off run of the same script, kept out of the suite for its length: Baku to Ganja (355 km), Lankaran, Shaki and Gusar were driven from start to arrival; never more than 2.2 m off the route, time within 8%, fuel within 17% of the plan (tank filled in place).
- Not done: nobody has driven a trip by hand, and the script met no traffic. The other pairs were checked as routes only.

## City missions (v1.7.0)

- Eight missions in Baku, all six types: reach a destination (2), package delivery, parking, collision-free, speed limit, timed arrival (2). Rules, rewards and history are in `src/game/missions.ts` and use no drawing or game objects.
- Places: every coordinate agrees with at least one outside source (Wikipedia, GeoNames, Structurae, Sygic or an open airport list). Wikipedia puts Koroglu station about 4 km from Structurae and from the game's OpenStreetMap data; the last two agree and were used. Each target lies on a mapped road within 200 m of the place. The airport mission ends at the entrance, about 1.4 km from the middle of the airport, because the gate building narrows the road behind it. The parking bay is a mapped car park at the Olympic Stadium.
- A mission sets a route with the normal navigation. The player may drive elsewhere, for fuel for example; the mission route comes back afterwards. The autopilot and "go there now" are off during a mission. Driving physics were not changed.
- Pays 60, 80 or 100 percent by stars, half on a repeat. History keeps the last 40 runs. Results and the run in progress are in IndexedDB (`missions`), so a mission goes on after the page was closed or the picture quality was changed.
- Checked with a scripted driver on the real roads and physics, without other traffic: all eight can be finished, seven with three stars. The parking bay was entered by the same script with one star. Breaking the limit by 30 km/h ends the speed mission after 19 s. No person has driven all of them yet.

## Main menu (since v1.5.0)

`src/ui/Home.tsx`, styles at the end of `style.css`, pictures in `src/ui/img` (cut from the owner's design, 170 KB in all). The page is sized in em, 1em = 16px at 1672 x 941.

- `src/game/journal.ts` holds what the player has done (IndexedDB `journal`): metres, time, arrivals, places found, last drive. Level, achievements, statistics and the next goal are all worked out from it. Autopilot and the performance test do not count.
- Road Trip has its own planner (see above). Tourism (10 sights) starts at Baku Boulevard with the route set. The km and minutes come from the game's own road network; `tests/journal.test.ts` checks them.
- A place counts as found when driven to by hand; the place a drive starts at does not count.
- Driving School and Missions open their own pages (see the sections about them).
- Highway Challenge opens the challenges (see below).
- The temperature is a monthly average for Baku moved by hour and sky; it changes nothing in the driving.
- While the menu is open the world behind it is drawn twice a second, enough to keep the streets ready.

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

## Tests (roadside, 2026-12-25)

- Unit: 416 of 416 pass. Browser: 73 of 73 pass, with road trips, highway challenges, missions, the driving school, weather, the day and night cycle, roadside objects, traffic AI, upgrades, fuel, damage zones, controls and navigation together. Not run on a real 8 GB laptop or phone.
- Autopilot soak (visual update, not repeated since): 3.9 km, no wall hits, resets or load errors.

## Weather (2026-12-25)

- **Kinds** (`src/world/weather.ts`, pure): sunny, cloudy, rain, fog, snow, or automatic (a new kind every 2.5 to 6 minutes). Chosen in the menu, the pause menu or with U, and remembered. Automatic is the default and starts sunny.
- **Changes**: clouds gather first (10 s), then rain or snow (9 s). The road is wet after 22 s of rain and dry about 1 to 2 minutes later. A new drive starts in finished weather.
- **Snow by height**: none below 400 m, only snow above 560 m. In Baku snow is rain; Sheki (581 m) turns white. The height comes from the terrain, not from the calendar.
- **Grip** (`Car.mu`): 1 dry, 0.74 wet, down to 0.60 when fast in heavy rain, 0.42 on snow. It scales cornering, braking and low-gear pull. Stopping from 90 km/h in the reference car: 26, 34 and 57 m. Other drivers and the autopilot slow down and leave more room.
- **Picture**: wet roads darken and reflect the sky and the street lamps in the road shader; the scene is not rendered twice, so cars and buildings are not mirrored. Fog leaves about 200 m of sight, and nothing beyond the haze is drawn. Wipers and headlights switch on by themselves; from the driver's seat the wipers clear drops from the glass.
- **Profiles**: Low draws at most 140 drops or flakes and a plain reflection. Medium 1,000 and High 2,400, with puddles and ripples. Drops are moved by the graphics card, one draw call.
- **Measured** (software renderer, 960x540, draw time against sunny): Low +2 to 7% within noise, Medium +12% in rain and snow. Processor work about 0.002 ms per frame. No extra textures.
- **Limits**: rain also falls under bridges, traffic cars have no wipers, no thunder or wind. The performance test always runs in the sun. Not tested on a real 8 GB laptop or phone.

## Traffic AI (2026-12-25)

- **Limits**: Low 4 cars, Medium 6 (were 12 and 16). High keeps 22.
- **Road graph** (`lanes.ts`): built from the loaded road pieces, one-way streets respected. Roundabouts are recognised by shape.
- **Path** (`path.ts`): each car plans about 110 m of its own lane ahead, with curves through junctions. Inner lane before a left turn, kerb lane before a right turn. Bends and the speed limit set the speed.
- **Driving** (`traffic.ts`): intelligent driver model for the gap. Smaller roads give way, equal roads give way to the right, left turns wait for oncoming cars, the ring goes first. A standing car is passed where there is a second lane; otherwise the car waits.
- **Lights** (`signals.ts`, drawn by the roadside layer): 435 junctions and 1,200 approaches from 780 real OpenStreetMap lights. The timing is made up (18 s and 13 s of green). The autopilot stops at red, except in the performance test. The player is not fined.
- **Pool and detail**: slots, paths and buffers are reused. Beyond 130 m a car decides 8 times a second instead of about 30, and does not lean, steer or indicate.
- **Measured** in simulation, player standing, 5 min runs in central Baku, Narimanov and Ganja: 4 cars, 9 runs, no contact; 6 cars, 27 runs, no contact; 22 cars, 9 runs, 3 contacts, all beyond 130 m from the player. No red light run in any. About 0.03-0.06 ms per frame for 6 cars and 0.3 ms for 22 (Node on the build machine, not a laptop).
- **Limits of it**: no turn restrictions (not in the packs), no overtaking into the oncoming lane.

## Visual update

- Cars: four curved bodies (sports saloon for the player; saloon, hatchback, SUV and taxi in traffic). Windows and door lines are cut in the shader.
- Real car models (2026-12-24): the player drives an E60-shape 5-series; traffic is a VAZ 2107, a Veloster, a Q3 and a Q3 taxi. Converted by `tools/convert_car.py`, about 0.7 MB for all four, credits in `CREDITS.md`. Badges removed; design rights of the car makers are not cleared, which matters if the game is ever sold. If a traffic file fails to load, a built-in body is used.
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

## Highway challenge (2026-12-25)

Main menu: Highway Challenge. Ten challenges of five types on real motorway stretches from the packed OpenStreetMap roads.

| Type | Road | Length | Full points for |
|---|---|---|---|
| Distance | M1 Sumqayıt - Yaşma | 16.2 km | 13.5 km in 10 min |
| Distance | M2 around Gəncə | 30.7 km | 27 km in 20 min |
| Time | Heydər Əliyev prospekti (airport road) | 9.4 km | 6:25 |
| Time | M4 Bakı - Şamaxı | 9.2 km | 6:50 |
| Speed consistency | Zığ - Aeroport road | 9.35 km | holding 80 km/h |
| Speed consistency | Böyükşor - Pirşağı road | 9.6 km | holding 70 km/h |
| Safe driving | Baku ring road | 10.0 km | no mistakes |
| Safe driving | Pirşağı - Bilgəh road | 11.3 km | no mistakes |
| Endurance | M3 Masallı - Qırmızıkənd | 37.9 km | 8 checkpoints in time |
| Endurance | M1 Siyəzən - Xaçmaz | 52.7 km | 10 checkpoints in time |

- Modules in `src/highway/`: `challenges.ts` (data), `score.ts` (points, medals, coins), `attempt.ts` (one attempt), `records.ts` (saved results), `text.ts`. They know nothing about the game; `src/game/highwayRun.ts` connects them, `src/ui/Highway.tsx` shows them.
- Score, 0 to 1000: task up to 700 (safe driving 400) plus mistake-free driving up to 300 (600). Minor mistakes cost 20, major 80, three times that in the safe-driving challenge. Medals at 600, 800 and 950. While driving, the panel shows the highest score still possible.
- **Danger is never rewarded**: a collision, hitting a post, a red light, water, the wrong way, or more than 20 km/h over the limit ends the attempt with 0 points, no medal, no coins and no record. The times for full points follow from the speed limits and being faster adds nothing. Metres gained above the limit do not count towards distance.
- Coins: 60, 110 or 180 per km for bronze, silver, gold. Each medal is paid once; a better one pays the difference.
- Records: five best attempts per challenge in IndexedDB (`kv`, key `highway`), equal points ordered by time. On loading each score is worked out again from the saved measurements and dropped if it does not match.
- **Reproducible**: car, measurements and score advance in equal steps of 1/60 s at any frame rate, and the score is a function of those measurements only. Start point, hour, dry road, traffic seed and lights are fixed, and the car runs with standard tuning, no damage or fuel use. The same inputs give the same result to the last digit offline (`tests/highwayDrive.test.ts`). In the browser the traffic can still differ a little, because map pieces arrive at different times.
- Stretches were found with `tools/find_highways.ts` and tried with `tools/try_challenge.ts`. The tests drive all ten with the real map, physics and traffic.
- Found on the way: traffic changed lanes into the player on motorways, and cars from slip roads cut across the middle lane, because ramps in the data start on the main road's centre line. Both are fixed.
- Two whole challenges (Shamakhi road, 9.2 km; Quba road, 13.5 km) were also driven by the test driver in the real browser build: 1000 points each, no mistakes. All ten are driven offline: gold in eight, at least silver in the two steady-speed ones.

Limits: speed limits are the OpenStreetMap ones where given, otherwise by road class. Records are on this device only, and someone who edits browser storage by hand can still invent a consistent one.

## Driving school (2026-12-25)

Main menu: Driving School. Nine lessons, each driven by the player on the real streets with the ordinary traffic, lights and signs.

| Lesson | Where | Goals |
|---|---|---|
| Traffic signs | old quarter, 1.0 km | 2 STOP, 1 give way, finish |
| Traffic lights | Rəşid Behbudov St, 1.2 km | wait at one red, 5 lights, finish |
| Turning | residential streets, 1.0 km | 4 right, 2 left, finish |
| Parking, reverse parking | two real car parks | 3 painted bays each, the last between two cars |
| Lane discipline | Atatürk Avenue | keep the lane, change left and right, in a fixed order |
| Speed limits | 2.0 km | 4 stretches within a changing limit, finish |
| Intersections | centre, 1.3 km | 2 lights, 1 give way, 1 left, 2 right, finish |
| Safe driving | centre, 2.4 km | 1500 m without a mistake, 4 lights, finish; 80 points; harsh braking counts |

- Modules in `src/school/`: `lessons.ts` (goals), `courses.ts` (places), `examiner.ts` (rules on the road), `parking.ts` (rules in a bay), `marks.ts` (cost of a mistake), `session.ts` (one attempt), `progress.ts` (saved results), `text.ts`, `view.ts` (bay frame and finish banner, one draw call each). They know nothing about the game; `src/game/lessonRun.ts` connects them. A new lesson is an entry in `lessons.ts`, `courses.ts` and `text.ts`.
- Score: starts at 100. Minor mistake -5, major -15, critical -40 and the lesson ends (crash, red light, water). 70 points pass; stars at 70, 85 and 95.
- The lesson ends when all goals are reached, at the finish with goals missing, at a critical mistake, or at 0 points. The results screen shows score, stars, goals, every mistake with its cost, and advice for the three most expensive ones.
- Saved in IndexedDB (`kv`, key `school`): best score, stars, attempts, time and first pass per lesson. Damaged data is cleaned on loading.
- In a lesson there is no autopilot, map, fuel, wear, damage or coins, and the saved place of the free drive is not touched. Returning the car to the road (R) costs 15 points. After leaving the course the route is worked out again.
- The first light of the lights lesson always turns red: the common clock of all lights is moved on while the car is 30 to 80 m away.
- Found on the way: painted bays in car parks opened away from the lane; they now open towards it.
- Courses were found by driving random real routes offline (`tools/find_courses.ts`, `tools/find_bays.ts`). `tests/school.test.ts` drives all nine with the real map, physics, lights and traffic, and also drives badly to check that the mistakes are noticed.

Limits: STOP and give-way signs stand where OpenStreetMap has them, or where the game puts them at minor roads. Give way is judged from the paths of nearby cars; since traffic is cautious, that mistake is rare. The rules follow common driving-test practice and are not an official exam.

## Day and night cycle (2026-12-25)

`src/world/daytime.ts` holds the clock, the sun and the colours; it is pure except for the shared uniforms.

| Phase | From | Button goes to | Lamps |
|---|---|---|---|
| Sunrise | 05:24 | 06:36 | on, going out |
| Morning | 07:36 | 09:00 | off |
| Afternoon | 12:00 | 14:30 | off |
| Sunset | 17:42 | 18:45 | coming on |
| Night | 20:00 | 23:00 | on |

- **Clock**: counts real elapsed time, not the physics step (which is capped at 0.1 s). Measured in the browser: 9 FPS and 2.6 FPS both within 0.3% of the right speed. It stands while paused and during the performance test. The hour is saved.
- **Settings** (menu and pause): five phase buttons, a slider for the exact hour, and the length of a day: stopped, 12 min, 24 min (default), 1 h, 24 h. N or the moon button goes to the next phase. Old settings are translated; players who had a fixed time keep a fixed time.
- **Sun**: real path for 40.4 N on a spring day: up in the east 06:15, 58 degrees in the south at 12:42, down in the west 19:10. The date does not change. The moon is opposite. One directional light plays both and changes over in twilight, when it gives no light.
- **Lamps**: street lamps, signs and windows come on at dusk before it is dark, windows one after another. Headlights of the player follow the daylight until H is pressed; traffic lights up at the same time.
- **Shadows**: none in real time on Low. Building shadows on the ground are baked twice, falling east and falling west, and faded between; the second set costs 16 KB per map square and no draw call. They do not turn or grow with the sun. Medium and High keep their one small shadow map around the car, which follows the sun.
- **Cost**: two lights in every phase. Low in the centre: 70 draw calls by day, 77 with lamps, the same triangles. High 120-122 and 134-136.
- **Tests**: `tests/daytime.test.ts` (10): frame rates 3 to 144 and irregular frames, sun path, no jump in any colour through the day, lamps, shadows, old settings. Browser (3): settings, real-time speed, and all five phases on Low (brightness of the picture and of the road, lamps, budget).

## Roadside infrastructure (2026-12-25)

Signs, speed limits, direction boards, traffic lights, crossings, lamps, markings, roundabouts, parking, barriers and roadside objects. `tools/gis/infra.py` makes 1,263 tiles of 8 km (1.9 MB in all, up to 54 KB each, loaded with the map) from the Overture/OpenStreetMap release and the game's own road graph. No road is added or moved.

**What is mapped and what is made up.** Every object carries a `real` bit. `src/world/infraIndex.ts` holds the counts.

| Object | Mapped in the source | Made up by rule from the real road graph |
|---|---|---|
| Traffic lights | which junctions have them (435) and 542 of the posts | the other 605 posts, mast arms, timing |
| Crossings | 3,389 | about 4,370: at mapped lights without one, and at town junctions with none within 220 m |
| Street lamps | 573 | every 32 m on town streets, as before, where none is mapped within 26 m |
| Road signs | position of 737 (give way, stop, speed limits that the source states) | about 90,000: give way, priority, one-way, no entry, crossing, roundabout, bends, lights ahead, parking |
| Speed limits | value, where the source has one | value from the road class elsewhere; position is always a rule: where the limit changes |
| Direction boards | street and town names, distances over the real graph | position and choice of lines (2,700); 5,000 settlement name boards at the mapped boundary |
| Roundabouts | 551 mapped one-way loops; islands fill the 477 with a free middle | kerb, chevrons, entry lines |
| Parking | 3,035 mapped areas | the bays painted in them |
| Bus stops, gates, lift gates, pylons, benches, bins, fountains, toll booths | all | shelter shape; gates are always open |
| Walls, fences, hedges, guard rails | 7,345 lines | 2,790 km of guard rail: medians of fast roads and edges with a drop of over 5 m |
| Lane arrows | - | all, from the real exits of the junction |

Coverage: the rules run over the whole country, but the source is far richer in Baku and Sumqayit (644 of the light points, 3,519 of the crossing points and 441 of the lamps are there). Regional towns have few mapped lights, so they show few.

- **Alignment**: posts stand right of the driver's lanes, off every carriageway; a mapped post that falls on the game's wider road steps aside to the kerb. Stop and give-way lines move back until they are clear of other roads. Objects without a free spot are dropped (about 5,300 of 85,000).
- **Drawing** (`src/world/infraView.ts`): all posts are one batched mesh with near and far shapes, a drawing distance per kind and culling per object: 1 draw call, plus 1 for direction boards. Markings are part of the road mesh, rails and walls of the concrete mesh, both simpler on the far map level. Street lamps moved into the batch, which saves one call per map square.
- **Budget**, heaviest of 12 directions at four busy Baku places, software renderer: High 299k triangles / 142 calls, Low 220k / 101. Choosing which objects to draw takes 0.3-0.5 ms.
- **Collision**: one to four line segments per solid object in the existing 25 m grid. Signs, bollards and bins fall over instead.
- **Lights**: stops, phases and clock are those of the traffic (`src/traffic/signals.ts`), so the picture and the cars always agree. 549 stops were moved back to before a crossing or clear of another road. The old separate light drawing (`lightView.ts`) is gone; posts, lenses and lines come from here.
- **Tests** (`tests/infra.test.ts`, 18): positions against points taken directly from the source (`tests/fixtures/infra-source.json`), distance to the road edge, side, heading, one-way direction, crossing width, limits, roundabouts, board distances against routes, light phases, budgets, mesh orientation, collision. Four browser tests.

Limits: timings, lane arrows and most signs are not the real ones.  Objects on bridges are left out. Pylons have no wires.

## Navigation (2026-12-25)

Everything runs in a worker on the game's own road graph (`public/data/nav-*.bin`); no outside service is called, and a browser test checks that.

- **Search** (`src/nav/search.ts`): cities, 68 districts, towns, villages, streets with their town, start places. Works with or without Azerbaijani letters and with English spellings (Ganja, Gabala, Guba, Shamakhi). A district leads to its centre, lists its main places and is outlined on the map. A town can be added to a street: "nizami gəncə".
- **District data**: `tools/gis/regions.py` makes `regions.json` (150 KB, 61 KB packed) from the same Overture release. The source has no outline for Baku's districts except Qaradağ; that land counts as Baku.
- **Routes** (`src/nav/graph.ts`): fastest way, one-way streets respected. If the nearest road is cut off from the network, the nearest connected one is used and the map says how far it is. Turning round at the start costs 25 s, so the route prefers the way the car faces.
- **Time**: from the speed limit and class of every road, added up along the route. No traffic or lights.
- **Directions** (`src/nav/say.ts`): turn, slight and sharp turn, keep side, exit, join, roundabout exit number, U-turn, side of the destination. Silent where the road only bends. Roundabouts are recognised by shape (small one-way circle), because the source does not mark them; 497 found.
- **New route**: 35 m off the route, or 2.5 s of driving back along it.
- **Minimap**: driven part grey, rest red, next three manoeuvres as dots, destination pin kept at the edge.

| km, minutes | Bakı | Gəncə | Qəbələ | Quba | Şamaxı |
|---|---:|---:|---:|---:|---:|
| Bakı | | 355, 277 | 211, 175 | 173, 136 | 122, 98 |
| Gəncə | 358, 280 | | 163, 162 | 482, 389 | 229, 187 |
| Qəbələ | 210, 176 | 163, 160 | | 344, 281 | 91, 80 |
| Quba | 172, 140 | 480, 385 | 343, 279 | | 253, 202 |
| Şamaxı | 121, 99 | 228, 186 | 91, 80 | 254, 204 | |

All 20 were checked edge by edge: each road starts where the last one ends, none is driven against a one-way sign. They were calculated, not driven from end to end.

Limits: Nakhchivan is not joined to the rest by road in this data, and the game says so. Outside Baku and Sumqayıt the graph has no service roads or tracks. Turn bans are not in the extract. Many village streets have no name in the source. No spoken directions.

## Vehicle controls (2026-12-25)

| Key | Action | Key | Action |
| --- | --- | --- | --- |
| W S A D, arrows | gas, brake or reverse, steering | H, I | headlights, high beams |
| Space | handbrake | L, K, J | indicator left, right, hazard lights |
| Z | automatic or manual gearbox | V | wipers: off, slow, fast |
| Q, F | gear down, up (manual) | B | horn (was H) |
| X | neutral | C, R, M, N, T, E, G, P or F3, Esc | as before |

- Code: `src/game/bindings.ts` (actions, keys), `src/vehicle/signals.ts` (state and timing of lamps and wipers), `src/vehicle/lamps.ts` (drawing), gearbox in `src/vehicle/physics.ts`, `src/ui/Dash.tsx`, `src/ui/ControlSettings.tsx`.
- Keys: two per action, changed in the menu or pause screen, saved in `prefs`. A key used elsewhere swaps places. Esc, Tab, Enter, Ctrl, Alt and browser keys cannot be used. Any number of keys can be held; some cheap keyboards block certain combinations in hardware.
- Automatic: six gears, kickdown, no loss in the power band, so the garage figures are unchanged. Manual: rev limiter, weak pull in too high a gear, 0.18 s per shift, engine braking; harmful shifts are refused; the brake never reverses, R is a gear. The autopilot and the performance test always use the automatic.
- Neutral: no drive, coasts further, rolls on slopes.
- Headlights follow the daylight until H is pressed, and again after dusk or dawn. By day the lamps are visible but do not light the road. High beams reach about 170 m instead of 62 m.
- Indicators go off after the corner. Brake lamps are off while S reverses; reversing lamps are on.
- Wipers move on the windscreen and in the driver's view. There is no rain in the game yet, so they have nothing to clear.
- Phones: the same row holds the switches, with horn, N and, in manual, minus and plus.
- Cost: one draw call while a lamp burns, two while the wipers move.

## Vehicle upgrades (ADS Update 04, 2026-12-25)

Garage, Upgrades tab. Five parts, four levels each, per car. Code: `src/vehicle/upgrades.ts` (effects, prices, saving, measuring), `src/ui/Upgrades.tsx`.

| Part | In the physics, per level | E60, stock to level 4 |
| --- | --- | --- |
| Engine | acceleration +6%, top speed +1.5% | 0-100 in 5.0 s to 3.9 s, 157 to 169 km/h |
| Brakes | braking +6% | 100-0 in 31.6 m to 25.9 m |
| Tires | grip +4%, braking +1.5%, a little off road | cornering 1.00 g to 1.16 g |
| Handling | steering answers 15% quicker, 2% more lock | turn-in 0.26 s to 0.15 s (rounded) |
| Suspension | less lean and dive, smaller bounce, holds crests and side slopes, slides end sooner | lean 2.6 to 1.2 degrees, slide over in 0.88 s to 0.70 s |

- A stock car drives as before. Engine power is not limited by tyre grip in this physics, so tyres do not change 0-100.
- The preview is a test drive of the real `Car` on a flat track (about 1 ms, cached), not a formula. The Specifications tab uses the same figures.
- Coins: 1500 at the start, 100 per km driven by hand on a road, 50% extra on reaching a destination. The autopilot and the performance test earn nothing. A full set costs about 13,600 (LADA) to 25,300 (LFA) coins, so 100 to 260 km. There is no real money anywhere.
- Buying asks first. Coins and levels are one IndexedDB record (`career`), so a purchase is saved whole. Damaged data is repaired. Coins from driving are saved every 5 s and on arrival.
- It is browser storage: a player can edit it, and clearing site data resets it.
- Rendering is unchanged: no new meshes, textures or draw calls.
- Tests: `tests/upgrades.test.ts` checks every level on all 18 cars; `e2e/game.spec.ts` buys each part and measures the change on a Baku street in Free Drive.

## Vehicle garage (ADS Update 01, 2026-12-24)

Replaces the earlier car choice screen.

| Requirement | Where |
|---|---|
| Registry: id, name, category, top speed, 0-100, mass, tank or battery, handling, model | `src/vehicle/registry.ts`, one entry per vehicle |
| Category filters, specification panel, selected mark, Select, Select and drive, main menu | `src/ui/Garage.tsx` |
| Dark showroom with a turntable | `src/game/showroom.ts`, drawn with the game's own renderer, no second WebGL context |
| Vehicle loading screen | `VehicleLoading` in `src/ui/Garage.tsx`, stays until the streets are ready, can be cancelled |

- Eighteen vehicles: 5 sedans, 3 SUVs, 1 hatchback, 7 sports, 2 off-road. One off-road car (Şahdağ 4x4, an invented name) is generated in code.
- Looking at a car does not change the player's car. Select, or Select and drive, does, and the choice is kept between visits.
- Handling is real: engine, top speed, brakes, grip, steering lock and off-road ability go into the physics. The BMW E60 is the reference. All brakes are 14% stronger since the driving update.
- Top speed and 0-100 are what the car does **in this game**, and unit tests compare them with the physics. The old screen showed a figure the cars never reached (198 km/h for the E60, then really 157).
- Mass and tank or battery size are approximate figures from public car databases, which disagree by version. They are shown only: mass does not change the driving, and there is no fuel use yet.
- Memory: only the player's car, the previewed car and the traffic meshes are held. Others are freed on leaving them.
- A car is offered only after a check that its file exists. If it still fails to load, it is marked not available and the previous car stays. If the player's own car fails at start, a car that did load is used.
- Hyundai Elantra and Changan UNI-Z are missing: no freely downloadable model was found without a Sketchfab login.

## Vehicle damage (2026-12-25)

Replaces the three-part condition (body, engine, suspension) that came with fuel. Rules in `src/vehicle/service.ts`, drawing in `src/vehicle/dents.ts`.

| Zone | Hurt by | What it costs, when wrecked | Full repair, E60 |
| --- | --- | --- | --- |
| Front | hits from ahead | engine -40%, top speed -25% | 700 coins |
| Rear | hits from behind | grip -5%, braking -5% | 400 |
| Left, right | hits from that side | the car pulls to that side, up to 10% of full lock | 350 each |
| Wheels | side hits and hard landings | grip -18%, braking -14%, steering lock -12%, a slight pull | 400 |

- Uses the collisions the physics already had (three circles against walls and cars). A knock under 11 km/h leaves no mark; above that damage grows with the square of the closing speed. A head-on hit at 50 km/h costs 31% of the front, at about 82 km/h all of it. A corner hit is split between two zones by its angle. Hitting another car counts for 75% of the speed, because it gives way.
- A wrecked car always drives. The autopilot held its route within 3.5 m with four zones wrecked.
- Drawn from four numbers in the car's own shaders: crushed nose and tail, pushed-in doors, crumpled metal, scratches, star cracks in the glass, a dead left headlamp, and lamps that move in with the body. The plates hang loose, bent wheels lean and wobble. No soft body, extra mesh, texture or draw call. The same damage always looks the same; the exact point of impact is not modelled. The shadow keeps the undamaged shape. On the Şahdağ, whose windows are painted on the body, glass does not crack.
- Shown in the garage too. The indicator by the speedometer is the car from above, each zone white, yellow (under 85%) or red (under 50%).
- Saved in `service` with the next frame after a hit. Saves made before zones are converted: body and engine become the front, suspension the wheels. The performance test takes no damage.
- Cost: draw calls, triangles, geometries and textures are the same for a whole and a damaged car; frame time in software rendering showed no difference (109 and 108 ms). Not measured on a real 8 GB laptop.
- Tests drive the real physics into walls, corners, a parked car and one hitting from behind, touch a slower car, scrape along a wall, push against it, and drop from a height.

## Fuel and repair (2026-12-25)

**Fuel** (`src/vehicle/service.ts`)
- Tank or battery size comes from the car registry. Use per hour = idle need of the engine + work done (mass, engine pull, top speed, speed, throttle) / efficiency. A steady 70 km/h gives 4 to 22 L per 100 km depending on the car, unit-tested. The game burns it 5 times faster (`PACE`), otherwise nobody would ever need a station.
- Below 15% the gauge turns yellow and a notice appears once. G or the gauge sets a route to the nearest station. An empty car stops; fuel can be brought for 100 coins, or for whatever is left.
- Prices follow the pump at 10 coins for a manat: AI-92 1.15 and AI-95 1.60 manat per litre, as listed by Azerbaijani price pages for 2026 (not checked against the Tariff Council decision). Charging at 4 coins per kWh is made up. All stations also charge electric cars, a game rule.

**Condition**: see Vehicle damage.

**Coins**: the same purse as upgrades. Driving earns 100 per km; the E60 burns about 7 to 16 coins of fuel per km. A tuned engine burns more, worn parts take away from the tuned figures.

**Stations** (`src/world/stationData.ts`, `tools/place_stations.ts`)
- 134 real filling stations of Azpetrol and LUKOIL, from the chains' own station finders (AllThePlaces via Overture Maps). Entries typed in by users were left out. Of 168 listed, 34 had no free level spot within 150 m of a road on our map. The rest were moved by 53 m in the middle case, 146 m at most.
- 30 filling and all 79 repair stations are made up, where a town or start point had none. The panel says so and the map shows them hollow.
- SOCAR is missing: its stations are not in the chain lists.
- One instanced mesh per kind, one 512 x 256 sign picture, paving only on the nearest map level: 1 to 3 draw calls and about 1,000 triangles in view. High at the Heydar Aliyev Center workshop, one of the heaviest views, was measured at 303k and 324k triangles depending on traffic, over the 300k budget; the station is about 1k of that.

**Saved** in IndexedDB (`service`: fuel and wear per car; coins stay in `career`): every 5 s while driving, on pause, on leaving the page and after each payment. The performance test uses no fuel and takes no damage.

## Number plates (ADS Update 03, 2026-12-24)

A Plate tab in the garage: region from a list, two letters, three digits, with a live picture. The player's car shows it front and rear, in the garage and while driving.

- **Format and look** follow the state standard AZS 599 (azstand.gov.az, PDF, figures 5 and 18): 520 x 110 mm, border 4.5 mm, flag 42 x 21 mm, radio tag with AZ, characters 45 x 77 mm. The PDF there carries a "draft" watermark. The figure of the alphabet has no I, Q or W, so the form refuses them.
- **Region codes**: 73, copied from the State Traffic Police list (dyp.gov.az, "Nömrə nişanlarının kodları"). Codes missing from that list are left out: 13 is unused there, and 77 and 99 appear only on unofficial sites. The list still says Dəvəçi and Xanlar for 17 and 25; the game shows Şabran and Göygöl with the old name in brackets. File: `src/vehicle/regions.ts`.
- **Own choices**: number 000 is refused, and every car starts with 10-AZ-001. The three-digit region codes in the standard are not offered, because no official list of them was found.
- **Check**: only a complete, valid number reaches the car and IndexedDB (`looks`, per car). Looks saved before this update get the default number. Restore default keeps the number.
- **Cost**: one 512 x 128 texture per customised car, drawn only when the number changes; two small meshes sharing one shape and material. Characters are drawn from strokes in `src/vehicle/plate.ts`, so there is no font or image to download.
- **Placement**: height, distance and lean measured on each mesh. Before, some plates hung up to 14 cm away from the body (BMW rear, Veloster front).
- **Night**: the player's plate is lit, so it stays readable.
- **All 18 cars** were looked at front and rear. The R34 mesh has its own empty white panel below the plate.
- Whole game with the update: Low 123k triangles / 66 draw calls, High 195k / 104.
- Traffic keeps its simple unreadable plates.

## Fixed: car leaning off the road, trembling shadow (2026-12-24)

- The cross slope of the road tilted the car the wrong way, and weight transfer tilted the wheels with the body: in a bend one wheel rose up to 12 cm and another sank 8 cm. Now the wheels follow the road (`pitch`, `roll`) and only the body leans (`dive`, `lean`). Speed, steering and grip are unchanged.
- The sun's shadow area moved in 1 m steps, so the edge of the car's shadow crawled. It is now locked to the car.
- The shadow had holes and no wheels, because only the open body shell cast it. A light closed body with wheels casts it now (`caster` in `src/vehicle/carModel.ts`).

## Vehicle customization (ADS Update 02, 2026-12-24)

An Appearance tab in the garage panel. Every change is drawn on the 3D car at once.

| Option | How it works |
|---|---|
| Paint: 11 presets and a colour picker | Paint material colour |
| Wheels: original, 5-spoke, multi-spoke, aero, steel | Four shapes generated once in code and shared; no download |
| Rim colour (7), headlights (5), interior (6) | Shader values on one material per car. The converter gave each source material its own colour, so rims, lamps and glass are recognised by colour when the file is read |
| Window tint, 0-100% | The glass is really transparent now. Behind it is a simple cabin (seats, dashboard, wheel) sized to each car's windows, because the converted models have none. At 100% the cabin is not drawn |

- All cars support every option. Lists and checks: `src/vehicle/customization.ts` (a new colour or lamp is one line). Panel: `src/ui/Customize.tsx`. Model: `CarModel.apply` in `src/vehicle/carModel.ts`.
- Saved by itself in IndexedDB (`kv` store, key `looks`), separately for each car, 0.25 s after the last change and on leaving the page. Damaged or old values fall back one by one. A colour chosen before this update is carried over. Restore default resets one car.
- Default glass is now half tinted; before, all glass was solid black.
- Cost of the see-through glass: 2 draw calls and about 6,000 triangles, for the player's car only (measured on the BMW E60: Low 111k triangles / 64 calls at the start point, High 200k / 98, traffic hidden). No textures were added; window and lining meshes share the vertex data of the car.
- Headlights change how the lamps look. The beam on the road at night does not take the lamp colour.
- Brake parts fixed to the body are no longer drawn on the player's car: they stuck out of the turned front wheel of the Audi Q3.

Also fixed: the "Network interrupted" notice could stay for good if the car was moved away from an area that had failed to load.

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
- Hills: terrain near the car is smoothed to 7.8 m, roads follow it with a centre line and rows at most 24 m apart, closer where the ground bends, and the body never sits lower than the road under its middle. Measured on the drawn wheels in three autopilot drives (1.6 km, pitch up to 6 degrees, side slope up to 19): between 0.4 cm below and 2.4 cm above the road, 11,204 samples.
- Drifting: handbrake in a turn, then hold the throttle. Tyre smoke and skid marks, one draw call each (`src/world/effects.ts`).
- Water: the sea and the lakes are not drivable; the car returns to the last piece of road.
- Time of day: see "Day and night cycle".
- Traffic (`src/traffic/fleet.ts`): 12, 16 or 22 cars by quality instead of 4-6, drawn with instanced meshes and a light version beyond 55 m. Six kinds, taxis included. They yield at crossings and stop for the player.
- Cars: ten more models. A dark inner body (`tools/fill_car.py`) closes gaps in converted meshes.
- Baku: Maiden Tower, Olympic Stadium and Crystal Hall have their own simple shapes; eight more start places. The roads and buildings of the whole city were already in the data.
- Ground mesh: flat ground uses large blocks and curved ground small ones; a test checks for cracks and for the distance to the driving surface.
- Measured in software rendering at 960x540, old version against new, Low: frame time 100/154/120/138 ms before and 109/123/117/145 ms after (Boulevard, Flame Towers, Heydar Aliyev Center, Ganjlik), so about equal with 12 cars instead of 4. Script time per frame 1.2-1.4 ms before, 1.4-1.9 ms after. Triangles on Low 125k-189k, 74-88 draw calls. With the garage update merged in, High at Flame Towers is 337k triangles and 129 draw calls, above the 300k budget. These are not hardware frame rates.
- Drawing order: buildings first, sky last, so hidden surfaces are not shaded.

## Known limits

- Only about 4% of buildings have a known height or floor count. The rest are estimated from footprint, land use and distance to the centre, so ordinary skylines are plausible, not exact.
- Facades and shop signs are generic. Flame Towers, Heydar Aliyev Center, TV Tower, Maiden Tower, Olympic Stadium and Crystal Hall have simple dedicated shapes; other landmarks are plain extrusions.
- Tunnels and underpasses run at ground level. Bridges are raised only where they cross another road or railway.
- 39,618 footprints (1.7%) that overlapped a main road were removed.
- Lane counts and widths follow road class, because the source has none.
- Texture memory is an estimate; browsers do not report it.
- A service worker needs a normal HTTPS host. Sandboxed hosts refuse it, and packs are then cached in IndexedDB only.

## Next

1. Performance test on a real 8 GB ThinkPad, then tune the Low profile.
2. Underpasses with real depth.
3. More dedicated landmarks (Government House, Crescent City).
