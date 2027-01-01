import * as THREE from 'three';
import { PROFILES, SOFT, type Profile, type ProfileId } from '../core/config';
import { CHUNK, laneOffset, roadWidth, toWorld } from '../core/geo';
import { tr } from '../core/i18n';
import { kvGet, kvSet } from '../core/idb';
import { getBytes } from '../core/net';
import { audio, cues, dance, hornOf, hush, slot, struck } from '../audio/play';
import { useStore, type Bench, type JobToast, type Toast } from '../core/store';
import { Nav } from '../nav/client';
import type { Route } from '../nav/graph';
import { FAR_KINDS, KINDS } from '../traffic/fleet';
import { Traffic } from '../traffic/traffic';
import type { Hit } from '../world/ground';
import { CarModel, hasCar, keepCars, loadCars } from '../vehicle/carModel';
import { type Look, lookOf } from '../vehicle/customization';
import { type Vehicle, VEHICLES, vehicleOf } from '../vehicle/registry';
import { ARRIVAL, levelsOf, PER_KM, STOCK, tuned } from '../vehicle/upgrades';
import { PlayerLamps, Wipers } from '../vehicle/lamps';
import { Car } from '../vehicle/physics';
import { Signals } from '../vehicle/signals';
import { PACE, TRIP_PACE, quote, burn, condition, hurt, land, LOW, pour, PRICE, repair, RESCUE, rescue, stateOf, worn } from '../vehicle/service';
import { Materials } from '../world/materials';
import { LandmarkView } from '../world/landmarkView';
import { Foot } from '../foot/foot';
import { type Parked, without } from '../foot/yard';
import { People } from '../world/people';
import { advance, crowd, ENV, FOG, glide, HOUR, light, lampsOn, PHASES, phaseOf, setHour } from '../world/daytime';
import { Drops, Screen } from '../world/drops';
import { Effects, type Wake } from '../world/effects';
import { Weather, WEATHERS } from '../world/weather';
import { AROUND, loadSurfaces, MIRROR, seen, SURF } from '../world/pbr';
import { RoadMirror, Surround } from './mirrors';
import { Post } from './post';
import { Ladder, type Tier, TIERS } from './tiers';
import { Far, gunzip, type Manifest } from '../world/pack';
import { FarTerrain, sky, water } from '../world/scenery';
import { inService, nearestStation, onPad, type Station } from '../world/stations';
import { InfillView, standing } from '../world/infillView';
import { InfraView } from '../world/infraView';
import { KINDS as THINGS, PROP, signalBits } from '../world/infra';
import { REACH } from '../world/nightLights';
import { light as signalLight } from '../traffic/signals';
import { StationView } from '../world/stationView';
import { TargetView } from '../world/targetView';
import { Streamer } from '../world/streamer';
import { Sound } from './audio';
import { Follower } from './autopilot';
import { type Action, DRIVING } from './bindings';
import { Input } from './input';
import { LessonRun } from './lessonRun';
import { HighwayRun } from './highwayRun';
import { type ChallengeId, challengeOf } from '../highway/challenges';
import { type LessonId, lessonOf } from '../school/lessons';
import { GOALS, type Journal } from './journal';
import { type Fail, finish, inBay, knock, type Mission, missionOf, newRun, parked, type Run, step, type Stop } from './missions';
import { PLACES } from './places';
import { dropJob, JobRun, runFor } from './jobRun';
import { shelve, TripRun } from './tripRun';
import { type Done, type Job, siteOf } from '../jobs/jobs';
import { fuelFor, HERE, pointOf, type Trip, type TripResult } from '../trip/trip';
import type { CityId } from '../trip/cities';
import { felt, fullRatio, Sharpness } from './sharpness';
import { Showroom, type Stage } from './showroom';
import { LEEWAY } from '../police/law';
import { Police } from '../police/police';
import { RadarView } from '../police/radarView';

const TRAFFIC_CARS = [...FAR_KINDS, ...KINDS];   // stay loaded while traffic exists

THREE.ShaderChunk.fog_fragment = '#ifdef USE_FOG\nfloat fogFactor=1.-exp(-fogDensity*vFogDepth);gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,fogFactor);\n#endif';
/** The look of the picture: film curve, then a little more colour, deeper shade, cool shadows and warm lights. A few operations per pixel, no extra pass. */
// haze that is there from the first metres and thickens with the distance, but never hides the skyline: a light mist over the usual fog
THREE.ShaderChunk.fog_fragment = THREE.ShaderChunk.fog_fragment.replace('float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );', 'float fogFactor=1.-exp(-fogDensity*fogDensity*vFogDepth*vFogDepth);fogFactor=max(fogFactor,mix(.42*(1.-exp(-.0028*max(vFogDepth-8.,0.))),1.,fogFactor));');
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(/vec3 CustomToneMapping\(\s*vec3 color\s*\)\s*\{\s*return color;\s*\}/, 'vec3 CustomToneMapping(vec3 color){color=ACESFilmicToneMapping(color);float l=dot(color,vec3(.2126,.7152,.0722));color=max(mix(vec3(l),color,1.07),0.);vec3 s=sqrt(color);s=mix(s,s*s*(3.-2.*s),.15);color=s*s*mix(vec3(.95,1.,1.09),vec3(1.025,1.,.96),smoothstep(.02,.5,l));return color;}');
/** Where the car stands, and where the player is if not in it. */
export interface Save { x: number; z: number; yaw: number; out?: { x: number; z: number; yaw: number } }
export const BASE = new URL('data/', document.baseURI).href;
const set = (p: Parameters<ReturnType<typeof useStore.getState>['set']>[0]) => useStore.getState().set(p);

export class Game {
  post: Post; ladder: Ladder; mirror = new RoadMirror(); surround = new Surround(); private shot = 0; private roadUp = new THREE.Vector3(0, 1, 0); private roadAt = new THREE.Vector3();
  canvas = document.createElement('canvas'); renderer: THREE.WebGLRenderer; scene = new THREE.Scene(); cam: THREE.PerspectiveCamera; P: Profile; mats: Materials; stream: Streamer; far: Far; farT: FarTerrain; water: ReturnType<typeof water>; sun: THREE.DirectionalLight;
  /** the player outside the car, and everything that goes with it */ foot!: Foot;
  /** Where the player is: in the car, or on foot. The world is built around this. */ get me(): { x: number; y: number; z: number; yaw: number; vx: number; vz: number } { return this.foot?.out ? this.foot.w : this.car.s; }
  car: Car; model: CarModel; traffic: Traffic; input: Input; sound = new Sound(); /** the movements of the figure with their sounds */ readonly dance = dance; nav: Nav;
  route: Route | null = null; follow: Follower | null = null; dest: { x: number; z: number; name: string } | null = null; origin = { x: 0, z: 0 };
  private before: Save | null = null; private raf = 0; private last = 0; private sharp = new Sharpness(); private fresh = true; private frames = new Float32Array(240); private fi = 0; private fn = 0; private camMode = 0; private camP = new THREE.Vector3(); private camYaw = 0; /** due at once: the first frame already shows the saved hour and damage */ private hudT = 1; private perfT = 0; private saveT = 0; private adaptT = 0; private saveOn = false; private reroute = 0; private rerouting = false; private astray = 0; private dead = false; pendingSpawn: { x: number; z: number; yaw: number | null; min: number; lane?: boolean; out?: Save['out'] } | null = null; private menuT = 0; private lastRoad = { street: '', limit: 0 }; benchS: { t: number; f: number[]; js: number[]; calls: number; tris: number; heap: number; built: number; km: number; n: number; dur: number } | null = null; private sky!: THREE.Mesh; people!: People; marks!: LandmarkView; private lift = 0.09; private camK = 1; private newSize = false; private hemi: THREE.HemisphereLight; private fx = new Effects(); hour = 9; private shownHour = -1; weather = new Weather(); private shownSky = [0, 0]; private haze0 = 0; private drops: Drops; private screen: Screen; /** hour the clock is hurrying to */ private goal: number | null = null; private seenAt = -1; signals = new Signals(); private lamps: PlayerLamps; /** the blades as the driver sees them */ private inside: Wipers; private cabin = new THREE.Group(); private neutralT = 0; private toastT = 0; /** the garage, only while it or the loading screen is open */ room: Showroom | null = null; /** part of the screen, in CSS pixels, that no garage panel covers */ stage: Stage | null = null; private roomN = 0; private wanted: Vehicle['model'] | null = null; private carRef: Vehicle['model'];

  static async load(car: string) { // shared by all profiles, small
    const cars = loadCars(import.meta.env.BASE_URL, [vehicleOf(car).model]), man = JSON.parse(new TextDecoder().decode(await getBytes(BASE + 'manifest.json'))) as Manifest; if (man.fmt !== 1) throw new Error('data format ' + man.fmt);
    const far = await gunzip(await getBytes(`${BASE}far.bin?v=${man.version}`)); await cars; return { man, far };
  }
  constructor(private host: HTMLElement, public data: { man: Manifest; far: Uint8Array }, id: ProfileId) {
    const P = (this.P = PROFILES[id]); this.canvas.id = 'view'; this.canvas.tabIndex = -1; host.prepend(this.canvas);
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: P.antialias, powerPreference: 'high-performance', alpha: false, stencil: false }); const R = this.renderer; R.info.autoReset = false; R.localClippingEnabled = true; /* for the car doors */ R.toneMapping = THREE.CustomToneMapping; R.toneMappingExposure = 1.02; R.shadowMap.enabled = P.shadows > 0; R.shadowMap.type = P.id === 'low' ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap; R.shadowMap.autoUpdate = false;
    this.cam = new THREE.PerspectiveCamera(62, 16 / 9, 0.45, P.farPlane); this.scene.fog = new THREE.FogExp2(0, P.id === 'low' ? 0.00058 : P.id === 'medium' ? 0.0004 : 0.00027);
    this.scene.fog.color = FOG; this.haze0 = (this.scene.fog as THREE.FogExp2).density; this.hemi = new THREE.HemisphereLight(); this.sun = new THREE.DirectionalLight(); this.scene.add(this.hemi, this.sun, this.sun.target); for (const l of [this.hemi, this.sun]) { l.layers.enable(MIRROR); l.layers.enable(AROUND); } this.post = new Post(P.samples); this.ladder = new Ladder(P.tier); { const gl = R.getContext(), e = gl.getExtension('WEBGL_debug_renderer_info'); if (SOFT.test(String(gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER)).toLowerCase())) this.ladder.at = 0; } void loadSurfaces(import.meta.env.BASE_URL + 'data/', P.id === 'high' ? P.aniso : 4);
    if (P.shadows) { this.sun.castShadow = true; this.sun.shadow.mapSize.set(P.shadows, P.shadows); const c = this.sun.shadow.camera; c.left = c.bottom = -45; c.right = c.top = 45; c.near = 1; c.far = 220; this.sun.shadow.bias = -0.0008; this.sun.shadow.normalBias = 0.05; this.sun.shadow.radius = 2; }
    this.mats = new Materials(P); this.sky = sky(this.mats.clouds); this.far = new Far(data.far, data.man.far); this.farT = new FarTerrain(this.far, this.mats, P); this.water = water(this.mats.noise); this.mats.glow.uniforms.uFog.value = (this.scene.fog as THREE.FogExp2).density; seen(this.sky, true, true); seen(this.farT.mesh, false, true); seen(this.water.mesh, false, true); this.scene.add(this.fx.group, this.sky, this.farT.mesh, this.water.mesh);
    this.stream = new Streamer(BASE, data.man, data.far, this.far, this.mats, P); this.scene.add(this.stream.root); this.stations = new StationView(this.stream.ground, P.shadows > 0); this.scene.add(this.stations.group); this.infra = new InfraView(() => this.stream.slots.values(), this.renderer, P.id === 'low' ? 0.8 : 1); this.infra.onHit = () => { this.lesson?.post(); if (live()) this.bump(Math.max(1.2, Math.abs(this.car.speed) * 0.4)); if (!useStore.getState().mute) this.sound.hit(1.6); if (!this.benchS) struck(1.6, true); }; this.target = new TargetView(this.stream.ground); this.people = new People(this.stream.ground, P.people, { cast: P.shadows > 0, fine: P.id === 'low' ? 24 : P.id === 'medium' ? 32 : 45 }); this.scene.add(this.people.crowd!.group); this.people.crowd!.load(import.meta.env.BASE_URL); this.marks = new LandmarkView(this.stream.ground, this.mats.bld, P.view, P.shadows > 0, this.mats.towers()); this.scene.add(this.marks.group); this.rows = new InfillView(this.mats); this.scene.add(this.rows.group); this.scene.add(this.infra.group, this.target.group);
    this.car = new Car(this.stream.ground, (x, z) => { const g = this.stream.ground; if (this.lesson?.lot(x, z)) { this.lastRoad = { street: '', limit: 0 }; return 0; } if (this.stations.near.some((q) => onPad(q, x, z))) { this.lastRoad = { street: '', limit: 0 }; return 0; } if (!g.get(Math.floor(x / CHUNK), Math.floor(z / CHUNK))) return 0; const r = g.nearestRoad(x, z, 9, undefined, (r) => roadWidth(r.cls, r.oneway, r.link) / 2); this.lastRoad = r && r.dist < 4 ? { street: r.road.name, limit: r.road.speed } : { street: '', limit: 0 }; return r ? r.dist : 9; });
    const c0 = useStore.getState(), pick = vehicleOf(c0.car); this.carRef = pick.model; this.retune(); this.model = new CarModel(pick.model, { cast: P.shadows > 0, look: lookOf(c0.looks, pick) }); this.scene.add(seen(this.model.root)); this.traffic = new Traffic(this.stream.ground, { cast: P.shadows > 0, glow: this.mats.glow }); void loadCars(import.meta.env.BASE_URL, TRAFFIC_CARS); this.traffic.max = P.traffic; this.scene.add(this.traffic.group); let dirty = 0;
    // what follows from a new street is done one piece per frame: all at once it costs a slow processor several frames
    const after = [
      () => this.farT.update(this.me.x, this.me.z, (a, b) => this.stream.slots.has(a + ',' + b), true),
      () => this.rows.update(this.stream.slots.values(), this.me.x, this.me.z, TIERS[this.ladder.at].detail, true),
      () => this.marks.update(this.me.x, this.me.z, true),
      () => this.stations.refresh(this.me.x, this.me.z, (k) => this.stream.slots.get(k)?.lod),
      () => this.infra.update(this.me.x, this.me.z, 0, null, true),
      () => this.traffic.prepare(),
    ];
    this.stream.onChange = () => { clearTimeout(dirty); dirty = window.setTimeout(() => this.traffic.rebuild(!this.pendingSpawn), 120); if (this.pendingSpawn) { this.due.clear(); after.forEach((f) => f()); } else for (const f of after) this.due.add(f); };
    const live = () => useStore.getState().phase === 'driving' && !this.benchS && !this.pendingSpawn; this.car.onHit = (v, along, side) => { if (!live()) return; if (this.lesson) { this.lesson.hit(v, along); return; } if (hurt(this.own().c, v, along, side)) this.saveT = 9; this.bump(v); }; this.car.onLand = (v) => { if (live() && !this.lesson && land(this.own().c, v)) this.saveT = 9; };   // a dent is saved with the next frame
    this.stream.onNet = (ok) => set({ online: ok });
    this.nav = new Nav(BASE, data.man.version); this.nav.onStage = (n) => { set({ navStage: n }); const { x, z } = this.car.s; if (x < -32000 || x > 48000 || z < -32000 || z > 16000) this.nav.more(); }; this.nav.onError = (of) => { if (of === 'init') setTimeout(() => !this.dead && this.nav.init(), 5000); };
    this.input = new Input(this.canvas, (c) => this.action(c), () => { const q = useStore.getState(); return q.phase === 'driving' && !q.map; }, () => useStore.getState().binds);
    this.radars = new RadarView(this.stream.ground, P.shadows > 0); this.scene.add(this.radars.mesh); const law = (this.police = new Police(this.stream.ground, this.traffic)); this.traffic.onKnock = (a, x, z) => { if (this.lawful()) law.knock(this.car, a, x, z); };
    law.onFine = (c) => { this.fine(c.fine, { by: 'camera', c }); if (!useStore.getState().mute) this.sound.shutter(); }; law.onCaught = (b) => { this.fine(b.fine, { by: 'police', b }); set({ police: null, autopilot: false }); this.sound.siren(0); }; law.onAway = () => { this.toast('pAway'); set({ police: null }); this.sound.siren(0); };
    this.people.onHit = (_, v) => { const s = this.car.s; if (useStore.getState().phase !== 'driving' || this.benchS) return; s.vx *= 0.9; s.vz *= 0.9; if (!useStore.getState().mute) this.sound.hit(Math.min(6, 1.5 + v * 0.3)); if (this.lawful()) { this.bump(Math.min(4, v * 0.3)); law.person(v); } };
    this.foot = new Foot(this); this.people.onScare = (w) => this.foot.noticed(w);
    this.lamps = new PlayerLamps(this.mats.glow.uniforms.uH, this.mats.glow.uniforms.uFog); this.inside = new Wipers({ at: new THREE.Vector3(0, -0.36, -0.78), up: new THREE.Vector3(0, 0.88, 0.475).normalize(), len: 0.72 }, 1.1, 0.011); this.screen = new Screen(new THREE.Vector3(0, -0.36, -0.8), new THREE.Vector3(0, 0.88, 0.475).normalize(), 1.1, 0.619); this.drops = new Drops(P.drops, this.mats.glow.uniforms.uH); this.cabin.add(this.inside.group, this.screen.mesh); this.scene.add(this.cabin, this.drops.group);
    this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (!this.dead) set({ ctxLost: true }); }); this.canvas.addEventListener('webglcontextrestored', () => { set({ ctxLost: false }); this.infra.redo(); this.adaptT = 0; this.fn = this.fi = 0; });
    addEventListener('resize', this.resize); addEventListener('online', this.onOnline); document.addEventListener('visibilitychange', this.onVis); this.resize();
  }
  /** The player's car, its fuel and wear, and what is in the purse after the bill of a running pump. */
  private own() { const st = useStore.getState(), v = vehicleOf(st.car); return { g: st.svc, v, c: stateOf(st.svc, v), coins: st.career.coins - this.bill }; }
  infra: InfraView; rows: InfillView; stations: StationView; private pump = 0; private bill = 0; private warned = false; private stopped: Station | null = null; private tunedCar!: Vehicle;
  police!: Police; radars!: RadarView; private tickets = 0; private ticketT = 0;
  /** Where the rules of the road count: a real drive, not a lesson, a race or the performance test. */
  private lawful() { return useStore.getState().phase === 'driving' && !this.benchS && !this.lesson && !this.race && !this.pendingSpawn; }
  /** Nobody pays more than they have. */
  private fine(n: number, t: { by: 'camera'; c: Parameters<Police['onFine']>[0] } | { by: 'police'; b: Parameters<Police['onCaught']>[0] }) { const paid = Math.min(n, this.own().coins); if (paid > 0) this.spend(paid); set({ ticket: { ...t, n: ++this.tickets, paid } }); clearTimeout(this.ticketT); this.ticketT = window.setTimeout(() => set({ ticket: null }), t.by === 'police' ? 9000 : 5000); this.saveService(); }
  private spend(n: number) { const c = useStore.getState().career; set({ career: { ...c, coins: Math.max(0, c.coins - n) } }); this.owed = true; }
  private endPump() { this.pump = 0; const n = Math.ceil(this.bill - 1e-3); this.bill = 0; if (n > 0) this.spend(n); this.saveService(); }
  /** Burn fuel while driving, or fill up while a pump runs. */
  private service(dt: number, throttle: number) {
    const { g, v, c, coins } = this.own(), sp = this.car.speed; if (this.pump > 0) {
      if (!this.stopped || throttle > 0) return this.endPump(); const want = Math.min(this.pump, (v.fuel.capacity * dt) / 6), n = pour(g, v, want, coins); this.bill += n * PRICE[v.fuel.type]; const whole = Math.floor(this.bill); if (whole) { this.bill -= whole; this.spend(whole); } this.pump -= n; if (c.fuel > v.fuel.capacity * LOW) this.warned = false; if (n < want - 1e-9) { this.endPump(); this.toast('poor'); } else if (this.pump <= 1e-9) this.endPump(); return; }
    if (c.fuel > 0 && !this.stopped) { burn(c, this.tunedCar, sp, sp < -0.3 ? 0.4 : throttle, dt, this.journey ? TRIP_PACE : PACE); if (c.fuel === 0) this.toast('noFuel'); else if (c.fuel < v.fuel.capacity * LOW && !this.warned) { this.warned = true; this.toast('lowFuel'); } }
  }
  /** Start or stop filling; `amount` in litres or kWh. */
  refuel(amount = Infinity) { if (this.pump > 0) this.endPump(); else if (this.stopped?.kind === 'fuel') { const { v, c, coins } = this.own(); if (coins < 1) this.toast('poor'); else this.pump = Math.min(amount, v.fuel.capacity - c.fuel); } }
  repairCar() { if (this.stopped?.kind !== 'repair') return; const { g, v, coins } = this.own(), cost = repair(g, v, coins); this.toast(cost ? 'repaired' : 'poor'); if (cost) { this.spend(cost); this.retune(); this.saveService(); } }
  /** Someone brings a little fuel to a car that ran dry. */
  callFuel() { const { g, v, coins } = this.own(); if (Math.abs(this.car.speed) < 1 && rescue(g, v)) { this.spend(Math.min(coins, RESCUE.price)); this.warned = true; this.saveService(); } }
  /** Route to the closest station of a kind. */
  toStation(kind: Station['kind']) { const s = nearestStation(kind, this.car.s.x, this.car.s.z); void this.setDestination(s.x, s.z, tr(useStore.getState().lang, kind === 'repair' ? 'repairStation' : 'fuelStation')); }
  saveService() { const st = useStore.getState(); void kvSet('service', st.svc); if (this.owed) { this.owed = false; void kvSet('career', st.career); } }
  /** Swap the player's car, shape and handling together. False means it could not be loaded and nothing changed. */
  async setCar(id: string, look: Look) {
    const c = vehicleOf(id); await loadCars(import.meta.env.BASE_URL, [c.model]); if (this.dead || !hasCar(c.model)) return false;
    const old = this.model; this.model = new CarModel(c.model, { cast: this.P.shadows > 0, look }); this.model.root.position.copy(old.root.position); this.scene.add(seen(this.model.root)); old.dispose(); this.carRef = c.model; this.hue = undefined; this.retune(); this.foot.keep(without(useStore.getState().yard, id) as Parked[]); this.trimCars(); return true;
  }
  /** Change over into another car of the player that stands here. The one left behind stays where it is; each keeps its place, fuel, wear and look. */
  swapCar(id: Vehicle['id']) {
    const st = useStore.getState(), to = st.yard.find((p) => p.id === id), m = this.foot.models.get(id as Parked['id']); if (!to || !m) return false; if (this.pump > 0) this.endPump(); const s = this.car.s, old = st.car; this.foot.models.set(old, this.model); this.foot.models.delete(to.id); this.model = m; this.carRef = vehicleOf(id).model;
    this.foot.keep([...without(st.yard, id) as Parked[], { id: old, x: s.x, y: s.y, z: s.z, yaw: s.yaw, ...(this.hue === undefined ? {} : { hue: this.hue }) }]); this.hue = to.hue; set({ car: to.id }); this.onCar(to.id); this.car.place(to.x, to.z, to.yaw, to.y + 1); this.car.obstacles.length = 0; /* this car was one of them until now */ this.warned = false; this.lift = 0.05; this.signals.reset(); this.retune(); this.trimCars(); this.saveService(); return true;
  }
  /** paint of the player's car if it was somebody else's; the garage keeps its own */ hue: number | undefined;
  onCar: (id: Parked['id']) => void = () => {};
  /** The car is left: it rolls out and stays. */ parkCar() { this.restT = 0; if (this.pump > 0) this.endPump(); this.stopped = null; }
  /** Back at the wheel. */ wake() { this.input.clear(); this.camYaw = this.car.s.yaw; this.input.drag.x = 0; this.slow = 0; this.hudT = 1; }
  private restT = 0;
  /** Cars at the roadside near a point, in world metres. They belong to somebody. */
  stood(x: number, z: number, r: number) { return standing(this.stream.slots.values(), x, z, 0, 0, r).slice(); }
  /** Give the physics the player's car as it is upgraded and worn now. */
  retune() { const v = VEHICLES.find((q) => q.model === this.carRef)!; const st = useStore.getState(), handling = tuned(v, levelsOf(st.career, v.id)), c = stateOf(st.svc, v); this.tunedCar = { ...v, handling }; this.car.power = this.benchS ? handling : worn(handling, c); if (this.lesson) this.car.power = this.race ? tuned(v, STOCK) : handling; this.model?.damage(c); }   // a lesson is driven with a sound car, a challenge also without upgrades
  /** metres driven by hand, not yet paid */ private unpaid = 0; /** the same since the destination was set */ private trip = 0; private owed = false;
  /** where this drive began: a place you start at is not a discovery */ private home = { x: 0, z: 0 }; private run = { m: 0, s: 0 };
  /** A new drive, or the last one carried on. */
  begin(on = false, m?: Mission, trip?: Trip, job?: Job) { this.takeUp(on, m); if (!on) dropJob(); const work = useStore.getState().jobs.now; this.gig = job ? runFor(this, job) : on && work ? new JobRun(this, { ...work }) : null; set({ work: null, workDone: null, board: false }); const old = useStore.getState().trips.now; if (!trip) shelve(); else if (old && old !== trip) shelve(true); const go = trip ?? (on && old?.live ? old : null); this.journey = go ? new TripRun(this, { ...go, live: true }) : null; set({ trip: null, tripDone: null }); const l = useStore.getState().log.last; this.run = on && l ? { m: l.m, s: l.s } : { m: 0, s: 0 }; }
  private note(m: number, dt: number, j: Journal) { if (this.run.m === 0) j.drives++; this.run.m += m; this.run.s += dt; j.m += m; j.s += dt; j.top = Math.max(j.top, Math.abs(this.car.speed)); }
  private discover() {
    const { x, z } = this.car.s, j = useStore.getState().log; for (const g of GOALS) { if (j.seen.includes(g.id)) continue; const [gx, gz] = toWorld(g.lon, g.lat), h = this.home; if (Math.hypot(gx - x, gz - z) > g.r || Math.hypot(gx - h.x, gz - h.z) < g.r) continue;
      set({ log: { ...j, seen: [...j.seen, g.id] }, found: g.id }); this.toast('found'); this.save(); return; }
  }
  /** The route between two cities on the game's own road network, and the fuel this car needs for it. */
  async plan(from: CityId, to: CityId): Promise<{ r: Route; need: number } | null> {
    for (let i = 0; i < 600 && this.nav.stage < 2; i++) { this.nav.more(); await new Promise((r) => setTimeout(r, 100)); if (this.dead) return null; }
    const r = this.nav.stage < 2 ? null : await this.nav.route(pointOf(from), pointOf(to)); return r && r.gap < HERE ? { r, need: fuelFor(this.tunedCar, r, (x, z) => this.stream.ground.terrain(x, z)) } : null;
  }
  /** the road trip being driven */ journey: TripRun | null = null; /** the everyday job being done */ gig: JobRun | null = null;
  /** Take an order while on the road; one that was under way goes back first. */
  takeJob(j: Job) { if (this.mission || this.journey || this.lesson || this.benchS) return; dropJob(); this.clearRoute(); this.taskDest = null; this.gig = runFor(this, j); set({ autopilot: false, board: false, workDone: null, map: false }); this.pause(false); }
  /** One stop of the order is done: on to the next. */
  jobStop(k: JobToast) { if (this.dest === this.taskDest) this.clearRoute(); this.toast(k); this.save(); }
  jobOver(r: Done) { this.gig = null; if (this.dest === this.taskDest) this.clearRoute(); this.taskDest = null; this.pay(r.coins); if (r.why === 'gaveUp') { this.toast('jLeft'); return this.save(); } set({ workDone: r, map: false, toast: '' }); this.pause(true); }
  /** Where a job from the menu begins: the start point nearest to its first stop. */
  startFor(j: Job) { const s = siteOf(j.stops[0].at)!, d = (p: (typeof PLACES)[number]) => { const [x, z] = toWorld(p.lon, p.lat); return Math.hypot(x - s.x, z - s.z); }; return PLACES.reduce((a, b) => (d(b) < d(a) ? b : a)).id; }
  /** Arrived in the city: pay and show the result. */
  tripOver(r: TripResult) { this.journey = null; if (this.dest === this.taskDest) this.clearRoute(); this.taskDest = null; this.pay(r.coins); set({ tripDone: r, map: false, toast: '' }); this.pause(true); }
  /** The player gives the trip up. */
  quitTrip() { if (!this.journey) return; this.journey = null; if (this.dest === this.taskDest) this.clearRoute(); this.taskDest = null; shelve(true); set({ trip: null }); this.save(); }
  /** the mission being driven */ mission: { m: Mission; r: Run } | null = null; private target: TargetView; /** the destination the mission or road trip set; the player may drive somewhere else in between */ taskDest: Game['dest'] = null; private hitT = 9; private askT = 0;
  /** What the player chose as destination, without what the mission or road trip set. */ get ownDest() { return this.dest === this.taskDest ? null : this.dest; }
  /** Start a mission, carry on with a stored one, or leave it behind. */
  private takeUp(on: boolean, m?: Mission) {
    const all = useStore.getState().missions, now = on ? all.now : null, old = missionOf(all.now?.id); this.taskDest = null; this.hitT = 9; if (!on && all.now && old && all.now.t > 0) { const next = finish(all, all.now, old, 'gaveUp', Date.now()).all; set({ missions: next }); void kvSet('missions', next); } else if (!on && all.now) set({ missions: { ...all, now: null } });
    const q = now ? missionOf(now.id) : m; this.mission = q ? { m: q, r: now ? { ...now } : newRun(q.id) } : null; set({ jobDone: null, run: null });
  }
  /** The car hit something. */
  private bump(v: number) { this.journey?.hit(v); this.gig?.hit(v); const q = this.mission; if (!q || q.r.t === 0) return; const f = knock(q.r, q.m, v, this.hitT); if (v >= 1) { this.hitT = 0; this.saveT = 9; } if (f) this.endMission(f); }
  private missionStep(dt: number) {
    const q = this.mission; if (!q) return; const s = this.car.s, e = step(q.r, q.m, { x: s.x, z: s.z, yaw: s.yaw, speed: this.car.speed, limit: s.onRoad ? this.lastRoad.limit : 0 }, dt); this.hitT += dt;
    if (e === 'go') return; if (e === 'warn') this.toast('mWarn'); else if (e === 'stop') { this.clearRoute(); this.toast('mLoaded'); this.save(); } else this.endMission(e === 'done' ? '' : e);
  }
  /** Finished, failed or given up: write it into the history, pay, and show the result. */
  endMission(why: Fail | '') {
    const q = this.mission; if (!q) return; const p = parked(q.m.stops[q.r.stop], this.car.s), bay = q.m.type === 'parking', { all, result } = finish(useStore.getState().missions, q.r, q.m, why, Date.now(), bay ? Math.hypot(p.along, p.across) : 0, bay ? p.skew : 0);
    this.mission = null; if (this.dest === this.taskDest) this.clearRoute(); this.taskDest = null; set({ missions: all, run: null }); void kvSet('missions', all); this.pay(result.coins); if (result.ok) useStore.getState().log.arrivals++; if (why === 'gaveUp') { this.toast('mLeft'); return this.save(); } set({ jobDone: result, map: false, toast: '' }); this.pause(true);
  }
  /** Keep the route on the next stop, and tell the screen how the mission stands. */
  private missionTick(now: number) {
    const q = this.mission; if (!q) return; const s = q.m.stops[q.r.stop], c = this.car.s; if (now - this.askT > (this.dest ? 15000 : 500) && (!this.dest || (this.dest === this.taskDest && !this.route))) { this.askT = now; void this.setDestination(s.x, s.z, s[useStore.getState().lang]); this.taskDest = this.dest; }
    const own = this.dest === this.taskDest && this.follow, left = Math.hypot(c.x - s.x, c.z - s.z), p = s.yaw === undefined || left > 25 ? null : parked(s, c); set({ run: { ...q.r, left: own && left > 40 ? this.remaining().left : left, bay: p && { off: Math.hypot(p.along, p.across), skew: p.skew, ok: inBay(p) } } });
  }
  private pay(coins: number) { if (coins < 1) return; const c = useStore.getState().career; set({ career: { ...c, coins: c.coins + coins } }); this.owed = true; }
  /** Show a car in the garage. Only this one, the player's and the traffic meshes stay in memory. 'late' means another car was asked for meanwhile. */
  async preview(id: string, look: Look): Promise<'ok' | 'failed' | 'late'> {
    const c = vehicleOf(id), n = ++this.roomN; this.wanted = c.model; this.room ??= new Showroom(); await loadCars(import.meta.env.BASE_URL, [c.model]); if (this.dead || !this.room || n !== this.roomN) { this.trimCars(); return 'late'; } if (!hasCar(c.model)) return 'failed';
    this.room.show(c.model, look, stateOf(useStore.getState().svc, c)); this.trimCars(); return 'ok';
  }
  /** Show a changed look at once, on the turntable and on the player's car if it is that one. */
  restyle(id: string, look: Look) { const m = vehicleOf(id).model; if (this.room?.ref === m) this.room.apply(look); if (this.carRef === m) { this.hue = undefined; this.model.apply(look); } }
  closeRoom() { if (!this.room) return; this.roomN++; this.wanted = null; this.room?.dispose(); this.room = null; this.trimCars(); }
  trimCars() { keepCars([this.carRef, ...(this.foot?.refs() ?? []), ...TRAFFIC_CARS, ...[this.wanted, this.room?.ref].filter((k) => !!k)] as Vehicle['model'][]); }
  private hits: Hit[] = [];
  private onOnline = () => { this.stream.retryNow(); };
  private onVis = () => { if (document.hidden) { this.input.clear(); this.save(); this.sound.suspend(); if (useStore.getState().phase === 'driving' && !this.benchS) this.pause(true); } else { this.last = performance.now(); this.fn = this.fi = 0; this.sound.engine.wake(); } };
  resize = () => {
    const w = this.host.clientWidth || innerWidth, h = this.host.clientHeight || innerHeight, k = fullRatio(w, h, devicePixelRatio, this.P.maxPx) * this.sharp.scale;
    this.renderer.setPixelRatio(k); this.renderer.setSize(w, h, false); this.cam.aspect = w / h; this.cam.fov = this.fov = this.fov0 = w / h > 1.2 ? 60 : 75; this.cam.updateProjectionMatrix(); const px = (h * k) / (2 * Math.tan((this.cam.fov * Math.PI) / 360)); this.mats.glow.uniforms.uH.value = px; this.fx.setSize(px);
  };
  /** Ask for a start point; the car is placed once that chunk is loaded. */
  spawn(x: number, z: number, yaw: number | null = null, min = 6, lane = false, out?: Save['out']) { this.pendingSpawn = { x, z, yaw, min, lane, out }; this.foot.reset(); if (out) this.foot.begin(out.x, out.z, out.yaw); this.car.s = { ...this.car.s, x, z, y: this.stream.ground.terrain(x, z), vx: 0, vz: 0, vy: 0 }; this.car.prev = { ...this.car.s }; this.traffic.clear(); this.police.reset(); set({ police: null, radar: null }); this.signals.reset(); this.settle = true; this.saveOn = false; this.home = { x, z }; if (x < -32000 || x > 48000 || z < -32000 || z > 16000) this.nav.more(); }
  /** The driving-school lesson or highway challenge being driven. */ lesson: LessonRun | HighwayRun | null = null; private get race() { return this.lesson instanceof HighwayRun ? this.lesson : null; } private ownHour = 0;
  /** Begin a lesson: the car goes to its start, and nothing of the free drive (fuel, wear, coins, saved place) is touched until it ends. */
  startLesson(id: LessonId) { this.aside(); const l = lessonOf(id), [x, z, yaw] = l.course.start; this.spawn(x, z, yaw, 6); this.lesson = new LessonRun(this, l); this.lesson.onFail = () => { this.endLesson(); set({ phase: 'menu', school: true, toast: 'noLesson' }); clearTimeout(this.toastT); this.toastT = window.setTimeout(() => set({ toast: '' }), 6000); }; }
  /** Ends what was going on, before a lesson or a challenge. An unfinished mission stays stored. */ private aside() { this.endLesson(); this.clearRoute(); this.mission = null; this.journey = null; this.gig = null; this.taskDest = null; set({ run: null, jobDone: null, trip: null, tripDone: null, work: null, workDone: null, board: false }); }
  startHighway(id: ChallengeId) { this.aside(); this.saveHour(); this.ownHour = this.hour; const c = challengeOf(id), [x, z, yaw] = c.start; this.lesson = new HighwayRun(this, c); this.retune(); this.spawn(x, z, yaw, 6); this.lesson.onFail = () => { this.endLesson(); set({ phase: 'menu', highway: true, toast: 'noLesson' }); clearTimeout(this.toastT); this.toastT = window.setTimeout(() => set({ toast: '' }), 6000); }; }
  /** Coins from outside the free drive; saved at once. */
  reward(coins: number) { this.pay(coins); this.save(); }
  endLesson() { if (!this.lesson) return; if (this.race) this.hour = this.ownHour; this.lesson.dispose(); this.lesson = null; this.clearRoute(); this.retune(); set({ result: null, raceResult: null }); }
  spawnPlace(id: string) { const p = PLACES.find((q) => q.id === id) ?? PLACES[0], [x, z] = toWorld(p.lon, p.lat); this.spawn(x, z, null, p.min); }
  private trySpawn() {
    const p = this.pendingSpawn!, c = p.out ?? p; if (!this.stream.has(c.x, c.z) || this.stream.loadedFraction(c.x, c.z, 200) < 1) return; const g = this.stream.ground;
    const r = g.nearestRoad(p.x, p.z, 750, (q) => q.cls <= p.min && q.cls >= 1 && !q.unpaved) ?? g.nearestRoad(p.x, p.z, 600, (q) => q.cls <= 7) ?? g.nearestRoad(p.x, p.z, 900);
    if (r && p.yaw === null) { const o = laneOffset(r.road.cls, r.road.oneway, r.road.link, 0); this.car.place(r.x - r.tz * o, r.z + r.tx * o, Math.atan2(r.tx, -r.tz)); for (let i = 0; i < 8 && useStore.getState().yard.some((q) => Math.hypot(q.x - this.car.s.x, q.z - this.car.s.z) < 5.5); i++) { const s = this.car.s; this.car.place(s.x - Math.sin(s.yaw) * 6, s.z + Math.cos(s.yaw) * 6, s.yaw); } } else { this.car.place(p.x, p.z, p.yaw ?? 0); if (p.lane) this.resetCar(); } if (p.out) { this.foot.begin(p.out.x, p.out.z, p.out.yaw); this.restT = 0; } this.cut.t = 1; this.wasFoot = !!p.out;
    if (this.settle) { this.settle = false; this.weather.snap(this.skyMode, this.car.s.y); } this.pendingSpawn = null; this.warm(); this.camYaw = this.car.s.yaw; this.camP.set(NaN, 0, 0); this.saveOn = true;
  }
  resetCar() { const s = this.car.s, r = this.stream.ground.nearestRoad(s.x, s.z, 400, (q) => q.cls <= 7); if (!r) return; const d = r.tx * Math.sin(s.yaw) - r.tz * Math.cos(s.yaw) < 0 && !r.road.oneway ? -1 : 1, o = laneOffset(r.road.cls, r.road.oneway, r.road.link, 0); this.car.place(r.x - r.tz * d * o, r.z + r.tx * d * o, Math.atan2(r.tx * d, -r.tz * d)); this.camP.set(NaN, 0, 0); }
  /** The sea and the lakes are not drivable: back to the last piece of road. */
  private rescue() { const { x, z, yaw } = this.car.lastSafe; this.car.place(x, z, yaw); if (this.stream.ground.water(x, z, this.car.s.y)) this.resetCar(); this.camP.set(NaN, 0, 0); this.toast('water'); this.lesson?.water(); }
  toast(k: Toast) { set({ toast: k }); clearTimeout(this.toastT); this.toastT = window.setTimeout(() => set({ toast: '' }), 3500); }
  /** a new drive starts in finished weather, not in a change */ private settle = true;
  /** The performance test always runs in the sun, so results can be compared. */
  private get skyMode() { return this.race || this.benchS || useStore.getState().benching ? (this.race ? 'sunny' as const : 'wet' as const) : useStore.getState().weather; }
  /** Move the weather on and hand it to the picture, the tyres and the other drivers. */
  private climate(dt: number, still: boolean) {
    const w = this.weather, s = this.car.s; w.update(dt, this.skyMode, s.y, still); this.car.mu = w.grip(this.car.speed); this.traffic.mu = this.car.mu; ENV.uWet.value = w.damp; ENV.uRain.value = w.rain; ENV.uCover.value = w.cover; ENV.uHaze.value = Math.min(1, w.fog + w.snow * 0.45 + w.rain * 0.25);
    const f = this.scene.fog as THREE.FogExp2, d = this.haze0 + w.haze; if (Math.abs(d - f.density) < d * 0.004 && f.density !== 0) return; f.density = d; this.mats.glow.uniforms.uFog.value = d;
    const far = Math.min(this.P.farPlane, 8 / d); if (Math.abs(far - this.cam.far) > far * 0.02 || (far === this.P.farPlane && this.cam.far !== far)) { this.cam.far = far; this.cam.updateProjectionMatrix(); }   // what the haze hides completely is not drawn
  }
  /** Move the clock towards the chosen time of day and recolour the world when it changed. */
  private clock(sec: number, still: boolean) {
    const c = useStore.getState().clock; if (this.shownHour < 0) this.hour = this.seenAt = c.at; if (c.at !== this.seenAt) this.goal = this.seenAt = c.at;
    if (this.race) this.hour = this.race.hour; else if (this.goal !== null) { this.hour = glide(this.hour, this.goal, sec); if (this.hour === this.goal) this.goal = null; } else if (!still) this.hour = advance(this.hour, sec, c.len);
    const { cloud, fog } = this.weather, S = this.shownSky, sky = Math.abs(cloud - S[0]) + Math.abs(fog - S[1]) > 0.004 || (cloud === 0) !== (S[0] === 0) || (fog === 0) !== (S[1] === 0);
    if (!sky && (this.hour === this.shownHour || (c.len && this.goal === null && Math.abs(this.hour - this.shownHour) < 0.004))) return; S[0] = cloud; S[1] = fog; this.shownHour = this.hour; setHour(this.hour, cloud, fog); this.hemi.color.copy(light.sky); this.hemi.groundColor.copy(light.ground); this.hemi.intensity = light.fill; this.sun.color.copy(light.sun); this.sun.intensity = light.power; this.renderer.toneMappingExposure = light.exposure; this.stream.relight(); if (!this.P.shadows) this.sun.position.copy(light.dir);
  }
  action(a: Action | 'pause') {
    const st = useStore.getState(), car = this.car, sig = this.signals; if (st.settings) { if (a === 'pause') set({ settings: false }); return; } if (this.audible(a)) return; if (a === 'perf') { set({ perfOpen: !st.perfOpen }); return; }
    if (a === 'pause') { if (st.wheel) { this.foot.wheel(false); return; } if (st.jobDone || st.tripDone || st.workDone || st.board) { set({ jobDone: null, tripDone: null, workDone: null, board: false }); this.pause(false); return; } if (st.map) set({ map: false }); else if (this.benchS) this.stopBench(); else if (st.phase === 'driving') this.pause(true); else if (st.phase === 'paused' && !st.result && !st.raceResult) this.pause(false); return; }
    if (st.phase !== 'driving' || this.benchS) return; if (this.lesson) { if (a === 'map' || a === 'autopilot' || a === 'station' || a === 'use' || (this.race && (a === 'time' || a === 'weather'))) return; if (a === 'reset') { this.lesson.reset(); return; } } if (st.autopilot && !st.map && DRIVING.has(a)) set({ autopilot: false }); if (a === 'map') { set({ map: !st.map }); return; } if (st.map) return;
    if (a === 'emote') { this.foot.wheel(); return; } if (this.foot.out) { switch (a) { case 'use': this.foot.use(); break; case 'hand': this.foot.jump(); break; case 'camera': this.foot.far = !this.foot.far; break; case 'reset': this.unstick(); break; case 'time': this.nextTime(); break; case 'weather': this.onWeather(WEATHERS[(WEATHERS.indexOf(st.weather) + 1) % WEATHERS.length]); break; } this.hudT = 1; return; }
    switch (a) {
      case 'camera': this.camMode = (this.camMode + 1) % 3; this.camP.set(NaN, 0, 0); break;
      case 'reset': this.resetCar(); break; case 'time': this.nextTime(); break; case 'weather': this.onWeather(WEATHERS[(WEATHERS.indexOf(st.weather) + 1) % WEATHERS.length]); break; case 'station': this.toStation('fuel'); break; case 'use': if (!this.serve()) this.foot.use(); break; case 'autopilot': if (this.mission || this.journey || this.gig) this.toast(this.journey ? 'tripHand' : 'byHand'); else set({ autopilot: !!this.follow && !st.autopilot }); break;
      case 'gearbox': this.onManual(!st.manual); break; case 'gearUp': car.shift(1); break; case 'gearDown': car.shift(-1); break; case 'neutral': car.neutral(); break;
      case 'lights': sig.lights(); break; case 'high': sig.beams(); break; case 'indL': sig.indicate(-1); this.sound.tick(true); break; case 'indR': sig.indicate(1); this.sound.tick(true); break; case 'hazard': sig.toggleHazard(); this.sound.tick(true); break; case 'wipers': sig.wipe(); break;
    }
    this.hudT = 1;   // show the new state now
  }
  /** The E key at a station, or with an empty tank. False: there is nothing to do here, so it means getting out. */
  private serve() {
    const { v, c, coins } = this.own(), at = this.stopped?.kind; if (this.pump > 0 || (at === 'fuel' && v.fuel.capacity - c.fuel >= 0.05 && coins >= 1)) { this.refuel(); return true; } if (at === 'repair' && quote(v, c).total > 0 && coins >= 1) { this.repairCar(); return true; }
    if (!at && c.fuel <= 0 && Math.abs(this.car.speed) < 1) { this.callFuel(); return true; } return false;
  }
  /** On foot and in a corner: back to the edge of the street. */
  private unstick() { const w = this.foot.w, r = this.stream.ground.nearestRoad(w.x, w.z, 200, (q) => q.cls <= 7); if (!r || this.foot.board.busy) return; const h = roadWidth(r.road.cls, r.road.oneway, r.road.link) / 2 + 0.6, s = (w.x - r.x) * -r.tz + (w.z - r.z) * r.tx > 0 ? 1 : -1; w.place(r.x - r.tz * h * s, r.z + r.tx * h * s, w.yaw, w.y + 2); }
  private boardFrom = false; private honked = false;
  /** Keys for sounds work in the menu, on the road and in the pause. */
  private audible(a: Action | 'pause') {
    const st = useStore.getState(); if (this.benchS || st.phase === 'loading') return false; if (a === 'sounds' || (a === 'pause' && st.sounds)) { this.board(!st.sounds); return true; }
    if (a === 'hush') { hush(); return true; } const i = ['meme1', 'meme2', 'meme3', 'meme4'].indexOf(a); if (i >= 0) { void slot(i); return true; } return st.sounds;
  }
  /** The sound board; the road waits while it is open, and longer if `back` is false. */
  board(on: boolean, back = true) { const st = useStore.getState(); if (on === st.sounds) return; if (on) { this.boardFrom = st.phase === 'driving'; if (this.boardFrom) this.pause(true); } set({ sounds: on, wheel: false }); if (!on && back && this.boardFrom && useStore.getState().phase === 'paused') this.pause(false); }
  private honk(on: boolean) {
    const id = hornOf(); this.sound.setHorn(on && !id); if (on && id && audio.state(id) === 'idle') void audio.play(id);
    if (on && !this.honked && useStore.getState().audio.mode) { const { x, z } = this.car.s; if (this.people.all.some((w) => w.on && Math.hypot(w.x - x, w.z - z) < 14)) void cues.play('npcReact'); } this.honked = on;
  }
  onManual: (on: boolean) => void = (manual) => set({ manual });
  onWeather: (w: (typeof WEATHERS)[number]) => void = (weather) => set({ weather });
  onTime: (at: number) => void = () => {};
  /** On to the next part of the day; a running clock keeps running from there. */
  nextTime() { this.onTime(HOUR[PHASES[(PHASES.indexOf(phaseOf(this.goal ?? this.hour)) + 1) % PHASES.length]]); }
  /** Keeps the hour of a running clock for the next visit. */
  private saveHour() { if (this.race) return; const { clock } = useStore.getState(); if (this.shownHour < 0 || this.goal !== null || !clock.len) return; this.seenAt = this.hour; set({ clock: { ...clock, at: this.hour } }); void kvSet('hour', this.hour); }
  /** Escape ends a running performance test and gives the car back where it was. */
  private stopBench() { this.benchS = null; this.clearRoute(); set({ benching: 0 }); if (this.before) this.spawn(this.before.x, this.before.z, this.before.yaw); this.pause(true); }
  /** Autopilot: keeps to the lights, except in the performance test, which must always take the same time. */
  pause(on: boolean) { set({ phase: on ? 'paused' : 'driving' }); if (on) { this.save(); this.sound.update(0, 0, 0, false, false); } else if (!useStore.getState().mute) this.sound.start(); }
  /** Only a real drive is worth continuing: not the menu backdrop, not the performance test. */
  save() { this.saveHour(); const p = useStore.getState().phase, on = !this.benchS && !this.lesson && (p === 'driving' || p === 'paused'); if (on || this.owed) this.saveService(); if (!on || !this.saveOn || this.pendingSpawn) return; const { x, z, yaw } = this.car.s; const w = this.foot.out ? this.foot.w : null; void kvSet('save', (w ? { x, z, yaw, out: { x: w.x, z: w.z, yaw: w.yaw } } : { x, z, yaw }) satisfies Save); void kvSet('yard', useStore.getState().yard); const j = useStore.getState().log, log = this.run.m > 100 ? { ...j, last: { x, z, ...this.run } } : j; void kvSet('journal', log); if (this.mission) { const all = { ...useStore.getState().missions, now: { ...this.mission.r } }; set({ missions: all }); void kvSet('missions', all); } this.journey?.store(); this.gig?.store(); set({ hasSave: true, log }); }
  start() { this.last = performance.now(); const f = (t: number) => { if (this.dead) return; this.raf = requestAnimationFrame(f); this.frame(t); }; this.raf = requestAnimationFrame(f); }

  /** Route to a point. Without a name the place is looked up; a street, town or district is shown instead of a bare point. */
  async setDestination(x: number, z: number, name: string) {
    const s = this.me, d = { x, z, name }, out = (p: { x: number; z: number }) => p.x < -32000 || p.x > 48000 || p.z < -32000 || p.z > 16000; this.dest = d; this.trip = 0; if ((out(d) || out(s)) && this.nav.stage < 2) { this.nav.more(); for (let i = 0; i < 200 && this.nav.stage < 2; i++) await new Promise((r) => setTimeout(r, 100)); }
    if (!name) { const w = await this.nav.where(x, z); d.name = w ? w.street || w.town || w.region : ''; } if (this.dest !== d) return this.route;
    const r = await this.nav.route([s.x, s.z, Math.sin(s.yaw), -Math.cos(s.yaw)], [x, z]); if (this.dest !== d) return this.route; this.route = r; this.follow = r && r.pts.length > 3 ? new Follower(r.pts) : null; if (!this.follow) set({ autopilot: false }); return r;
  }
  /** Metres and seconds still to drive. */
  remaining() { const r = this.route, f = this.follow; if (!r || !f) return { left: 0, eta: 0 }; const i = f.i, w = r.when, k = Math.min(1, Math.max(0, (f.s - f.cum[i]) / (f.cum[i + 1] - f.cum[i] || 1))); return { left: Math.max(0, f.length - f.s), eta: Math.max(0, r.time - (w[i] + (w[i + 1] - w[i]) * k)) }; }
  /** Off the route, or driving back along it: work out a new one from here. */
  private guide(now: number, dt: number) {
    const f = this.follow!, s = this.me, d = this.dest; if (!d || this.benchS || this.pendingSpawn) return; const a = f.at(f.s), b = f.at(f.s + 6), away = (b[0] - a[0]) * Math.sin(s.yaw) - (b[1] - a[1]) * Math.cos(s.yaw) < -3;
    this.astray = away && this.car.speed > 3 && !useStore.getState().autopilot ? this.astray + dt : 0; if (this.rerouting || !((f.off > 35 && now - this.reroute > 3000) || (this.astray > 2.5 && now - this.reroute > 8000))) return;
    this.reroute = now; this.astray = 0; this.rerouting = true; void this.nav.route([s.x, s.z, Math.sin(s.yaw), -Math.cos(s.yaw)], [d.x, d.z]).then((r) => { this.rerouting = false; if (r && r.pts.length > 3 && this.dest === d) { this.route = r; this.follow = new Follower(r.pts); } });
  }
  clearRoute() { this.route = null; this.follow = null; this.dest = null; set({ autopilot: false }); }
  heap() { return ((performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? 0) / 1e6; }
  /** Autopilot drive across the city with frame statistics. */
  async benchmark(seconds = 60) {
    const { x: bx, z: bz, yaw: byaw } = this.car.s; this.before = { x: bx, z: bz, yaw: byaw }; set({ phase: 'loading', bench: null, benching: 0.001 }); this.clearRoute(); this.spawnPlace('bulvar'); while (this.pendingSpawn || this.stream.stats.pending || !this.nav.stage) { await new Promise((r) => setTimeout(r, 100)); if (this.dead) return null; }
    const [x, z] = toWorld(50.0485, 40.4655); await this.setDestination(x, z, 'bench'); set({ phase: 'driving', autopilot: true }); this.benchS = { t: 0, f: [], js: [], calls: 0, tris: 0, heap: this.heap(), built: this.stream.stats.built, km: 0, n: 0, dur: seconds };
    while (this.benchS && this.benchS.t < seconds) { await new Promise((r) => setTimeout(r, 100)); if (this.dead) return null; } const b = this.benchS; if (!b) return null; this.benchS = null; const f = b.f.sort((a, c) => a - c), q = (p: number) => f[Math.min(f.length - 1, Math.floor(f.length * p))], sum = f.reduce((s, v) => s + v, 0), w1 = f.slice(Math.floor(f.length * 0.99));
    const js = b.js.sort((a, c) => a - c); const out: Bench = { when: new Date().toISOString(), profile: this.P.id, renderer: useStore.getState().caps?.renderer ?? '', seconds: Math.round(b.t), km: +(b.km / 1000).toFixed(2), fps: +(1000 / (sum / f.length)).toFixed(1), p95: +q(0.95).toFixed(1), jsAvg: +(js.reduce((s, v) => s + v, 0) / js.length).toFixed(2), js95: +js[Math.floor(js.length * 0.95)].toFixed(2), texMB: Math.round(this.stream.stats.texMB), geoMB: Math.round(this.stream.stats.geoMB), p99: +q(0.99).toFixed(1), worst: +f[f.length - 1].toFixed(1), low1: +(1000 / (w1.reduce((s, v) => s + v, 0) / w1.length)).toFixed(1), calls: Math.round(b.calls / b.n), tris: Math.round(b.tris / b.n), heapStart: Math.round(b.heap), heapEnd: Math.round(this.heap()), chunksBuilt: this.stream.stats.built - b.built, res: `${this.canvas.width}x${this.canvas.height}` };
    const log = (await kvGet<Bench[]>('benchmarks')) ?? []; log.push(out); void kvSet('benchmarks', log.slice(-50)); this.clearRoute(); this.spawn(bx, bz, byaw); set({ phase: 'paused', bench: out, benching: 0, autopilot: false }); return out;
  }

  private frame(now: number) {
    const c0 = performance.now();
    const st = useStore.getState(), raw = now - this.last; this.last = now; const dt = Math.min(0.1, raw / 1000), S = this.car.s, driving = st.phase === 'driving'; if (st.ctxLost) return;
    if (raw < 1000) { this.frames[this.fi] = raw; this.fi = (this.fi + 1) % 240; this.fn = Math.min(240, this.fn + 1); }
    if (this.newSize) { this.newSize = false; this.resize(); this.fn = this.fi = 0; } // resizing clears the canvas, so it must come before drawing, not after
    if (this.pendingSpawn) this.trySpawn();
    let a = 1; const out = this.foot.out; this.car.manual = st.manual; const ctl = out ? { throttle: 0, brake: 0, steer: 0, hand: true } : driving && !this.pendingSpawn ? (st.autopilot && this.follow ? this.follow.drive(this.car, Math.min(24 * (0.4 + 0.6 * this.car.mu), this.benchS || !this.lastRoad.limit ? 99 : this.lastRoad.limit / 3.6), this.benchS ? Infinity : this.traffic.red(this.car.s.x, this.car.s.z, this.car.s.yaw)) : st.map ? { throttle: 0, brake: Math.abs(this.car.speed) > 0.5 ? 0.4 : 0, steer: 0, hand: this.car.gear === 0 } : this.input.controls()) : { throttle: 0, brake: 0, steer: 0, hand: false };
    if (driving && !st.map && ctl.throttle > 0 && this.car.gear === 0) { this.neutralT += dt; if (this.neutralT > 0.7 && st.toast !== 'neutral') this.toast('neutral'); } else { this.neutralT = 0; if (st.toast === 'neutral') set({ toast: '' }); }
    const free = !this.benchS && !this.lesson && !out, dry = free && driving && this.own().c.fuel <= 0; if (dry) { ctl.throttle = 0; if (this.car.speed < 0.3) ctl.brake = 0; }
    // never simulate over ground that has not arrived yet
    if (out) { if (driving && !this.pendingSpawn && this.restT < 2.5 && this.stream.has(S.x, S.z)) { this.restT += dt; a = this.car.update(dt, ctl); } }
    else if (driving && !this.pendingSpawn && this.stream.has(S.x, S.z)) { const x0 = S.x, z0 = S.z; a = this.race ? this.race.drive(dt, ctl) : this.car.update(dt, ctl); if (free) this.service(dt, ctl.throttle); if (free && !st.autopilot && this.car.s.onRoad && Math.abs(this.car.speed) > 2) { const m = Math.abs(this.car.speed) * dt; this.unpaid += m; this.trip += m; this.note(m, dt, st.log); } if (!this.benchS) this.missionStep(dt); if (free) { this.journey?.step(dt, this.own().c); this.gig?.step(dt); } if (this.benchS) this.benchS.km += Math.hypot(this.car.s.x - x0, this.car.s.z - z0); const q = this.car.s; if (!q.onRoad && this.stream.ground.water(q.x, q.z, q.y)) this.rescue(); this.lesson?.update(dt); }
    const s = this.car.s, v = this.car.view(a), m = this.me;
    if (Math.hypot(m.x - this.origin.x, m.z - this.origin.z) > 800) { const nx = Math.round(m.x / CHUNK) * CHUNK, nz = Math.round(m.z / CHUNK) * CHUNK; this.camP.x += this.origin.x - nx; this.camP.z += this.origin.z - nz; this.origin = { x: nx, z: nz }; this.stream.root.position.set(-nx, 0, -nz); this.fx.origin(nx, nz); }
    const O = this.origin; this.traffic.graph.step(1); for (const f of this.due) { this.due.delete(f); f(); break; } this.stream.update(m.x, m.z, m.vx, m.vz, dt); this.farT.update(m.x, m.z, (p, q) => this.stream.slots.has(p + ',' + q)); this.farT.place(O.x, O.z); this.stations.place(O.x, O.z); this.infra.update(m.x, m.z, st.phase === 'paused' ? 0 : dt, driving ? this.car : null, false, this.traffic.time); this.infra.place(O.x, O.z); this.showTarget(now); this.marks.update(m.x, m.z); this.marks.setOrigin(O.x, O.z); this.rows.update(this.stream.slots.values(), m.x, m.z, TIERS[this.ladder.at].detail); this.rows.setOrigin(O.x, O.z); if ((driving && !this.race) || (st.phase === 'menu' && !st.garage)) { const on = this.lawful(); this.traffic.patrols = on ? 0.06 : 0; this.traffic.update(dt, this.car, m); if (on) this.police.update(dt, this.car, { x: m.x, y: m.y, z: m.z, yaw: m.yaw, vx: m.vx, vz: m.vz, foot: out }, !out); else if (!driving || this.benchS || this.lesson) this.police.reset(); }
    this.radars.update(dt, m.x, m.z, O.x, O.z); if (!st.mute || st.phase !== 'driving') this.sound.siren(driving && this.police.wanted.stars && !st.mute ? Math.max(0, 1 - this.police.near / 170) : 0);
    if (this.race || this.lesson || st.garage) this.people.clear(); else this.people.update(st.phase === 'paused' ? 0 : dt, { x: s.x, z: s.z, yaw: s.yaw, speed: this.car.speed }, crowd(this.hour) * (1 - 0.5 * ENV.uCloud.value), out ? { x: m.x, z: m.z, scary: this.foot.scary } : null, this.police.chase.units.map((u) => ({ x: u.car.s.x, z: u.car.s.z, yaw: u.car.s.yaw, speed: u.car.speed }))); this.climate(dt, st.phase === 'paused'); this.clock(Math.min(2, Math.max(0, raw) / 1000), st.phase === 'paused' || !!this.benchS);   // real time, not the capped step of the physics: a slow computer has the same day
    const stop = driving && !out && (this.car.braking || ctl.hand), sig = this.signals, cockpit = this.camMode === 2 && driving && !out; if (driving && !out) { if (sig.update(dt, lampsOn() || this.weather.dim, s.yawRate, s.steer, this.weather.wipe) && !st.mute) this.sound.tick(sig.left || sig.right); this.stopLamp = stop; }
    if (this.lamps.points.parent !== this.model.body) this.model.body.add(this.lamps.points); this.lamps.update(this.model.lampSpots, sig, ENV.uNight.value, stop, driving && this.car.gear < 0); this.model.wipe(cockpit ? 0 : sig.sweep); this.inside.set(cockpit ? sig.sweep : 0); this.screen.update(driving ? dt : 0, this.weather, sig.phase, sig.period, cockpit);
    this.lift += ((s.onRoad ? 0.09 : 0.01) - this.lift) * Math.min(1, dt * 6); this.model.root.position.set(v.x - O.x, v.y + this.lift, v.z - O.z); this.model.pose(v.yaw, v.pitch, v.roll, v.bounce, v.steer, v.wheel, stop, v.dive, v.lean); this.model.root.visible = !this.pendingSpawn && !(this.camMode === 2 && driving && !this.foot.watched && this.cut.t > 0.8); this.foot.update(st.phase === 'paused' ? 0 : dt, driving, this.camYaw + this.input.drag.x);
    const hx = Math.sin(v.yaw), hz = -Math.cos(v.yaw), ends = this.model.ends, lit = sig.lit && !this.pendingSpawn; ENV.uHL.value.set(v.x - O.x - hx * ends[0], v.z - O.z - hz * ends[0], v.y, lit ? (sig.beam ? 2 : 1) : 0); ENV.uHD.value.set(hx, hz); ENV.uTime.value = (now / 1000) % 1000;
    this.effects(dt, v, driving);
    this.water.mesh.position.x = m.x - O.x; this.water.mesh.position.z = m.z - O.z; this.water.u.uT.value = now / 1000; this.mats.time.value = (now / 1000) % 1000; this.water.u.uO.value.set(O.x % 60000, O.z % 60000);
    const room = st.garage || (st.phase === 'loading' && !st.benching) ? this.room : null; if (!room) this.view(v, dt, st.phase, now); if (this.P.shadows) { const t = this.sun.target.position; if (out) t.set(m.x - O.x, m.y, m.z - O.z); else t.copy(this.model.root.position);   // locked to the car: its shadow keeps the same texels, so the edge does not crawl
      this.sun.position.copy(light.dir).multiplyScalar(110).add(t); }
    dance.step(st.phase === 'paused' ? 0 : dt); if (s.impact > 1.5) { this.sound.hit(s.impact); if (!this.benchS) struck(s.impact, driving && !out); } s.impact = 0; if (!st.mute) { this.sound.update(this.car.speed, ctl.throttle, s.slip, !s.onRoad, driving && !out, this.car.rpm); this.sound.rainfall(driving ? this.weather.rain : 0); this.honk(driving && !out && !st.map && !this.benchS && this.input.on('horn')); }
    if (!room) { this.cam.updateMatrixWorld(); this.people.draw(this.cam, O.x, O.z); this.traffic.draw(this.cam, O.x, O.z, standing(this.stream.slots.values(), m.x, m.z, O.x, O.z, 120 + TIERS[this.ladder.at].detail).concat(this.foot.owners.poses, this.police.draw(O.x, O.z))); this.mirrored(sig.lit, stop); this.drops.update(st.phase === 'paused' ? 0 : dt, this.weather, this.cam, O.x, O.z); }
    // the menu covers the whole screen: twice a second is enough to keep the streets ready for the start
    if (st.phase === 'menu' && !st.garage) { if (now - this.idleAt < 500) return this.telemetry(dt, driving, now); this.idleAt = now; }
    const R = this.renderer; R.info.reset(); if (room) room.render(R, this.host.clientWidth || innerWidth, this.host.clientHeight || innerHeight, dt, now, this.input, this.stage); else this.picture(R, dt);
    if (this.benchS && driving) { const b = this.benchS; b.t += raw / 1000; b.f.push(raw); b.calls += R.info.render.calls; b.tris += R.info.render.triangles; b.n++; if (this.follow && this.follow.off > 40) this.resetCar(); }
    this.telemetry(dt, driving, now); if (this.benchS) this.benchS.js.push(performance.now() - c0);
  }
  /** Builds the shaders of everything there is, seen or not, while the loading screen is still up. Otherwise the first van or the first traffic light stops the picture. */
  private warmed = false;
  private warm() { const R = this.renderer; this.mats.plain(!!TIERS[this.ladder.at].plain, this.scene); this.stream.keep(); R.setRenderTarget(this.post.main); R.compile(this.scene, this.cam); R.setRenderTarget(null);
    if (this.warmed) return; this.warmed = true;
    // the lowest step has shaders of its own. A weak computer goes down to it in the middle of a drive, just when it can least afford to build them
    const at = this.ladder.at; if (at > 0) { this.ladder.at = 0; this.picture(R, 0); this.ladder.at = at; }
    // a shadow has a shader of its own, built when the first tree throws one: a grain of sand does it now
    const m = new THREE.InstancedMesh(new THREE.BoxGeometry(0.01, 0.01, 0.01), new THREE.MeshLambertMaterial(), 1); m.setColorAt(0, new THREE.Color(1, 1, 1)); m.castShadow = true; m.frustumCulled = false; m.position.copy(this.model.root.position); this.scene.add(m); const D = this.model, all: THREE.Object3D[] = []; D.body.traverse((q) => { if (q.frustumCulled) { q.frustumCulled = false; all.push(q); } }); D.root.updateMatrixWorld(true); D.swing(-1, 0.5); this.picture(R, 0); D.swing(-1, 0); for (const q of all) q.frustumCulled = true; this.scene.remove(m); m.geometry.dispose(); (m.material as THREE.Material).dispose(); m.dispose(); }
  /** Lamps the wet road mirrors: street lamps, other cars, traffic lights and the player's own tail lamps. */
  private mirrored(lit: boolean, stop: boolean) {
    const S = this.mats.shine; S.begin(); /* where the street itself is mirrored, its lamps already are */ if (!TIERS[this.ladder.at].mirror && ENV.uWet.value > 0.01 && ENV.uLamp.value > 0.01) {
      const m = this.cam.matrixWorld.elements, l = Math.hypot(m[8], m[10]) || 1, fx = -m[8] / l, fz = -m[10] / l, ex = m[12], ez = m[14], O = this.origin, add = (x: number, y: number, z: number, r: number, g: number, b: number) => S.add(ex, ez, fx, fz, x, y, z, r, g, b);
      for (const s of this.stream.slots.values()) {
        const X = s.cx * CHUNK - O.x, Z = s.cz * CHUNK - O.z; if (ex < X - REACH || ex > X + CHUNK + REACH || ez < Z - REACH || ez > Z + CHUNK + REACH) continue; const P = s.props;
        if (s.glow) { const g = s.glow.geometry.getAttribute('position').array; for (let i = 0; i < g.length; i += 3) add(g[i] + X, g[i + 1], g[i + 2] + Z, 1.5, 0.93, 0.42); }
        for (let i = 0; i < P.length; i += PROP) if (THINGS[P[i]] === 'signal') {
          const x = P[i + 1] + X, z = P[i + 3] + Z, c = Math.cos(P[i + 4]), q = Math.sin(P[i + 4]); if ((x - ex) * q - (z - ez) * c < 0) continue;   // seen from behind
          const b = signalBits(P[i + 5]), k = signalLight(b.junction, b.phase, this.traffic.time), h = k === 'red' ? 0.84 : k === 'yellow' ? 0.52 : 0.2, C = k === 'red' ? [1.5, 0.07, 0.04] : k === 'yellow' ? [1.5, 0.75, 0.05] : [0.06, 1.3, 0.4], a = b.arm ? 0.3 - (b.arm >= 8 ? 7.4 : 4.6) : 0;
          add(x + c * a, P[i + 2] + (b.arm ? 4.85 : 2.35) + h, z + q * a, C[0], C[1], C[2]);
        }
      }
      this.traffic.eachLamp(add); if ((lit || stop) && this.model.root.visible) { const v = new THREE.Vector3(), k = stop ? 1.3 : 0.55, at = this.model.lampSpots.rear; for (const s of [-1, 1]) { v.set(at.x * s, at.y, at.z); this.model.body.localToWorld(v); add(v.x, v.y, v.z, k, k * 0.05, k * 0.03); } }
    } S.end();
  }
  private showTarget(now: number) { const g0 = this.gig?.stop, q = this.benchS ? null : this.mission, s: Pick<Stop, 'x' | 'z' | 'yaw'> | null = q ? q.m.stops[q.r.stop] : this.benchS ? null : this.journey?.stop ?? g0 ?? null, w = !q && s && s === g0 && g0.wait ? { kind: g0.wait, x: g0.px, z: g0.pz, yaw: Math.atan2(g0.px - g0.x, g0.pz - g0.z) } : null, k = s ? Math.floor(s.x / CHUNK) + ',' + Math.floor(s.z / CHUNK) : ''; this.target.update(s, !!s && this.stream.has(s.x, s.z), this.stream.slots.get(k)?.lod, !s || s.yaw === undefined || inBay(parked(s, this.car.s)), this.origin.x, this.origin.z, now, w); }
  private idleAt = 0;
  /** One frame of the street: what stands around the car, the mirror of the wet road, the lamps in the air, and then the picture itself. */
  private picture(R: THREE.WebGLRenderer, dt: number) {
    const T = TIERS[this.ladder.at]; this.mats.plain(!!T.plain, this.scene); const G = this.stream.ground, O = this.origin, s = this.me, c = this.foot.out ? { x: s.x - O.x, y: s.y, z: s.z - O.z } : this.model.root.position, sz = R.getDrawingBufferSize(this.sz); this.post.setSize(sz.x, sz.y);
    this.surround.render(R, this.scene, c.x, c.y, c.z, T);
    // the plane of the road: a triangle of ground points ahead, behind and beside the car
    const wet = ENV.uWet.value; if (wet > 0.03) { const f = [Math.sin(s.yaw), -Math.cos(s.yaw)], h = (a: number, b: number) => G.height(s.x + f[0] * a - f[1] * b, s.z + f[1] * a + f[0] * b, s.y + 1.5), a = h(14, 0), b = h(-10, 0), l = h(2, -3), r = h(2, 3), sl = Math.max(-0.2, Math.min(0.2, (a - b) / 24)), cr = Math.max(-0.1, Math.min(0.1, (r - l) / 6)); this.roadUp.set(-f[0] * sl + f[1] * cr, 1, -f[1] * sl - f[0] * cr).normalize(); this.roadAt.set(s.x - O.x, h(0, 0) + 0.09, s.z - O.z); }
    this.mirror.render(R, this.scene, this.cam, this.roadAt, this.roadUp, wet, T); this.beams(T);
    const v = this.foot.out ? 0 : Math.abs(this.car.speed); this.post.rush += (Math.min(1, Math.max(0, (v - 9) / 26)) * (this.calm || this.camMode === 2 ? 0 : 1) - this.post.rush) * Math.min(1, dt * 3); this.mats.glow.uniforms.uHalo.value = T.bloom ? 0 : 1; SURF.uFine.value = this.ladder.at > 1 ? 1 : 0; R.shadowMap.needsUpdate = this.P.shadows > 0; this.post.render(R, this.scene, this.cam, T); R.setRenderTarget(null);
  }
  private sz = new THREE.Vector2(); private calm = matchMedia('(prefers-reduced-motion: reduce)').matches; private lampAt: { x: number; y: number; z: number; d: number }[] = [];
  /** Lamps whose light hangs in the air: the headlights of the player and of the nearest cars, and the closest street lamps. */
  private beams(T: Tier) {
    const P = this.post, w = this.weather, n = ENV.uLamp.value, O = this.origin, c = this.cam.position; P.clearBeams(); if (!T.beams) return; const air = 0.4 + 0.6 * Math.min(1, w.damp * 0.45 + w.rain * 0.7 + w.fog * 0.6);
    const hl = ENV.uHL.value, hd = ENV.uHD.value, night = Math.max(ENV.uNight.value, w.fog * 0.6, w.rain * 0.35); if (hl.w > 0 && night > 0.05) { const m = this.model, f = m.lampSpots.front, k = 0.32 * air * night * (hl.w > 1 ? 1.5 : 1), L = hl.w > 1 ? 30 : 19; for (const q of [-1, 1]) { if (m.lampSpots.dead && q < 0) continue; const x = f.x * q; P.beam(hl.x - hd.y * x, hl.z + f.y, hl.y + hd.x * x, hd.x * 0.997, -0.055, hd.y * 0.997, L, 0.2, k, k * 0.94, k * 0.82, 0.045); } }
    if (night > 0.05) for (const a of this.traffic.lights(c.x + O.x, c.z + O.z, 75, Math.min(4, T.beams >> 1))) { const k = 0.14 * air * night; P.beam(a.x - O.x, a.y + 0.7, a.z - O.z, a.dx * 0.997, -0.05, a.dz * 0.997, 15, 0.27, k, k * 0.95, k * 0.85, 0.05); }
    if (n < 0.05) return; if (this.shot++ % 15 === 0 || !this.lampAt.length) this.lampAt = this.stream.lampsNear(c.x + O.x, c.z + O.z, 150, T.beams); for (const l of this.lampAt) { const k = 0.2 * air * n * Math.min(1, (150 - l.d) / 40); if (k > 0) P.beam(l.x - O.x, l.y, l.z - O.z, 0, -1, 0, 8.6, 0.5, k, k * 0.66, k * 0.33, 0.035); }
    const u = ENV.uLampAt.value; for (let i = 0; i < 4; i++) { const l = this.lampAt[i]; l ? u[i].set(l.x - O.x, l.y, l.z - O.z, n) : u[i].set(0, -999, 0, 0); }
  }
  /** A picture of the player's own car, cut out, for the menu. */
  portrait(to: HTMLCanvasElement) { const r = new Showroom(), c = vehicleOf(useStore.getState().car); if (hasCar(c.model)) { r.show(c.model, lookOf(useStore.getState().looks, c), stateOf(useStore.getState().svc, c)); r.portrait(this.renderer, to); } r.dispose(); }
  private due = new Set<() => void>(); private fov0 = 60; private fov = 60; private slow = 0; private jolt = 0; private stopLamp = false; private rear: [number, number, number][] = [[0, 0, 0], [0, 0, 0]]; private fxAt = { x: NaN, z: 0 }; private spray: Wake[] = [];
  private effects(dt: number, v: ReturnType<Car['view']>, driving: boolean) {
    const s = this.car.s, far = !(Math.hypot(v.x - this.fxAt.x, v.z - this.fxAt.z) < 25); if (far) { this.fx.clear(v.x, v.z); this.fx.origin(this.origin.x, this.origin.z); } this.fxAt.x = v.x; this.fxAt.z = v.z;
    const amount = driving && s.grounded ? Math.min(1, Math.max(0, (s.slip - 1.5) / 4)) * (1 - 0.85 * Math.max(this.weather.wet, this.weather.cover)) : 0; if (amount > 0) [-0.76, 0.76].forEach((k, i) => { const w = this.rear[i]; w[0] = v.x - Math.sin(v.yaw) * 1.4 + Math.cos(v.yaw) * k; w[2] = v.z + Math.cos(v.yaw) * 1.4 + Math.sin(v.yaw) * k; w[1] = this.stream.ground.height(w[0], w[2], v.y + 0.5) + (s.onRoad ? 0.08 : 0); });
    this.fx.update(driving ? dt : 0, this.rear, amount, s.onRoad, v.yaw);
    // water thrown up behind the wheels, of this car and of the nearest others
    const wet = this.weather.damp * (1 - this.weather.cover); this.spray.length = 0; if (wet > 0.15) { if (s.grounded && Math.abs(this.car.speed) > 4) this.spray.push({ x: v.x - Math.sin(v.yaw) * 1.45, y: v.y, z: v.z + Math.cos(v.yaw) * 1.45, yaw: v.yaw, v: this.car.speed }); for (const a of this.traffic.wakes(v.x, v.z, 60, TIERS[this.ladder.at].beams >> 2)) this.spray.push(a); }
    this.fx.splash(driving ? dt : 0, this.spray, wet);
  }
  /** Share of the way from the car to the camera that is free of buildings. */
  private clear(x0: number, z0: number, x1: number, z1: number, y: number, dt: number) {
    const L = Math.hypot(x1 - x0, z1 - z0); let k = 1; for (let d = 1.6; d <= L; d += 0.6) if (this.stream.ground.walls(x0 + ((x1 - x0) * d) / L, z0 + ((z1 - z0) * d) / L, 0.5, y, this.hits).length) { k = Math.max(0.3, (d - 0.4) / L); break; }
    return (this.camK = k < this.camK ? k : Math.min(k, this.camK + dt * 0.8));
  }
  /** A change between walking and driving: the picture glides from the old place to the new one. */ private cut = { t: 1, p: new THREE.Vector3(), q: new THREE.Quaternion(), now: new THREE.Quaternion() }; private wasFoot = false;
  private view(v: ReturnType<Car['view']>, dt: number, phase: string, now: number) {
    const c = this.cam, K = this.cut, O = this.origin, walk = this.foot.watched && (phase === 'driving' || phase === 'paused'); if (walk !== this.wasFoot) { this.wasFoot = walk; K.t = Number.isNaN(this.camP.x) ? 1 : 0; K.p.set(c.position.x + O.x, c.position.y, c.position.z + O.z); K.q.copy(c.quaternion); }
    if (walk) this.walkCam(dt, now); else this.camera(v, dt, phase, now); if (K.t >= 1) return; K.t = Math.min(1, K.t + dt / 0.9); const e = K.t * K.t * (3 - 2 * K.t); K.now.copy(c.quaternion); c.quaternion.slerpQuaternions(K.q, K.now, e); K.now.set(K.p.x - O.x, K.p.y, K.p.z - O.z, 0); c.position.set(K.now.x + (c.position.x - K.now.x) * e, K.now.y + (c.position.y - K.now.y) * e, K.now.z + (c.position.z - K.now.z) * e);
  }
  /** Behind somebody who walks: turned with the mouse, and slowly by itself towards where they go. */
  private walkCam(dt: number, now: number) {
    const c = this.cam, w = this.foot.w, O = this.origin, d = this.input.drag, G = this.stream.ground; this.fov += (this.fov0 - this.fov) * (1 - Math.exp(-dt * 3)); if (Math.abs(c.fov - this.fov) > 0.02) { c.fov = this.fov; c.updateProjectionMatrix(); } if (Number.isNaN(this.camP.x)) this.camYaw = w.yaw;
    if (!d.active && now - d.last > 1600 && w.speed > 0.6 && !this.foot.board.busy) { this.camYaw += d.x; d.x = 0; d.y *= Math.exp(-dt * 1.5); let e = w.yaw - this.camYaw; e = Math.atan2(Math.sin(e), Math.cos(e)); if (Math.abs(e) < 2.5) this.camYaw += e * (1 - Math.exp(-dt * 1.3)); }
    const far = (this.foot.far ? 6.4 : 3.9) * this.input.zoom, a = this.camYaw + d.x, up = 1.75 + (this.foot.far ? 0.7 : 0) + d.y * far, back = far * this.clear(w.x, w.z, w.x - Math.sin(a) * far, w.z + Math.cos(a) * far, w.y + up, dt), tx = w.x - Math.sin(a) * back, tz = w.z + Math.cos(a) * back, ty = Math.max(w.y + up, G.height(tx, tz, w.y + 1) + 0.5);
    if (Number.isNaN(this.camP.x)) this.camP.set(tx - O.x, ty, tz - O.z); this.camP.x = tx - O.x; this.camP.z = tz - O.z; this.camP.y += (ty - this.camP.y) * (1 - Math.exp(-dt * 9)); c.position.copy(this.camP); c.lookAt(w.x - O.x + Math.sin(a) * 0.6, w.y + 1.32, w.z - O.z - Math.cos(a) * 0.6);
  }
  private camera(v: ReturnType<Car['view']>, dt: number, phase: string, now: number) {
    const c = this.cam, O = this.origin, px = v.x - O.x, pz = v.z - O.z, d = this.input.drag, sp = Math.hypot(v.vx, v.vz), fast = Math.min(1, Math.max(0, (sp - 4) / 42)), inCar = this.camMode === 2;
    // the faster, the wider the view
    { const run = phase === 'driving' || phase === 'paused', f = this.fov0 + (run ? fast * (this.calm ? 4 : inCar ? 7 : 15) : 0); this.fov += (f - this.fov) * (run ? 1 - Math.exp(-dt * 2.2) : 1); if (Math.abs(c.fov - this.fov) > 0.02) { c.fov = this.fov; c.updateProjectionMatrix(); } }
    if (phase === 'menu' || phase === 'boot' || (phase === 'loading' && !this.saveOn)) { this.menuT += dt; const a = v.yaw + 2.5 + Math.sin(this.menuT * 0.07) * 0.5, r = 8.5; c.position.set(px + Math.sin(a) * r, v.y + 1.9, pz - Math.cos(a) * r); c.lookAt(px - Math.cos(a) * -1.6, v.y + 1.3, pz - Math.sin(a) * -1.6); this.camP.set(NaN, 0, 0); return; }
    if (!d.active && now - d.last > 1600 && sp > 3) { const k = Math.exp(-dt * 2.5); d.x *= k; d.y *= k; }
    if (this.camMode === 2) { const a = v.yaw + d.x, e = 1.18 + v.bounce; c.position.set(px + Math.sin(v.yaw) * 0.45, v.y + e, pz - Math.cos(v.yaw) * 0.45); if (this.inside.group.visible || this.screen.mesh.visible) this.cabin.position.copy(c.position), this.cabin.rotation.set(v.pitch + v.dive, -v.yaw, v.roll + v.lean, 'YXZ'); c.lookAt(c.position.x + Math.sin(a) * 10, c.position.y + Math.sin(v.pitch + v.dive) * 10 - 0.3 - d.y * 6, c.position.z - Math.cos(a) * 10); return; }
    let e = v.yaw - this.camYaw; e = Math.atan2(Math.sin(e), Math.cos(e)); if (Number.isNaN(this.camP.x)) { this.camYaw = v.yaw; e = 0; } this.camYaw += e * (1 - Math.exp(-dt * (5 - 1.6 * fast)));
    // the camera hangs on a soft spring: pulling away it stays behind, braking it comes closer
    this.slow += (sp - this.slow) * (1 - Math.exp(-dt * 1.3)); if (Math.abs(sp - this.slow) > 15) this.slow = sp; const lag = Math.max(-1.1, Math.min(1.9, (sp - this.slow) * 0.42));
    const far = (this.camMode ? 9.6 : 6.3) * this.input.zoom + sp * 0.012 + lag, a = this.camYaw + d.x, up = (this.camMode ? 3.5 : 2.25) + d.y * far;
    const back = far * this.clear(v.x, v.z, v.x - Math.sin(a) * far, v.z + Math.cos(a) * far, v.y + up, dt), tx = px - Math.sin(a) * back, tz = pz + Math.cos(a) * back; let ty = v.y + up; ty = Math.max(ty, this.stream.ground.height(tx + O.x, tz + O.z, v.y + 1) + 0.9);
    if (Number.isNaN(this.camP.x)) this.camP.set(tx, ty, tz); this.camP.x = tx; this.camP.z = tz; this.camP.y += (ty - this.camP.y) * (1 - Math.exp(-dt * 7)); c.position.copy(this.camP); c.lookAt(px + Math.sin(a) * 3, v.y + 1.15, pz - Math.cos(a) * 3);
    if (!this.calm && phase === 'driving') { this.jolt += dt; const t = this.jolt, k = Math.max(0, fast - 0.04) * (this.car.s.grounded ? (this.car.s.onRoad ? 1 : 2.2) : 0.2); c.position.y += (Math.sin(t * 61) + Math.sin(t * 43.7 + 1) + Math.sin(t * 23.1)) * 0.0085 * k; c.rotateZ((Math.sin(t * 31.3) + Math.sin(t * 17.9 + 2)) * 0.0011 * k); c.rotateX(Math.sin(t * 52.3) * 0.0009 * k); }
  }
  private telemetry(dt: number, driving: boolean, now: number) {
    const s = this.me; this.adaptT += dt; this.hudT += dt; this.perfT += dt; this.saveT += dt; const n = this.fn; let sum = 0; for (let i = 0; i < n; i++) sum += this.frames[i]; const avg = n ? sum / n : 16;
    // judged only on the road: loading and menus say nothing about the graphics card
    if (!useStore.getState().auto) { this.ladder.reset(); if (this.sharp.scale < 1 && this.sharp.reset()) this.newSize = true; } else if (!driving || this.pendingSpawn) this.fresh = true; else if (this.fresh) { this.fresh = false; this.adaptT = -2; this.fn = this.fi = 0; }
    else if (this.adaptT > 1.5 && (n > 40 || (n > 3 && avg > 50))) { const w = this.host.clientWidth || innerWidth, h = this.host.clientHeight || innerHeight, ms = felt(this.frames, n, this.P.targetFps), slow = this.sharp.scale < 1 && this.ladder.at === 0; if (!slow && this.ladder.judge(ms, this.P.targetFps, this.adaptT)) this.fn = this.fi = 0; else if (this.sharp.judge(ms, w * h * fullRatio(w, h, devicePixelRatio, this.P.maxPx) ** 2, this.P, this.adaptT)) this.newSize = true; this.adaptT = 0; }
    if (this.follow && driving) { this.follow.update(s.x, s.z); if (this.lesson) this.lesson.refresh(); else if (this.follow.length - this.follow.s < 18 && !this.benchS && !((this.mission || this.journey || this.gig) && this.dest === this.taskDest)) { const b = Math.floor((this.trip * PER_KM * ARRIVAL) / 1000); this.clearRoute(); this.pay(b); set({ bonus: b }); this.toast('arrive'); if (this.trip > 500) useStore.getState().log.arrivals++; this.save(); } else this.guide(now, dt); }
    const sg = this.signals; if (this.hudT > 0.1) { this.hudT = 0; if (driving && !this.benchS && !this.pendingSpawn && !this.foot.out) { this.missionTick(now); this.journey?.tick(now); this.gig?.tick(now); } if (driving && !this.benchS && !this.lesson && !this.pendingSpawn && !useStore.getState().autopilot && !this.foot.out && this.run.m > 0) this.discover(); if (driving && !this.pendingSpawn) set({ foot: this.foot.view() }); { const r = this.lawful() && !this.foot.out ? this.police.eyes.next : null, v = this.police.view(), q = useStore.getState(); if (v || q.police) set({ police: v }); if (r || q.radar) set({ radar: r && { d: r.d, limit: r.radar.limit, over: Math.abs(this.car.speed * 3.6) > r.radar.limit + LEEWAY } }); } const whole = Math.floor((this.unpaid * PER_KM) / 1000); if (whole) { this.unpaid -= (whole * 1000) / PER_KM; this.pay(whole); } const me = this.own(); this.retune(); this.stopped = driving && !this.foot.out && !this.benchS && !this.lesson && !this.pendingSpawn && Math.abs(this.car.speed) < 0.6 ? this.stations.near.find((q) => inService(q, s.x, s.z)) ?? null : null; const v = this.car.speed, f = this.follow, r = this.route, ti = f && r ? r.turns.findIndex((q) => q.at > f.s + 2) : -1, t = ti < 0 ? null : r!.turns[ti], after = ti < 0 ? null : r!.turns[ti + 1] ?? null, rest = this.remaining(); set({ hud: { hour: this.goal ?? this.hour, speed: Math.abs(v * 3.6), fuel: me.c.fuel / me.v.fuel.capacity, fuelAmt: me.c.fuel, cond: condition(me.c), station: this.stopped?.id ?? -1, pumping: this.pump > 0, sky: this.weather.now, drift: this.car.s.drift > 0.4 && Math.abs(this.car.s.slip) > 2.5, gear: this.car.gear < 0 ? 'R' : this.car.gear === 0 ? 'N' : (useStore.getState().manual && !useStore.getState().autopilot ? 'M' : 'D') + this.car.gear, rpm: this.car.rpm, lamps: { lights: sg.lit, high: sg.beam, left: sg.left, right: sg.right, hazard: sg.hazard, wipers: sg.wipers, brake: this.stopLamp }, street: this.lastRoad.street, limit: this.lastRoad.limit, offroad: !this.car.s.onRoad && !this.foot.out, hasRoute: !!f, step: t, turnIn: t && f ? t.at - f.s : 0, then: t && after && after.at - t.at < 200 ? after : null, routing: this.rerouting || (!!f && f.off > 35), left: rest.left, eta: rest.eta }, benching: this.benchS ? Math.max(0.001, this.benchS.t / this.benchS.dur) : useStore.getState().benching }); if (useStore.getState().phase === 'loading') set({ progress: this.pendingSpawn ? this.stream.loadedFraction(this.pendingSpawn.x, this.pendingSpawn.z, 450) : 1 }); }
    if (this.perfT > 0.5) { this.perfT = 0; const i = this.renderer.info, st = this.stream.stats, q = Array.from(this.frames.slice(0, n)).sort((x, y) => x - y); set({ perf: { fps: 1000 / avg, ms: avg, p95: q[Math.floor(n * 0.95)] ?? 0, calls: i.render.calls, tris: i.render.triangles, scale: this.sharp.scale, w: this.canvas.width, h: this.canvas.height, chunks: st.chunks, pending: st.pending, heap: this.heap(), tex: st.texMB + this.P.facade ** 2 * 53e-6 + 0.6 + (this.P.shadows ** 2 * 4) / 1e6, geo: st.geoMB, hits: st.hits, misses: st.misses, traffic: this.traffic.agents.filter((q) => q.on).length } }); }
    if (this.saveT > 5) { this.saveT = 0; if (driving && !this.benchS) this.save(); if (driving && this.nav.stage === 1 && (s.x < -28000 || s.x > 44000 || s.z < -28000 || s.z > 12000)) this.nav.more(); }
  }
  ready(r = 450) { const ok = !this.pendingSpawn && (!this.lesson || this.lesson.ready) && this.stream.loadedFraction(this.me.x, this.me.z, r) >= 1; if (ok && this.lesson) { this.traffic.rebuild(); this.race?.begin(); } return ok; }   // the examiner needs the roads from the first metre
  dispose() { this.save(); this.foot.dispose(); this.radars.dispose(); clearTimeout(this.ticketT); this.people.dispose(); this.marks.dispose(); this.rows.dispose(); this.lesson?.dispose(); this.closeRoom(); this.dead = true; cancelAnimationFrame(this.raf); removeEventListener('resize', this.resize); removeEventListener('online', this.onOnline); document.removeEventListener('visibilitychange', this.onVis); this.input.dispose(); this.lamps.dispose(); this.inside.dispose(); this.drops.dispose(); this.screen.dispose(); this.sound.dispose(); this.nav.dispose(); this.stream.dispose(); this.stations.dispose(); this.infra.dispose(); this.target.dispose(); this.fx.dispose(); this.traffic.dispose(); this.mats.dispose(); this.post.dispose(); this.mirror.dispose(); this.surround.dispose(); this.renderer.dispose(); this.renderer.forceContextLoss(); this.canvas.remove(); }
}
