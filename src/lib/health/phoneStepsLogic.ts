/**
 * Steps from the phone's own counter, for people without a watch.
 *
 * The sensor only knows "steps since the phone was switched on". The app reads that total when
 * it is opened; the difference from the previous reading is the steps walked in between. This
 * file turns such readings into steps per day. No React, no native code: unit-tested.
 */

/** One sensor reading. */
export interface StepReading {
  /** Steps since the phone was switched on. */
  steps: number;
  /** When the phone was switched on (epoch ms). Changes after a restart. */
  bootMs: number;
  /** When the reading was taken (epoch ms). */
  at: number;
}

export interface PhoneStepState {
  last: StepReading | null;
  /** Steps per local date "YYYY-MM-DD". */
  days: Record<string, number>;
}

export const EMPTY_STATE: PhoneStepState = { last: null, days: {} };

/** Days kept on the phone (the server keeps the uploaded history). */
export const KEEP_DAYS = 14;
/** More than this between two readings cannot be walking (about 25 000 steps a day is already a lot). */
const MAX_PER_DAY = 40_000;
/** Boot times differ by a little between readings; a restart moves them by much more. */
const BOOT_TOLERANCE_MS = 5 * 60_000;
/** People walk while awake: steps between two readings are shared out over these hours. */
const WAKE_FROM_H = 7;
const WAKE_TO_H = 23;

const pad = (n: number) => String(n).padStart(2, '0');
export const localDate = (ms: number): string => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/** Waking minutes of each local date inside [from, to]. */
function wakingMinutes(from: number, to: number): [string, number][] {
  const out: [string, number][] = [];
  const day = new Date(from);
  day.setHours(0, 0, 0, 0);
  for (let i = 0; i < 400 && day.getTime() <= to; i++) {
    const start = new Date(day).setHours(WAKE_FROM_H, 0, 0, 0);
    const end = new Date(day).setHours(WAKE_TO_H, 0, 0, 0);
    const overlap = Math.max(0, Math.min(to, end) - Math.max(from, start)) / 60_000;
    out.push([localDate(day.getTime()), overlap]);
    day.setDate(day.getDate() + 1);
  }
  return out;
}

/**
 * Adds a reading to the state.
 *
 * - The first reading only sets the starting point (the phone cannot say when its earlier
 *   steps were taken).
 * - After a restart the counter began again from 0, so everything it shows is new.
 * - Steps between two readings on different days are shared out by waking hours (07–23):
 *   the evening's steps go to yesterday, the morning's to today. It is an estimate, and the
 *   app says so.
 */
export function applyReading(state: PhoneStepState, reading: StepReading): PhoneStepState {
  const days = { ...state.days };
  const last = state.last;
  if (last && reading.at > last.at) {
    const restarted = Math.abs(reading.bootMs - last.bootMs) > BOOT_TOLERANCE_MS || reading.steps < last.steps;
    const raw = restarted ? reading.steps : reading.steps - last.steps;
    const span = wakingMinutes(last.at, reading.at);
    const cap = MAX_PER_DAY * Math.max(1, span.length);
    const delta = Math.max(0, Math.min(cap, Math.round(raw)));
    if (delta > 0) {
      const total = span.reduce((a, [, m]) => a + m, 0);
      if (total <= 0) {
        // Entirely at night: it belongs to the day it was read on.
        const d = localDate(reading.at);
        days[d] = (days[d] ?? 0) + delta;
      } else {
        let given = 0;
        span.forEach(([d, m], i) => {
          const share = i === span.length - 1 ? delta - given : Math.round((delta * m) / total);
          given += share;
          if (share > 0) days[d] = (days[d] ?? 0) + share;
        });
      }
    }
  }
  // Forget days that are older than we keep.
  const oldest = new Date(reading.at);
  oldest.setDate(oldest.getDate() - (KEEP_DAYS - 1));
  const from = localDate(oldest.getTime());
  for (const d of Object.keys(days)) if (d < from) delete days[d];
  return { last: !last || reading.at > last.at ? reading : last, days };
}

/** Active energy of walking: about 0,5 kcal per kg per 1 000 steps (same figure as the target, shared/targets.ts). */
export const stepsKcal = (steps: number, weightKg: number): number => Math.round((steps / 1000) * 0.5 * weightKg);
