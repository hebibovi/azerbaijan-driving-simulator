/** Where the lessons take place: real streets and car parks of Baku. Found with tools/find_courses.ts and tools/find_bays.ts; tests/school.test.ts drives every one of them. */
import type { Course, LessonId } from './lessons';
export const COURSES: Record<LessonId, Course> = {
  signs: { start: [-1905.7, 1962.2, 1.296], via: [[-1531, 2068], [-1793, 1981]] },
  lights: { start: [-239.4, 2934.4, -0.418], via: [[-464, 1965]] },
  turning: { start: [-1924.5, 3441.3, 1.107], via: [[-1330, 3186]] },
  parking: { start: [-494.6, 5799.7, 1.117], via: [], bays: [{ x: -480.92, z: 5799.16, yaw: 2.688, reverse: false }, { x: -474.51, z: 5783.79, yaw: -0.454, reverse: false }, { x: -460.7, z: 5789.29, yaw: 2.688, reverse: false }], parked: [[-476.76, 5784.88, -0.454], [-462.94, 5790.38, 5.83], [-458.45, 5788.19, 2.688]] },
  reverse: { start: [-5731.6, 6400.3, -2.528], via: [], bays: [{ x: -5740.64, z: 6403.18, yaw: -0.957, reverse: true }, { x: -5747.84, z: 6413.4, yaw: -0.957, reverse: true }, { x: -5755.03, z: 6423.62, yaw: -0.957, reverse: true }], parked: [[-5746.4, 6411.35, -0.957], [-5753.59, 6421.57, 2.185], [-5756.47, 6425.66, -0.957]] },
  lanes: { start: [-320.4, -1377.6, 2.863], via: [[67, -23]] },
  limits: { start: [1404.7, 1258.2, 0.723], via: [[2360, 1392]] },
  junctions: { start: [-1173, 2262.7, 2.821], via: [[-350, 2553]] },
  safe: { start: [737.8, 1255.3, -2.384], via: [[-560, 1056]] },
};
