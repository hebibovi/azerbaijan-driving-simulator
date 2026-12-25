/** The lessons. A lesson is only data: a course on the real map, goals, and what is judged. A new one needs an entry here, its place in courses.ts and its text in text.ts. */
import { COURSES } from './courses';
import type { Deed } from './marks';
import type { Bay } from './parking';

export const IDS = ['signs', 'lights', 'turning', 'parking', 'reverse', 'lanes', 'limits', 'junctions', 'safe'] as const;
export type LessonId = (typeof IDS)[number];
/** Points of the route: the start with its heading, points to pass, the finish. In a parking lesson there is no route, only bays in a car park. */
export interface Course { start: [number, number, number]; via: [number, number][]; bays?: Bay[]; /** neighbours that are already parked: x, z, yaw */ parked?: [number, number, number][] }
export interface Lesson { id: LessonId; course: Course; goals: [Deed, number][]; /** the goals are steps in this order */ steps?: boolean; /** points needed */ pass: number; /** gentle driving is judged too */ strict?: boolean; /** the first light turns red as the car comes near, so that waiting is always part of the lesson */ holdFirst?: boolean }
export const LESSONS: readonly Lesson[] = [
  { id: 'signs', course: COURSES.signs, goals: [['stop', 2], ['give', 1], ['finish', 1]], pass: 70 },
  { id: 'lights', course: COURSES.lights, goals: [['waited', 1], ['light', 5], ['finish', 1]], pass: 70, holdFirst: true },
  { id: 'turning', course: COURSES.turning, goals: [['right', 4], ['left', 2], ['finish', 1]], pass: 70 },
  { id: 'parking', course: COURSES.parking, goals: [['bay', 3]], pass: 70 },
  { id: 'reverse', course: COURSES.reverse, goals: [['bay', 3]], pass: 70 },
  { id: 'lanes', course: COURSES.lanes, goals: [['keep', 150], ['laneL', 1], ['keep', 150], ['laneR', 1], ['laneL', 1], ['laneR', 1]], steps: true, pass: 70 },
  { id: 'limits', course: COURSES.limits, goals: [['zone', 4], ['finish', 1]], pass: 70 },
  { id: 'junctions', course: COURSES.junctions, goals: [['light', 2], ['give', 1], ['left', 1], ['right', 2], ['finish', 1]], pass: 70 },
  { id: 'safe', course: COURSES.safe, goals: [['clean', 1500], ['light', 4], ['finish', 1]], pass: 80, strict: true },
];
export const lessonOf = (id: LessonId) => LESSONS.find((l) => l.id === id)!;
