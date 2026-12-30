import { audio, cues, dance, seated, song } from '../audio/play';
import { type Dancer, type Move } from '../audio/dance';
import { wanted } from '../audio/settings';
import { kvSet } from '../core/idb';
import { type FootView, useStore } from '../core/store';
import type { Game } from '../game/Game';
import { CarModel, hasCar, loadCars } from '../vehicle/carModel';
import { lookOf } from '../vehicle/customization';
import type { DoorSpec, Side } from '../vehicle/door';
import { type VehicleId, vehicleOf } from '../vehicle/registry';
import { stateOf } from '../vehicle/service';
import { seen } from '../world/pbr';
import { Board, type CarAt, fromCar, stand, toCar } from './board';
import { Bubbles } from './bubbles';
import { Figure } from './figure';
import { Owners } from './npc';
import { type ClipName, CLIPS, type Emote } from './rig';
import { BODY, RUN, shove, type Solid, WALK, Walker } from './walker';
import { words } from './words';
import { CLOSE, kerb, NEAR, nearest, type Parked, without } from './yard';

const REACH = 2.6, LIFT = 0.07;
const set = (p: Parameters<ReturnType<typeof useStore.getState>['set']>[0]) => useStore.getState().set(p);
/** Everything about being outside the car: the player as a figure, getting in and out, the player's other cars and the people who react. Game asks it where the player is. */
export class Foot {
  w: Walker; board = new Board(0.97); fig!: Figure; owners: Owners; bubbles = new Bubbles(); /** cars of the player that stand near, as full meshes */ models = new Map<VehicleId, CarModel>(); emote: Emote | null = null; far = false; /** how much faster or slower the clip runs, so that whole rounds fit the sound */ private pace = 1; private voiced = false; private idleT = 0; private stepT = 0; private honkT = 0; private scareT = 0; private loading = new Set<string>(); private into: 'own' | VehicleId = 'own'; private solids: Solid[] = []; private yardT = 0; private retry = false; private dizzy = 0; /** the box of the player's car, for whoever walks */ private carBox: Solid = { x: 0, y: 0, z: 0, yaw: 0 };
  constructor(private g: Game) {
    this.w = new Walker(g.stream.ground); this.board.go('seated'); dance.dancer = this.dancer; this.owners = new Owners(g.stream.ground, g.traffic, true, Math.random, (shut, x, z) => this.heard((k) => g.sound.doorway(shut, k), x, z, 28)); this.owners.max = g.P.id === 'low' ? 1 : 2; seen(this.owners.group); this.hero(); g.scene.add(this.owners.group, this.bubbles.group);
  }
  /** Not in the driver's seat: walking, or getting in or out. */ get out() { return this.board.stage !== 'seated'; }
  /** The camera looks at the figure, not at the car. */ get watched() { return this.out && this.board.stage !== 'shut'; }
  private heard(f: (near: number) => void, x: number, z: number, r: number) { if (useStore.getState().mute) return; const m = this.g.me, k = 1 - Math.hypot(x - m.x, z - m.z) / r; if (k > 0) f(k); }
  /** Human or cockroach. */
  hero() { const h = useStore.getState().hero; if (this.fig?.hero === h) return; const old = this.fig?.now; this.fig?.dispose(); this.fig = new Figure(h, this.g.P.shadows > 0); seen(this.fig.root); this.board.tall = this.fig.tall; this.fig.play(old && old !== 'jump' ? old : 'idle', 0); }
  /** Back in the seat at once: a new start, a lesson, a test. */
  reset() { this.board.go('seated'); this.into = 'own'; this.stopEmote(); song.stop(); this.fig.root.visible = false; this.bubbles.clear(); this.owners.clearAll(); set({ foot: null, wheel: false }); this.g.model.swing(-1, 0); for (const m of this.models.values()) m.dispose(); this.models.clear(); this.yardT = 0; /* made anew, with the look and the dents of now */ }
  /** Start on foot, from a saved game. */
  begin(x: number, z: number, yaw: number) { this.w.place(x, z, yaw); this.board.go('free'); }
  private door(id: 'own' | VehicleId): { m: CarModel; d: DoorSpec; c: { x: number; y: number; z: number; yaw: number } } | null { const m = id === 'own' ? this.g.model : this.models.get(id), c = id === 'own' ? this.g.car.s : useStore.getState().yard.find((p) => p.id === id); return m?.door && c ? { m, d: m.door, c } : null; }
  /** Is there room to stand beside that door? */
  private room(c: CarAt, d: DoorSpec, side: Side) { const G = this.g.stream.ground, s = stand(d, side), p = { ...toCar(c, s.x, s.z), y: c.y }; if (G.walls(p.x, p.z, BODY * 0.8, c.y, []).length || G.water(p.x, p.z, c.y) || Math.abs(G.height(p.x, p.z, c.y + 0.6) - c.y) > 1) return false; const q = { ...p }; shove(q, BODY * 0.7, this.solids.filter((o) => Math.hypot(o.x - c.x, o.z - c.z) > 0.5)); return Math.hypot(q.x - p.x, q.z - p.z) < 0.1; }
  private side(c: CarAt, d: DoorSpec): Side | 0 { return this.room(c, d, -1) ? -1 : this.room(c, d, 1) ? 1 : 0; }

  // ---------------------------------------------------------------- the E key
  /** Get out, get in, or see who is inside. */
  use() {
    if (!this.out) return this.leave(); if (this.board.stage === 'walk') { this.board.go('free'); return; } if (this.board.busy) return; const c = this.target(); if (!c) return this.g.toast('fNoCar');
    if (c.kind === 'own') return this.enter(c.id); if (c.kind === 'load') return this.g.toast('fLoad'); if (c.kind === 'busy') { c.react(); void cues.play('talk'); return; }
    this.g.toast('fLocked'); this.heard(() => this.g.sound.chirp(), c.x, c.z, 20); c.react();
  }
  leave() {
    const g = this.g; if (g.lesson || g.benchS || g.pendingSpawn) return; if (g.mission) return g.toast('fTask'); if (Math.abs(g.car.speed) > 1.5 || !g.car.s.grounded) return g.toast('fHalt'); this.gather(); const d = g.model.door; if (!d) return; const side = this.side(g.car.s, d); if (!side) return g.toast('fNoRoom');
    g.parkCar(); this.into = 'own'; this.board.leave(side); this.stopEmote(); void audio.load(dance.sound()); song.fresh(); this.sit(); if (!useStore.getState().mute) g.sound.doorway(false); set({ autopilot: false }); g.save();
  }
  enter(id: 'own' | VehicleId) { const q = this.door(id); if (!q) return this.g.toast('fLoad'); this.gather(); const side = this.side(q.c, q.d); if (!side) return this.g.toast('fNoRoom'); this.stopEmote(); this.into = id; this.retry = false; this.w.stuck = 0; this.board.enter(q.d, side, fromCar(q.c, this.w.x, this.w.z)); }
  /** What the E key means here. */
  private target(): { kind: 'own'; id: 'own' | VehicleId; name: string } | { kind: 'load'; name: string } | { kind: 'busy' | 'locked'; x: number; z: number; react: () => void } | null {
    const { x, y, z } = this.w, st = useStore.getState(), own: { id: 'own' | VehicleId; x: number; y: number; z: number; yaw: number; name: string }[] = [{ ...this.g.car.s, id: 'own', name: vehicleOf(st.car).name }, ...st.yard.map((p) => ({ ...p, name: vehicleOf(p.id).name }))], m = nearest(own, x, y, z, REACH); if (m) return m.id === 'own' || this.models.has(m.id) ? { kind: 'own', id: m.id, name: m.name } : { kind: 'load', name: m.name };
    const roach = st.hero === 'roach', lang = st.lang, n = nearest(this.owners.cars, x, y, z, REACH); if (n) { const inside = Owners.inside(n), mine = !!n.who && Math.hypot(n.who.x - x, n.who.z - z) < 14; return { kind: inside ? 'busy' : 'locked', x: n.x, z: n.z, react: () => { if (inside) this.bubbles.say(words(lang, roach ? 'busyRoach' : 'busy'), () => ({ x: n.x, y: n.y + 1.75, z: n.z })); else { n.flash = 1.2; if (mine) { n.upset = 2.6; this.bubbles.say(words(lang, 'mine'), () => (n.who ? { x: n.who.x, y: n.who.y + 2, z: n.who.z } : null)); } } if (inside) this.heard((k) => this.g.sound.honk(k), n.x, n.z, 30); } }; }
    const a = nearest(this.g.traffic.agents.filter((q) => q.on), x, y, z, REACH); if (a) return { kind: 'busy', x: a.x, z: a.z, react: () => { a.stun = Math.max(a.stun, 1.6); this.bubbles.say(words(lang, roach ? 'busyRoach' : 'busy'), () => (a.on ? { x: a.x, y: a.y + 1.75, z: a.z } : null)); this.heard((k) => this.g.sound.honk(k), a.x, a.z, 30); } };
    const s = this.g.stood(x, z, 9), p = nearest(s, x, y, z, REACH); return p ? { kind: 'locked', x: p.x, z: p.z, react: () => {} } : null;
  }

  // ---------------------------------------------------------------- the wheel of movements
  wheel(on = !useStore.getState().wheel) { if (on && (!this.out || this.board.busy)) { if (!this.out) this.g.toast('fOutFirst'); return; } set({ wheel: on }); }
  /** Play a movement; the running one again stops it. */
  act(e: Emote) { set({ wheel: false }); if (!this.out || this.board.busy) return; if (e === 'jump') { this.stopEmote(); this.jump(); return; } void dance.toggle(e); }
  /** Sound and length come from the dance (src/audio/dance.ts); the figure only moves. */
  private dancer: Dancer = { startEmote: (e: Move, sec) => { if (!this.out || this.board.busy || this.w.air) return false; const c = CLIPS[e].sec; this.emote = e; this.idleT = 0; this.pace = (c * Math.max(1, Math.round(sec / c))) / sec; return true; }, stopEmote: () => { this.emote = null; } };
  stopEmote() { if (!this.emote) return; this.emote = null; dance.interrupted(); }
  jump() { if (this.out && !this.board.busy && this.w.jump()) { this.idleT = 0; void cues.play('jump'); if (this.emote && this.emote !== 'panic') this.stopEmote(); } }

  // ---------------------------------------------------------------- the player's other cars
  /** Have one of the player's cars brought to the street here. */
  async bring(id: VehicleId): Promise<'' | 'fNoSpot' | 'fCrowd' | 'fFail'> {
    const g = this.g, st = useStore.getState(), here = this.g.me; if (g.lesson || g.benchS) return 'fNoSpot'; if (st.car !== id && st.yard.filter((p) => p.id !== id && Math.hypot(p.x - here.x, p.z - here.z) < CLOSE).length >= NEAR) return 'fCrowd'; if (st.car === id && !this.out) return 'fNoSpot';
    await loadCars(import.meta.env.BASE_URL, [vehicleOf(id).model]); if (!hasCar(vehicleOf(id).model)) return 'fFail'; this.gather(); const p = kerb(g.stream.ground, here.x, here.z, 6, 42, st.car === id ? this.solids.slice(1) : this.solids); if (!p) { g.trimCars(); return 'fNoSpot'; }
    if (st.car === id) { g.car.place(p.x, p.z, p.yaw); g.parkCar(); } else this.keep([...without(st.yard, id) as Parked[], { id, ...p, y: g.stream.ground.height(p.x, p.z, Infinity) }]); this.yard(1); g.save(); return '';
  }
  keep(yard: Parked[]) { set({ yard }); void kvSet('yard', yard); }
  /** Meshes for the cars that stand near; the rest are only numbers. */
  private yard(dt: number) {
    const g = this.g, st = useStore.getState(), m = g.me; this.yardT -= dt; if (this.yardT <= 0) {
      this.yardT = 0.5; const near = st.yard.map((p) => ({ p, d: Math.hypot(p.x - m.x, p.z - m.z) })).filter((q) => q.d < CLOSE + (this.models.has(q.p.id) ? 25 : 0)).sort((a, b) => a.d - b.d).slice(0, NEAR + 1).map((q) => q.p); let gone = false;
      for (const [id, c] of this.models) if (!near.some((p) => p.id === id)) { c.dispose(); this.models.delete(id); gone = true; } if (gone) g.trimCars();
      for (const p of near) { const v = vehicleOf(p.id); if (!hasCar(v.model)) { if (!this.loading.has(p.id)) { this.loading.add(p.id); void loadCars(import.meta.env.BASE_URL, [v.model]).then(() => this.loading.delete(p.id)); } continue; } let c = this.models.get(p.id); if (!c) { c = new CarModel(v.model, { cast: g.P.shadows > 0, look: lookOf(st.looks, v) }); c.damage(stateOf(st.svc, v)); this.models.set(p.id, c); g.scene.add(seen(c.root)); g.trimCars(); }
        const G = g.stream.ground, fx = Math.sin(p.yaw), fz = -Math.cos(p.yaw), H = (a: number, b: number) => G.height(p.x + fx * a - fz * b, p.z + fz * a + fx * b, p.y + 3), f = H(1.35, 0), r = H(-1.35, 0), l = H(0, -0.78), q = H(0, 0.78); p.y = (f + r) / 2; c.pose(p.yaw, Math.atan((f - r) / 2.7), Math.atan((q - l) / 1.56), 0, 0, 0, false); }
    }
    for (const p of st.yard) this.models.get(p.id)?.root.position.set(p.x - g.origin.x, p.y + 0.05, p.z - g.origin.z);
  }
  /** Models that have to stay in memory. */ refs() { return [...this.models.keys(), ...this.loading].map((id) => vehicleOf(id).model); }
  /** Everything a walker cannot go through: the player's car first, then the others near. */
  private gather() { const g = this.g, s = g.car.s, m = this.w; Object.assign(this.carBox, { x: s.x, y: s.y, z: s.z, yaw: s.yaw }); this.solids.length = 0; this.solids.push(this.carBox); for (const p of useStore.getState().yard) if (Math.hypot(p.x - m.x, p.z - m.z) < 90) this.solids.push(p); for (const o of this.owners.cars) this.solids.push(o); for (const a of g.traffic.agents) if (a.on && Math.hypot(a.x - m.x, a.z - m.z) < 60) this.solids.push(a); }

  // ---------------------------------------------------------------- one frame
  /** `cam` is the direction the camera looks in, for walking. */
  update(dt: number, driving: boolean, cam: number) {
    const g = this.g, st = useStore.getState(), free = driving && !g.lesson && !g.benchS && !g.pendingSpawn; this.hero(); if (!g.lesson && !g.benchS) this.yard(dt); else for (const m of this.models.values()) m.root.visible = false; if (!g.lesson && !g.benchS) for (const m of this.models.values()) m.root.visible = !g.pendingSpawn;
    if (driving || g.lesson || st.phase === 'menu') { if (!this.out) Object.assign(this.w, { x: g.car.s.x, y: g.car.s.y, z: g.car.s.z }); if (free) this.gather(); this.owners.update(dt, g.me, this.solids, free && st.phase === 'driving', g.origin.x, g.origin.z); }
    if (this.out && free && g.stream.has(this.w.x, this.w.z)) this.live(dt, cam);
    // after a change of cars: the one just taken is no obstacle to itself
    g.traffic.solids = free ? [...useStore.getState().yard.filter((p) => Math.hypot(p.x - g.me.x, p.z - g.me.z) < 220), ...this.owners.cars] : []; g.traffic.walker = free && this.out ? this.w : null;
    song.play((driving || st.phase === 'paused') && this.out && !this.emote && !['walk', 'open', 'in', 'shut'].includes(this.board.stage), !st.mute && wanted(st.audio, 'meme'), !driving);
    this.draw(dt); this.bubbles.update(driving ? dt : 0, g.origin.x, g.origin.z, g.cam.position);
  }
  private live(dt: number, cam: number) {
    const g = this.g, b = this.board, w = this.w, I = g.input, st = useStore.getState(), open = !st.map; let x = 0, z = 0, top = WALK; const mx = open ? (I.on('right') ? 1 : 0) - (I.on('left') ? 1 : 0) : 0, mz = open ? (I.on('gas') ? 1 : 0) - (I.on('brake') ? 1 : 0) : 0;
    if (b.stage === 'walk') {
      if (mx || mz) { b.go('free'); } else {
        const q = this.door(this.into); if (!q) { b.go('free'); return; } const box = this.into === 'own' ? this.carBox : (useStore.getState().yard.find((p) => p.id === this.into) ?? null), to = toCar(q.c, b.path[0].x, b.path[0].z), dx = to.x - w.x, dz = to.z - w.z, d = Math.hypot(dx, dz), last = b.path.length === 1; if (d < (last ? 0.09 : 0.3)) { b.path.shift(); if (last) { w.speed = 0; w.vx = w.vz = 0; b.go('open'); if (!st.mute) g.sound.doorway(false); } return; }
        top = last && d < 1.2 ? Math.max(0.5, d * 2.2) : 2.7; w.update(dt, dx / d, dz / d, Math.min(top, d / Math.max(dt, 0.008)), this.solids, box); b.t += dt; if (w.stuck > 0.9 || b.t > 14) { if (!this.retry && this.room(q.c, q.d, -b.side as Side)) { this.retry = true; w.stuck = 0; b.enter(q.d, -b.side as Side, fromCar(q.c, w.x, w.z)); } else { b.go('free'); g.toast('fNoRoom'); } } this.steps(dt); return;
      } }
    if (b.busy) {
      const was = this.door(this.into); const s = b.update(dt); if (s === 'in') void cues.play('enter'); if (s === 'out') void cues.play('exit'); if (s === 'seated' || s === 'free') { if (!st.mute) g.sound.doorway(true); }
      if (was && b.stage !== 'seated') { const p = b.show(was.d), q = toCar(was.c, p.x, p.z); w.x = q.x; w.z = q.z; w.yaw = was.c.yaw + p.turn; w.speed = 0; if (b.stage === 'free') { const S = stand(was.d, b.side), e = toCar(was.c, S.x, S.z); w.place(e.x, e.z, was.c.yaw + (-b.side * Math.PI * 0.75) / 2, was.c.y + 0.8); } else w.y = was.c.y; }
      if (b.stage === 'seated') this.taken(); return;
    }
    // panic without a plan: round and round
    if (this.emote === 'panic' && !mx && !mz) { this.dizzy += dt * 2; x = Math.sin(this.dizzy); z = -Math.cos(this.dizzy); } else this.dizzy = w.yaw;
    if (mx || mz) { x = Math.sin(cam) * mz + Math.cos(cam) * mx; z = -Math.cos(cam) * mz + Math.sin(cam) * mx; if (this.emote && this.emote !== 'panic') this.stopEmote(); if (st.wheel) set({ wheel: false }); } if (I.on('run') || this.emote === 'panic') top = RUN; const air = w.air; w.update(dt, x, z, top, this.solids); if (air && !w.air) void cues.play('land'); this.steps(dt);
    if (this.idleT < 7) this.voiced = false; this.idleT = w.speed > 0.2 || this.emote || w.air ? 0 : this.idleT + dt; this.others(dt);
  }
  private steps(dt: number) { const w = this.w; if (w.air || w.speed < 0.4) { this.stepT = 0.1; return; } this.stepT -= dt * w.speed; if (this.stepT <= 0) { const run = w.speed > 3.4; this.stepT = run ? 1.45 : 0.78; void cues.play(run ? 'runStep' : 'step'); } }
  /** Drivers who have to wait for somebody on the road say so; people make room for a cockroach. */
  private others(dt: number) {
    const st = useStore.getState(), w = this.w; this.honkT -= dt; this.scareT -= dt; if (!st.reacts) return; if (this.honkT <= 0) for (const a of this.g.traffic.agents) if (a.on && a.v < 0.5 && a.wait > 1.6 && Math.hypot(a.x - w.x, a.z - w.z) < 8.5 && (w.x - a.x) * Math.sin(a.yaw) - (w.z - a.z) * Math.cos(a.yaw) > 1.5) { this.honkT = 5; this.heard((k) => this.g.sound.honk(k, 0.5), a.x, a.z, 40); this.bubbles.say(words(st.lang, 'road'), () => (a.on ? { x: a.x, y: a.y + 1.75, z: a.z } : null)); break; }
    const o = this.owners.cars.find((q) => q.who && q.upset <= 0 && Math.hypot(q.who.x - w.x, q.who.z - w.z) < 3.2); if (o && st.hero === 'roach' && this.scareT <= 0) { o.upset = 1.8; this.scareT = 6; void cues.play('npcReact'); this.bubbles.say(words(st.lang, 'roach'), () => (o.who ? { x: o.who.x, y: o.who.y + 2, z: o.who.z } : null)); }
  }
  /** Somebody on the pavement saw the player come. */
  noticed(p: { x: number; y: number; z: number; on: boolean }) { const st = useStore.getState(); if (this.scareT > 0) return; this.scareT = 3.5; void cues.play('npcReact'); this.bubbles.say(words(st.lang, 'roach'), () => (p.on ? { x: p.x, y: p.y + 2, z: p.z } : null)); }
  get scary() { const s = useStore.getState(); return this.out && s.reacts && s.hero === 'roach'; }
  /** In the seat with the door shut: this is the car to drive now. */
  private taken() { if (this.into !== 'own') this.g.swapCar(this.into); this.into = 'own'; this.stopEmote(); set({ foot: null }); seated(); this.g.wake(); this.g.save(); }
  /** The figure goes into the car, so that it leans with it. */
  private sit() { this.fig.root.visible = true; }
  private draw(dt: number) {
    const g = this.g, f = this.fig, b = this.board, r = f.root, st = useStore.getState(), q = this.door(this.into); for (const [id, m] of this.models) if (id !== this.into) m.swing(-1, 0); if (this.into !== 'own') g.model.swing(-1, 0); q?.m.swing(b.side, b.door);
    const inCar = b.stage !== 'free' && b.stage !== 'walk'; if (inCar && q) {
      const p = b.show(q.d), up = b.stage === 'seated' ? q.m.body : q.m.root; if (r.parent !== up) up.add(r); r.position.set(p.x, p.y, p.z); r.rotation.y = -p.turn; r.scale.setScalar(p.scale); r.visible = b.stage !== 'seated' || (!g.pendingSpawn && (st.phase === 'driving' || st.phase === 'paused') && !!q.m.look && q.m.look.tint < 0.9); if (r.visible) { f.play(p.clip, b.stage === 'seated' ? 0.25 : 0.14); f.update(dt); } return;
    }
    if (r.parent !== g.scene) g.scene.add(r); const w = this.w; r.visible = !g.pendingSpawn; r.scale.setScalar(1); r.position.set(w.x - g.origin.x, w.y + LIFT, w.z - g.origin.z); r.rotation.y = -w.yaw; const v = w.speed; let c: ClipName = 'idle', k = 1;
    if (w.air) c = this.emote === 'panic' ? 'panic' : 'jump'; else if (this.emote && !(this.emote === 'panic' && v < 0.2)) { c = this.emote; k = this.pace; } else if (v > 3.2) { c = 'run'; k = v / 5.3; } else if (v > 0.25) { c = 'walk'; k = v / 1.6; } else if (this.idleT > 7) { c = 'funny'; if (!this.voiced) void cues.play('idle'); this.voiced = true; if (this.idleT > 12) this.idleT = 0; } f.play(c, c === 'jump' ? 0.08 : 0.18, k); f.update(dt);
  }
  /** For the screen. */
  view(): FootView | null { if (!this.out) return null; const b = this.board; if (b.busy) return { stage: b.stage, prompt: b.stage === 'walk' ? 'stop' : '', name: '', emote: null, speed: 0 }; const t = this.target(); return { stage: b.stage, prompt: t ? (t.kind === 'load' ? 'load' : t.kind) : '', name: t && 'name' in t ? t.name : '', emote: this.emote, speed: this.w.speed }; }
  dispose() { if (dance.dancer === this.dancer) { dance.stop(); dance.dancer = null; song.stop(); } this.fig.dispose(); this.owners.dispose(); this.bubbles.dispose(); for (const m of this.models.values()) m.dispose(); this.models.clear(); }
}
