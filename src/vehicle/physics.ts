// Custom arcade car: fixed step, no rigid-body engine. World metres, yaw 0 = facing north (-z), positive = clockwise (right).
import type { Ground, Hit } from '../world/ground';

export interface Controls { throttle: number; brake: number; steer: number; hand: boolean; /** the brake was pressed anew since the last frame, even if the release fell between two frames */ again?: boolean; /** the driver leaves the gears to the car, whatever the player chose (autopilot) */ auto?: boolean }
export interface CarState { x: number; y: number; z: number; yaw: number; vx: number; vy: number; vz: number; yawRate: number; steer: number; /** slope of the road under the wheels: nose up, right side up */ pitch: number; roll: number; /** the body alone, on its springs: nose up, right side up */ dive: number; lean: number; bounce: number; grounded: boolean; onRoad: boolean; wheel: number; slip: number; impact: number; /** 0 gripping .. 1 fully sliding */ drift: number }
export const DT = 1 / 60, G = 9.81, /** m/s² that the engine takes when the driver lifts off */ COAST = 0.55;
export const SPEC = { wheelbase: 2.7, track: 1.56, halfLen: 2.25, halfWid: 0.92, engine: 7.2, top: 55, reverseTop: 9, brake: 12, roll: 0.16, drag: 0.0011, grip: 9.6, maxSteer: 0.6, offroad: 0 };
/** What differs from car to car; SPEC is the reference car. engine is m/s² from standstill, top is m/s before drag, offroad 0..1 is how little the car loses off the road. */
export interface Tune { engine: number; top: number; brake: number; grip: number; maxSteer: number; offroad: number; /** how quickly the steering answers, 1 = stock */ response?: number; /** the car drifts to one side by itself: share of full lock, right is positive */ pull?: number; /** 0 stock .. 1 best suspension: less body movement, more hold over crests, slides end sooner */ stability?: number }
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const newCar = (): CarState => ({ x: 0, y: 0, z: 0, yaw: 0, vx: 0, vy: 0, vz: 0, yawRate: 0, steer: 0, pitch: 0, roll: 0, dive: 0, lean: 0, bounce: 0, grounded: true, onRoad: true, wheel: 0, slip: 0, impact: 0, drift: 0 });
/** Maximum steering lock falls with speed so that lane changes stay controllable on a keyboard. */
export const steerLimit = (v: number, max = SPEC.maxSteer) => max / (1 + (v * v) / 130);

/** Speed at the rev limiter in each forward gear, as a share of the car's `top`. */
export const GEARS = [0.25, 0.43, 0.62, 0.8, 0.97, 1.2];
/** Share of the engine's pull left at these revs (1 = limiter). Within the power band there is no loss, so a well shifted manual matches the automatic. */
export const pull = (rev: number, gear: number) => (rev > 1 ? Math.max(0, 1 - (rev - 1) * 40) : rev < 0.38 && gear > 1 ? 0.3 + (0.7 * rev) / 0.38 : 1);
const SHIFT = 0.18, IDLE = 0.12;

export class Car {
  /** -1 reverse, 0 neutral, 1.. forward */ gear = 1; /** the player shifts */ manual = false; /** engine speed, 1 at the limiter */ rpm = IDLE; /** the brake pedal slows the car (in the automatic it can also mean reverse) */ braking = false; private cut = 0;
  private rev(gear: number) { return Math.abs(this.speed) / (gear < 0 ? SPEC.reverseTop : this.power.top * GEARS[gear - 1]); }
  /** Manual shift by one. Refused when it would wreck the engine or grind reverse; returns whether it happened. */
  shift(d: 1 | -1) {
    const g = this.gear + d, v = this.speed; if (!this.manual || g < -1 || g > GEARS.length || (g < 0 && v > 1.5) || (g === 1 && v < -1.5) || (d < 0 && g > 0 && this.rev(g) > 1.02)) return false; this.gear = g; this.cut = SHIFT; return true;
  }
  /** Into neutral, or back into a gear that suits the speed. */
  neutral() { if (this.gear) this.gear = 0; else if (this.speed < -1.5) this.gear = -1; else { this.gear = 1; while (this.gear < GEARS.length && this.rev(this.gear) > 0.85) this.gear++; } }
  s = newCar(); prev = newCar(); private hits: Hit[] = []; private acc = 0; private roadT = 0; private pv = 0; private rv = 0; private bv = 0; private thr = 0; private brk = 0; private reverse = true; /** last place on a road */ lastSafe = { x: 0, z: 0, yaw: 0 };
  /** share of the dry grip the weather leaves */ mu = 1; /** other cars as circles */ obstacles: { x: number; z: number; y: number; vx: number; vz: number; r: number; hit?: (ix: number, iz: number) => void }[] = [];
  /** performance of the chosen car */ power: Tune = SPEC; /** a knock: speed in m/s, and the direction the car was pushed in its own frame (forward, right), a unit vector */ onHit: ((v: number, along: number, side: number) => void) | null = null; /** a landing: falling speed in m/s */ onLand: ((v: number) => void) | null = null;
  constructor(public ground: Ground, private roadDist: (x: number, z: number) => number = () => 0) {}
  get speed() { const s = this.s; return s.vx * Math.sin(s.yaw) - s.vz * Math.cos(s.yaw); }
  place(x: number, z: number, yaw: number, y = Infinity) { this.s = { ...newCar(), x, z, yaw, y: this.ground.height(x, z, y) }; this.prev = { ...this.s }; this.acc = 0; this.pv = this.rv = this.bv = this.thr = this.brk = 0; this.reverse = true; this.gear = 1; this.cut = 0; this.rpm = IDLE; this.braking = false; this.lastSafe = { x, z, yaw }; }
  /** Advance by a variable frame time using fixed steps; returns the interpolation factor. */
  update(dt: number, c: Controls) { this.acc = Math.min(this.acc + dt, 0.25); while (this.acc >= DT) { this.prev = { ...this.s }; this.step(c); this.acc -= DT; } return this.acc / DT; }
  view(a: number): CarState { const p = this.prev, s = this.s, m = (u: number, v: number) => u + (v - u) * a; return { ...s, x: m(p.x, s.x), y: m(p.y, s.y), z: m(p.z, s.z), yaw: m(p.yaw, s.yaw), pitch: m(p.pitch, s.pitch), roll: m(p.roll, s.roll), dive: m(p.dive, s.dive), lean: m(p.lean, s.lean), bounce: m(p.bounce, s.bounce), wheel: m(p.wheel, s.wheel), steer: m(p.steer, s.steer) }; }

  step(c: Controls) {
    const s = this.s, S = SPEC, T = this.power, mu = this.mu, pullK = mu + (1 - mu) * Math.min(1, Math.hypot(s.vx, s.vz) / 25), quick = T.response ?? 1, firm = T.stability ?? 0, fx = Math.sin(s.yaw), fz = -Math.cos(s.yaw), rx = -fz, rz = fx;
    let vf = s.vx * fx + s.vz * fz, vl = s.vx * rx + s.vz * rz; const av = Math.abs(vf), v0 = vf;
    if (--this.roadT <= 0) { this.roadT = 10; s.onRoad = this.roadDist(s.x, s.z) < 0.6; }
    // pedals travel instead of snapping; the brake is quicker than the throttle
    this.thr += clamp(clamp(c.throttle, 0, 1) - this.thr, -8 * DT, 4.5 * DT); this.brk += clamp(clamp(c.brake, 0, 1) - this.brk, -12 * DT, 9 * DT); if (c.brake <= 0) this.brk = 0;
    // The brake only ever stops the car. Reverse needs a new press once it stands still.
    if (vf > 0.6) this.reverse = false; else if ((c.brake <= 0 || c.again) && av < 0.3) this.reverse = true;
    const manual = this.manual && !c.auto; if (c.auto && this.gear === 0) this.gear = 1;
    if (!manual && this.gear) {
      if (this.gear < 0) { if (c.throttle > 0 && vf > -0.4) this.gear = 1; } else if (c.brake > 0 && this.reverse && vf < 0.4) this.gear = -1;
      // a harder foot holds the gear longer and kicks down sooner; at full throttle every gear stays in the power band
      if (this.gear > 0) { const up = 0.62 + 0.33 * this.thr; while (this.gear < GEARS.length && this.rev(this.gear) > up) this.gear++; while (this.gear > 1 && this.rev(this.gear - 1) < up - 0.12) this.gear--; }
    }
    const free0 = this.gear === 0, rev = free0 ? 0 : this.rev(this.gear), backing = !manual && !free0 && this.reverse && vf <= 0.4; this.cut = Math.max(0, this.cut - DT); this.braking = c.brake > 0 && !backing;
    this.rpm += (Math.max(IDLE, free0 ? IDLE + this.thr * 0.8 : Math.min(1, rev), !free0 && this.gear === 1 ? IDLE + this.thr * 0.25 : 0) - this.rpm) * (1 - Math.exp(-DT * 14));
    // sliding starts with the handbrake and lives on while the throttle feeds it
    const side = Math.abs(vl); if (s.grounded && c.hand && av > 5) s.drift = Math.min(1, s.drift + DT * 4); else if (s.drift > 0 && c.throttle > 0.4 && side > 1.1 && av > 4.5 && c.brake <= 0) s.drift = Math.max(0.55, s.drift - DT * 0.25); else s.drift = Math.max(0, s.drift - DT * 1.9 * (1 + firm));
    const grip = T.grip * (s.onRoad ? 1 : 0.62 + 0.26 * T.offroad) * (1 - 0.6 * s.drift) * mu;
    // steering: quick to centre, slower to lock
    const want = clamp(c.steer + (T.pull ?? 0) * Math.min(1, av / 8), -1, 1) * steerLimit(av, T.maxSteer), rate = (Math.abs(want) < Math.abs(s.steer) || want * s.steer < 0 ? 3.6 : 2) * DT * T.maxSteer * quick / (1 + av / 28);
    s.steer += clamp(want - s.steer, -rate * 1.6, rate * 1.6);
    // surface under the wheels
    const hb = S.wheelbase / 2, ht = S.track / 2, H = (a: number, b: number) => this.ground.height(s.x + fx * a + rx * b, s.z + fz * a + rz * b, s.y);
    const fl = H(hb, -ht), fr = H(hb, ht), rl = H(-hb, -ht), rr = H(-hb, ht), gy = (fl + fr + rl + rr) / 4, sp = clamp((fl + fr - rl - rr) / (2 * S.wheelbase), -0.7, 0.7), sr = clamp((fr + rr - fl - rl) / (2 * S.track), -0.5, 0.5);
    if (s.grounded) {
      let a = 0; const thr = this.thr, br = this.brk;
      if (thr > 0 && !free0) a += this.gear < 0 && manual ? (vf > 0.4 ? -T.brake : -4.2 * Math.max(0, 1 - av / S.reverseTop)) * thr : vf < -0.4 ? T.brake * thr : (this.cut > 0 ? 0 : pull(rev, this.gear)) * T.engine * thr * Math.max(0, 1 - (av / T.top) ** 1.6) * (s.onRoad ? 1 : 0.7 + 0.25 * T.offroad) * pullK;   // low gears spin the wheels on a slippery road
      let resist = S.roll + S.drag * vf * vf + (s.onRoad ? 0 : (0.5 + av * 0.05) * (1 - 0.6 * T.offroad)) + (thr === 0 && br === 0 && !free0 ? COAST + (manual ? 1.1 * Math.min(1.2, rev) : 0) : 0);
      if (br > 0) { if (vf > 0.4) resist += T.brake * br * (s.onRoad ? 1 : 0.7 + 0.2 * T.offroad) * mu; else if (!backing) resist += T.brake * br; else a -= 4.2 * br * Math.max(0, 1 - av / S.reverseTop); }
      if (c.hand) resist += av < 4 ? 9 : (thr > 0.3 ? 1.6 : 4.5) * mu;
      a -= (G * sp) / Math.hypot(1, sp);
      vf += a * DT; const stop = resist * DT; if (Math.abs(vf) <= stop) vf = 0; else vf -= Math.sign(vf) * stop;
      if (thr === 0 && br === 0 && !free0 && Math.abs(vf) < 0.25 && Math.abs(sp) < 0.35) vf = 0;               // idle hold on slopes
      // yaw follows a kinematic bicycle, capped by available grip
      let yr = (vf / S.wheelbase) * Math.tan(s.steer); const cap = (grip * (c.hand ? 2.1 : 1.02)) / Math.max(3, av); yr = clamp(yr, -cap, cap);
      if (s.drift > 0) { const slipA = Math.atan2(vl, Math.max(2, av)), swing = clamp(s.steer / steerLimit(av), -1, 1) * 1.85 + slipA * 2.1; yr += (swing - yr) * s.drift * clamp((av - 3) / 5, 0, 1); }   // the tail swings out; the slide angle pulls it back, so counter-steering catches it
      s.yawRate += (yr - s.yawRate) * (1 - Math.exp(-DT * (13 * quick - 8 * s.drift)));
      vl -= G * sr * 0.25 * (1 - 0.6 * firm) * DT; const lat = grip * DT * 1.15 * (1 + 0.25 * firm); vl = Math.abs(vl) <= lat ? 0 : vl - Math.sign(vl) * lat;
    } else s.yawRate *= 0.995;
    s.slip = Math.abs(vl) + (c.hand && av > 4 ? 2 : 0) + (this.brk > 0.8 && av > 9 ? 1.6 : 0);
    s.vx = fx * vf + rx * vl; s.vz = fz * vf + rz * vl; s.yaw += s.yawRate * DT;
    const nyaw = s.yaw, fx2 = Math.sin(nyaw), fz2 = -Math.cos(nyaw);
    // rotating the grounded velocity with the body is what tyres do; sideways remainder is slip
    if (s.grounded) { const k = (1 - Math.min(1, Math.abs(vl) / 14)) * (1 - s.drift); const d = vf; s.vx += (fx2 * d - rz * 0 - (fx * d)) * k; s.vz += (fz2 * d - fz * d) * k; }
    s.x += s.vx * DT; s.z += s.vz * DT;
    // vertical: follow the surface, leave it over crests, settle back on landing
    let ny = this.ground.height(s.x + fx2 * hb, s.z + fz2 * hb, s.y) * 0.5 + this.ground.height(s.x - fx2 * hb, s.z - fz2 * hb, s.y) * 0.5, mid = this.ground.height(s.x, s.z, s.y); ny = Math.max(ny, mid - 0.09); void gy;   // the belly must clear a crest
    const free = s.y + s.vy * DT - 0.5 * G * DT * DT;
    if (s.grounded ? free <= ny + (0.06 + av * 0.0012) * (1 + firm) : free <= ny) {
      if (!s.grounded) { const im = Math.max(0, -s.vy); this.bv -= Math.min(1.6, im * 0.22) * (1 - 0.5 * firm); s.impact = Math.max(s.impact, im * 0.5); if (im > 1) this.onLand?.(im); }
      const nv = (ny - s.y) / DT; const lim = 1 + av * 0.45; s.vy = clamp(nv, -lim, lim); s.y = ny; s.grounded = true;
    } else { s.vy -= G * DT; s.y = free; s.grounded = false; }
    this.collide();
    // the wheels follow the road closely; only the body leans, on spring-damped weight transfer
    const acc = (vf - v0) / DT, soft = 1 - 0.55 * firm, tp = clamp(acc * 0.003, -0.03, 0.022) * soft, tr = clamp(s.yawRate * vf * 0.0045, -0.045, 0.045) * soft, k = 1 - Math.exp(-DT * 30);
    if (s.grounded) { s.pitch += (Math.atan(sp) - s.pitch) * k; s.roll += (Math.atan(sr) - s.roll) * k; } else { s.pitch *= 0.995; s.roll *= 0.995; }
    this.pv += ((tp - s.dive) * 170 - this.pv * 20) * DT; s.dive += this.pv * DT; this.rv += ((tr - s.lean) * 170 - this.rv * 20) * DT; s.lean += this.rv * DT;
    this.bv += (-s.bounce * 190 - this.bv * 15) * DT; s.bounce = clamp(s.bounce + this.bv * DT, -0.13, 0.13);
    s.wheel += (vf * DT) / 0.33;
    if (s.grounded && s.onRoad && Math.abs(vf) > 2) this.lastSafe = { x: s.x, z: s.z, yaw: s.yaw };
    if (!Number.isFinite(s.x + s.y + s.z + s.yaw + s.vx + s.vz)) this.place(this.lastSafe.x, this.lastSafe.z, this.lastSafe.yaw);
  }
  private collide() {
    const s = this.s, R = SPEC.halfWid + 0.03;
    for (let pass = 0; pass < 2; pass++) for (const o of [1.32, 0, -1.32]) {
      const fx = Math.sin(s.yaw), fz = -Math.cos(s.yaw), px = s.x + fx * o, pz = s.z + fz * o;
      this.ground.walls(px, pz, R, s.y, this.hits); let h: Hit | null = null; for (const q of this.hits) if (!h || q.depth > h.depth) h = q;
      if (h) this.push(h.nx, h.nz, h.depth, o, 0, 0, 0.18, 1);
      for (const b of this.obstacles) { const dx = px - b.x, dz = pz - b.z, d = Math.hypot(dx, dz), r = R + b.r; if (d < r && d > 1e-4 && Math.abs(b.y - s.y) < 2.5) { const j = this.push(dx / d, dz / d, r - d, o, b.vx, b.vz, 0.1, 0.75); if (j > 0) b.hit?.((-dx / d) * j, (-dz / d) * j); } }
    }
  }
  /** Positional correction plus an impulse with friction and a yaw kick; returns the closing speed. */
  private push(nx: number, nz: number, depth: number, arm: number, ox: number, oz: number, rest: number, /** share of the blow this car takes: another car gives way, a wall does not */ share: number) {
    const s = this.s; s.x += nx * depth; s.z += nz * depth; const rvx = s.vx - ox, rvz = s.vz - oz, vn = rvx * nx + rvz * nz; if (vn >= 0) return 0;
    s.vx -= nx * vn * (1 + rest); s.vz -= nz * vn * (1 + rest); const tx = -nz, tz = nx, vt = s.vx * tx + s.vz * tz, f = clamp(vt, vn * 0.25, -vn * 0.25); s.vx -= tx * f; s.vz -= tz * f;
    const fx = Math.sin(s.yaw), fz = -Math.cos(s.yaw); s.yawRate += clamp((fx * nz - fz * nx) * arm * -vn * 0.16, -1.6, 1.6) * (1 - 0.35 * (this.power.stability ?? 0)); s.impact = Math.max(s.impact, -vn); this.onHit?.(-vn * share, fx * nx + fz * nz, fx * nz - fz * nx); return -vn;
  }
}
