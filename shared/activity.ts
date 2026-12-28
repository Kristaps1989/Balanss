import type { Effort, Workout, WorkoutType } from './api';
import type { Loc } from './i18n';

/**
 * Activities written down by hand, and how much active energy they are worth.
 *
 * Energy: MET values from the 2024 Adult Compendium of Physical Activities (pacompendium.com).
 * 1 MET is rest, and "active energy" (what a watch shows) is the part above rest, so:
 *   active kcal = (MET − 1) × weight in kg × hours.
 * With a distance the MET follows from the pace; without one, from how hard it felt.
 * Always an estimate, shown as "about".
 */

export const EFFORTS: Effort[] = ['light', 'moderate', 'hard'];

/** Light, moderate, hard. */
const MET: Record<WorkoutType, [number, number, number]> = {
  walk: [2.8, 3.8, 5.5],
  nordic_walk: [4.3, 5.3, 8.5],
  hike: [3.8, 5.3, 6.0],
  run: [6.5, 8.5, 11.0],
  bike: [4.0, 7.0, 10.0],
  swim: [4.8, 5.8, 9.8],
  strength: [3.5, 5.0, 6.0],
  aerobics: [4.8, 6.5, 8.0],
  yoga: [2.3, 2.7, 4.0],
  dance: [3.0, 6.0, 9.8],
  ball: [4.0, 7.0, 9.5],
  racket: [5.5, 6.8, 8.0],
  ski: [4.3, 6.3, 8.0],
  xc_ski: [6.8, 8.5, 11.3],
  skate: [5.5, 7.0, 9.0],
  garden: [2.3, 3.8, 6.0],
  housework: [2.5, 3.3, 4.3],
  intimate: [1.8, 3.0, 5.8],
  other: [2.8, 3.8, 7.5],
};

const MPH = 1.609344;
const YD_MIN = 0.9144 * 0.06;
/** km/h → MET, straight lines between the published speeds; the first and last value hold outside them. */
const PACE: Partial<Record<WorkoutType, [kmh: number, met: number][]>> = {
  walk: [[1, 2.3], [2.2, 2.8], [2.5, 3.0], [3.1, 3.8], [3.7, 4.8], [4.2, 5.5], [4.7, 7.0], [5.25, 8.5]].map(([v, m]) => [v! * MPH, m!]),
  nordic_walk: [[3, 4.3], [4, 5.3], [4.75, 8.5]].map(([v, m]) => [v! * MPH, m!]),
  run: [[3.15, 3.3], [4.1, 6.5], [4.55, 7.8], [5.1, 8.5], [5.65, 9.0], [6.15, 9.3], [6.7, 10.5], [7, 11.0], [7.5, 11.8], [8, 12.0], [8.6, 12.5], [9, 13.0], [10, 14.8]].map(([v, m]) => [v! * MPH, m!]),
  bike: [[5.5, 3.5], [9.4, 5.8], [11, 6.8], [13, 8.0], [15, 10.0], [17.5, 12.0], [20, 16.8]].map(([v, m]) => [v! * MPH, m!]),
  // Yards a minute. A slow pace usually means breaks at the wall: the recreational value.
  swim: [[20, 4.8], [37.5, 5.8], [50, 8.0], [75, 10.5], [90, 14.5]].map(([v, m]) => [v! * YD_MIN, m!]),
};

/** Activities where a distance can be entered. Swimming is in metres, the rest in kilometres. */
export const hasDistance = (type: WorkoutType): boolean => type in PACE;

export function metFor(type: WorkoutType, effort: Effort, durationMin: number, distanceM?: number | null): number {
  const points = PACE[type];
  if (!points || !distanceM || durationMin <= 0) return MET[type][EFFORTS.indexOf(effort)]!;
  const kmh = distanceM / 1000 / (durationMin / 60);
  if (kmh <= points[0]![0]) return points[0]![1];
  for (let i = 1; i < points.length; i++) {
    const [v1, m1] = points[i]!;
    const [v0, m0] = points[i - 1]!;
    if (kmh <= v1) return m0 + ((m1 - m0) * (kmh - v0)) / (v1 - v0);
  }
  return points[points.length - 1]![1];
}

export interface ActivityInput {
  type: WorkoutType;
  effort: Effort;
  durationMin: number;
  distanceM?: number | null;
}

/** Active kcal (above rest) of an activity. */
export function activityKcal(a: ActivityInput, weightKg: number): number {
  return Math.round(((metFor(a.type, a.effort, a.durationMin, a.distanceM) - 1) * weightKg * a.durationMin) / 60);
}

const STEP_BASED: WorkoutType[] = ['walk', 'nordic_walk', 'hike', 'run'];

/** Steps the activity must have left on a phone or watch that was carried along. */
function expectedSteps(a: ActivityInput): number {
  return a.distanceM ? a.distanceM / (a.type === 'run' ? 1 : 0.75) : a.durationMin * 100;
}

const overlaps = (a: { startedAt: string; durationMin: number }, b: { startedAt: string; durationMin: number }) => {
  const s1 = Date.parse(a.startedAt);
  const s2 = Date.parse(b.startedAt);
  return s1 < s2 + b.durationMin * 60_000 && s2 < s1 + a.durationMin * 60_000;
};

/**
 * Whether the watch or phone has this activity in the day's active energy already, so that it
 * is not added twice: a recorded workout of the same kind or at the same time, or enough steps.
 * `recorded`: that day's workouts from a device.
 */
export function countedByDevice(a: ActivityInput & { startedAt: string }, recorded: Pick<Workout, 'type' | 'startedAt' | 'durationMin'>[], stepsThatDay: number): boolean {
  if (recorded.some((w) => w.type === a.type || overlaps(a, w))) return true;
  return STEP_BASED.includes(a.type) && stepsThatDay >= expectedSteps(a) * 0.6;
}

/** A device workout that arrived after the entry was written: same kind, same time. */
export const sameWorkout = (a: Pick<Workout, 'type' | 'startedAt' | 'durationMin'>, w: Pick<Workout, 'type' | 'startedAt' | 'durationMin'>) => a.type === w.type && overlaps(a, w);

/** Shown in lists. `intimate` never says what it was. */
export const WORKOUT_NAMES: Record<WorkoutType, Loc> = {
  walk: { en: 'Walk', lv: 'Pastaiga' },
  nordic_walk: { en: 'Nordic walking', lv: 'Nūjošana' },
  hike: { en: 'Hike', lv: 'Pārgājiens' },
  run: { en: 'Run', lv: 'Skriešana' },
  bike: { en: 'Cycling', lv: 'Riteņbraukšana' },
  swim: { en: 'Swim', lv: 'Peldēšana' },
  strength: { en: 'Strength training', lv: 'Spēka treniņš' },
  aerobics: { en: 'Aerobics', lv: 'Aerobika' },
  yoga: { en: 'Yoga', lv: 'Joga' },
  dance: { en: 'Dancing', lv: 'Dejošana' },
  ball: { en: 'Ball game', lv: 'Bumbas spēle' },
  racket: { en: 'Tennis or badminton', lv: 'Teniss vai badmintons' },
  ski: { en: 'Skiing', lv: 'Kalnu slēpošana' },
  xc_ski: { en: 'Cross-country skiing', lv: 'Distanču slēpošana' },
  skate: { en: 'Skating', lv: 'Slidošana' },
  garden: { en: 'Gardening', lv: 'Dārza darbi' },
  housework: { en: 'Housework', lv: 'Mājas darbi' },
  intimate: { en: 'Private activity', lv: 'Privāta aktivitāte' },
  other: { en: 'Activity', lv: 'Aktivitāte' },
};

/** Private activity is for adults only and needs its own consent (GDPR art. 9: data on sex life). */
export const INTIMATE_MIN_AGE = 18;
export const ACTIVITY_NAME_MAX = 40;
