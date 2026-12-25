import { describe, expect, it } from 'vitest';
import { COURSES } from '../src/school/courses';
import { type Driver, Examiner, type World } from '../src/school/examiner';
import { type LessonId, LESSONS, lessonOf } from '../src/school/lessons';
import { COST, type Deed, DEEDS, type Fault, FAULTS, type Judge } from '../src/school/marks';
import { ParkTask } from '../src/school/parking';
import { cleanProgress, nextLesson, type Progress, record } from '../src/school/progress';
import { Session, starsOf } from '../src/school/session';
import { DEED, FAULT, LESSON, PARK, UI, WHY } from '../src/school/text';
import { LaneGraph } from '../src/traffic/lanes';
import { bays, drive, park } from './fixtures/pupil';

const ROAD: LessonId[] = ['signs', 'lights', 'turning', 'lanes', 'limits', 'junctions', 'safe'];
const notes = () => { const f: Fault[] = [], d: Deed[] = [], j: Judge = { fault: (id) => void f.push(id), deed: (id) => void d.push(id) }; return { f, d, j }; };

describe('lessons', () => {
  it('cover the nine exercises, each with a course, goals and texts in both languages', () => {
    expect(LESSONS.map((l) => l.id).sort()).toEqual(['junctions', 'lanes', 'lights', 'limits', 'parking', 'reverse', 'safe', 'signs', 'turning']);
    for (const l of LESSONS) { expect(l.course).toBe(COURSES[l.id]); expect(l.goals.length).toBeGreaterThan(0); expect(!!l.course.bays?.length || l.course.via.length > 0, l.id).toBe(true); expect(LESSON[l.id].rules.length).toBeGreaterThan(1); }
    const all = (o: unknown): string[] => (typeof o === 'string' ? [o] : Object.values(o as object).flatMap(all)); for (const s of [LESSON, FAULT, DEED, PARK, WHY, UI].flatMap(all)) expect(s.trim().length, s).toBeGreaterThan(1);
    expect(Object.keys(FAULT).sort()).toEqual(Object.keys(FAULTS).sort()); expect(Object.keys(DEED).sort()).toEqual([...DEEDS].sort());
  });
  // the real roads, lights, signs, traffic and physics; the learner obeys the rules
  for (const id of ROAD) it(`a careful driver passes "${id}" without a mistake`, async () => { const r = await drive(lessonOf(id), { lanes: id === 'lanes' }); expect(r.stuck).toBe(false); expect(r.session.faults, JSON.stringify(r.log)).toEqual([]); expect(r.session.over).toMatchObject({ passed: true, why: 'done', score: 100, stars: 3 }); expect(r.session.seconds).toBeLessThan(300); }, 60000);
  it('both parking lessons can be done without touching the cars beside the bay', () => {
    for (const id of ['parking', 'reverse'] as const) { const r = park(lessonOf(id)); expect(r.tasks.map((t) => t.state)).toEqual(['done', 'done', 'done']); expect(r.session.faults).toEqual([]); expect(r.session.over).toMatchObject({ passed: true, score: 100 }); }
  }, 30000);
  it('a bay entered the wrong way round does not count', () => { for (const id of ['parking', 'reverse'] as const) expect(park(lessonOf(id), { turned: true }).session.goals[0].have, id).toBe(0); }, 30000);
  it('the bays of the lessons are bays painted in the game, and open towards the lane', () => { for (const id of ['parking', 'reverse'] as const) { const c = COURSES[id], B = bays(c.start[0], c.start[1]); for (const q of [...c.bays!, ...c.parked!.map(([x, z, yaw]) => ({ x, z, yaw }))]) { const m = B.find((b) => Math.hypot(b.x - q.x, b.z - q.z) < 0.1); expect(m, id).toBeTruthy(); expect(Math.abs(Math.sin(m!.yaw - q.yaw))).toBeLessThan(0.01); } } }, 30000);
});

describe('mistakes on the real roads', () => {
  it('running a red light ends the lesson', async () => { const r = await drive(lessonOf('lights'), { runRed: true }); expect(r.session.over).toMatchObject({ passed: false, why: 'critical', stars: 0 }); expect(r.session.faults).toContain('red'); }, 60000);
  it('rolling through STOP costs points and does not count', async () => { const r = await drive(lessonOf('signs'), { rollStop: true }); expect(r.session.faults).toContain('nostop'); expect(r.session.goals[0].have).toBe(0); expect(r.session.over!.passed).toBe(false); }, 60000);
  it('turning without the indicator is noticed at every corner', async () => { const r = await drive(lessonOf('turning'), { noSignal: true }); expect(r.session.faults.filter((f) => f === 'nosignal').length).toBeGreaterThan(3); expect(r.session.goals.slice(0, 2).map((g) => g.have)).toEqual([0, 0]); }, 60000);
  it('driving too fast costs points in the lesson about limits', async () => { const r = await drive(lessonOf('limits'), { hurry: 1.45 }); expect(r.session.faults.some((f) => f === 'speed' || f === 'speeding')).toBe(true); expect(r.session.goals[0].have).toBeLessThan(4); }, 60000);
});

describe('examiner', () => {
  const D = (o: Partial<Driver> = {}): Driver => ({ x: 0, z: 0, yaw: 0, speed: 10, yawRate: 0, onRoad: true, drift: 0, turn: 0, lit: true, dark: false, ...o }), W: World = { graph: new LaneGraph(), time: 0, signs: [], cars: [] };
  const run = (sec: number, d: (t: number) => Partial<Driver>, strict = false, w: Partial<World> = {}) => { const n = notes(), e = new Examiner(n.j, strict); for (let t = 0; t < sec; t += 0.05) e.tick(0.05, D(d(t)), { ...W, ...w }); return n.f; };
  it('notices driving in the dark without lights, leaving the road and sliding', () => { expect(run(6, () => ({ dark: true, lit: false }))).toEqual(['dark']); expect(run(6, () => ({ dark: true }))).toEqual([]); expect(run(2, () => ({ onRoad: false }))).toEqual(['offroad']); expect(run(0.5, () => ({ onRoad: false }))).toEqual([]); expect(run(2, () => ({ drift: 1 }))).toEqual(['drift']); });
  it('hard braking counts only in the strict lesson, gentle braking never', () => { const hard = (t: number) => ({ speed: Math.max(0, 14 - Math.max(0, t - 1) * 10) }), soft = (t: number) => ({ speed: Math.max(0, 14 - t * 4) }); expect(run(4, hard, true)).toEqual(['harsh']); expect(run(4, hard)).toEqual([]); expect(run(4, soft, true)).toEqual([]); });
  it('wants distance to the car in front, not to one in the next lane', () => { const car = (x: number, z: number) => ({ cars: [{ x, z, yaw: 0, v: 12 }] }); expect(run(4, () => ({ speed: 12 }), false, car(0, -9))).toEqual(['close']); expect(run(4, () => ({ speed: 12 }), false, car(3.3, -9))).toEqual([]); expect(run(4, () => ({ speed: 12 }), false, car(0, -28))).toEqual([]); });
  it('tells a crash from a touch, and does not blame the driver for being hit from behind', () => { const n = notes(), e = new Examiner(n.j); e.hit(0.2, -1, 1); e.hit(6, 1, 5); expect(n.f).toEqual([]); e.hit(2, -1, 2); e.hit(9, -1, 12); expect(n.f).toEqual(['bump', 'crash']); });
});

describe('parking bay', () => {
  const bay = { x: 0, z: 0, yaw: 0, reverse: false };
  it('needs a stop between the lines, and marks a poor position', () => {
    const go = (s: { x?: number; yaw?: number; speed?: number }, sec = 2) => { const n = notes(), t = new ParkTask(bay, n.j); for (let i = 0; i < sec * 20; i++) t.tick(0.05, { x: 0, z: 0, yaw: 0, speed: 0, ...s }); return { ...n, s: t.state }; };
    expect(go({})).toMatchObject({ s: 'done', f: [], d: ['bay'] }); expect(go({}, 0.8).s).toBe('inside'); expect(go({ speed: 1 }).s).not.toBe('done'); expect(go({ yaw: Math.PI }).s).toBe('turned'); expect(go({ x: 1.5 }).s).toBe('drive'); expect(go({ yaw: 0.16 }).f).toEqual(['crooked']);
  });
});

describe('attempt', () => {
  it('counts goals and points, and ends when all is done', () => {
    const s = new Session(lessonOf('parking')); s.fault('crooked'); s.fault('bump'); expect(s.score).toBe(100 - COST.minor - COST.major); for (let i = 0; i < 3; i++) s.deed('bay'); expect(s.over).toMatchObject({ passed: true, why: 'done', score: 80, stars: 1, faults: [{ id: 'bump', n: 1, points: 15 }, { id: 'crooked', n: 1, points: 5 }] }); s.fault('crash'); expect(s.score).toBe(80);
  });
  it('fails for a serious mistake, no points left, too few points, or goals that are missing at the finish', () => {
    const a = new Session(lessonOf('lights')); a.fault('red'); expect(a.over).toMatchObject({ why: 'critical', passed: false, stars: 0 });
    const b = new Session(lessonOf('safe')); for (let i = 0; i < 7; i++) b.fault('bump'); expect(b.over).toMatchObject({ why: 'score', score: 0 });
    const c = new Session(lessonOf('parking')); c.fault('bump'); c.fault('bump'); c.fault('speed'); for (let i = 0; i < 3; i++) c.deed('bay'); expect(c.over).toMatchObject({ why: 'low', passed: false });
    const d = new Session(lessonOf('signs')); d.deed('stop'); d.arrive(); expect(d.over).toMatchObject({ why: 'missed', passed: false });
  });
  it('lane tasks count only in their order', () => { const s = new Session(lessonOf('lanes')); s.deed('laneL'); expect(s.goals.map((g) => g.have)).toEqual([0, 0, 0, 0, 0, 0]); s.deed('keep', 150); s.deed('laneR'); expect(s.step).toBe(1); s.deed('laneL'); expect(s.step).toBe(2); });
  it('gives one to three stars', () => expect([69, 70, 84, 85, 94, 95, 100].map((v) => starsOf(v, 70))).toEqual([0, 1, 1, 2, 2, 3, 3]));
});

describe('saved lessons', () => {
  const res = (score: number, passed = true, id: LessonId = 'signs', seconds = 90) => ({ id, passed, why: 'done' as const, score, stars: passed ? starsOf(score, 70) : (0 as const), seconds, metres: 1, goals: [], faults: [] });
  it('keep the best result and count every attempt', () => { let p: Progress = record({}, res(40, false), 'A'); expect(p.signs).toMatchObject({ passed: false, tries: 1, best: 0 }); p = record(p, res(90), 'B'); p = record(p, res(75), 'C'); p = record(p, res(20, false), 'D'); expect(p.signs).toEqual({ passed: true, best: 90, stars: 2, tries: 4, seconds: 90, when: 'B' }); expect(record(p, res(100), 'E').signs).toMatchObject({ best: 100, stars: 3, when: 'B' }); });
  it('offer the next open lesson', () => { expect(nextLesson({})).toBe('signs'); expect(nextLesson(record({}, res(100)))).toBe('lights'); let p: Progress = {}; for (const l of LESSONS) p = record(p, res(100, true, l.id)); expect(nextLesson(p)).toBeNull(); });
  it('damaged data does no harm', () => { for (const x of [null, 5, 'x', [], { signs: 3 }, { nonsense: { passed: true } }]) expect(cleanProgress(x)).toEqual({}); expect(cleanProgress({ signs: { passed: true, best: 1e9, stars: 9, tries: -3, seconds: NaN, when: 4 }, lights: { passed: 'yes', best: 90 } })).toEqual({ signs: { passed: true, best: 100, stars: 3, tries: 1, seconds: 0, when: '' }, lights: { passed: false, best: 0, stars: 0, tries: 0, seconds: 0, when: '' } }); });
});
