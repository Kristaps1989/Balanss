import { describe, expect, it } from 'vitest';

import { applyReading, EMPTY_STATE, localDate, stepsKcal, type PhoneStepState } from './phoneStepsLogic';

const at = (d: number, h: number, m = 0) => new Date(2026, 10, d, h, m).getTime();
const BOOT = at(1, 6);
const read = (state: PhoneStepState, steps: number, when: number, bootMs = BOOT) => applyReading(state, { steps, bootMs, at: when });

describe('phone step counter', () => {
  it('the first reading only sets the starting point', () => {
    const s = read(EMPTY_STATE, 12_000, at(10, 9));
    expect(s.days).toEqual({});
    expect(s.last?.steps).toBe(12_000);
  });

  it('adds the difference between two readings on the same day', () => {
    let s = read(EMPTY_STATE, 12_000, at(10, 9));
    s = read(s, 13_500, at(10, 12));
    s = read(s, 16_000, at(10, 19));
    expect(s.days).toEqual({ '2026-11-10': 4_000 });
  });

  it('shares steps between evening and morning by waking hours', () => {
    let s = read(EMPTY_STATE, 1_000, at(10, 19));
    // Next opened at 09:00: 4 waking hours of the evening (19–23), 2 of the morning (07–09).
    s = read(s, 4_000, at(11, 9));
    expect(s.days).toEqual({ '2026-11-10': 2_000, '2026-11-11': 1_000 });
  });

  it('a reading taken entirely at night counts for that day', () => {
    let s = read(EMPTY_STATE, 1_000, at(10, 23, 30));
    s = read(s, 1_040, at(11, 1));
    expect(s.days).toEqual({ '2026-11-11': 40 });
  });

  it('after a restart everything the counter shows is new', () => {
    let s = read(EMPTY_STATE, 20_000, at(10, 9));
    s = read(s, 300, at(10, 15), at(10, 14));
    expect(s.days).toEqual({ '2026-11-10': 300 });
    // A restart is also recognised when the count went up past the old one.
    s = read(s, 900, at(10, 18), at(10, 17));
    expect(s.days).toEqual({ '2026-11-10': 1_200 });
  });

  it('ignores a reading that is not newer, and never counts backwards', () => {
    let s = read(EMPTY_STATE, 5_000, at(10, 9));
    s = read(s, 5_500, at(10, 10));
    const again = read(s, 5_200, at(10, 10));
    expect(again.days).toEqual(s.days);
    expect(again.last).toEqual(s.last);
  });

  it('caps an impossible jump and forgets old days', () => {
    let s = read(EMPTY_STATE, 0, at(10, 9));
    s = read(s, 900_000, at(10, 20));
    expect(s.days['2026-11-10']).toBe(40_000);
    s = read(s, 900_100, at(28, 9));
    expect(Object.keys(s.days).every((d) => d >= '2026-11-15')).toBe(true);
  });

  it('local dates and walking energy', () => {
    expect(localDate(at(3, 23, 59))).toBe('2026-11-03');
    // 8 000 steps at 71 kg ≈ 284 kcal, the same figure the active-energy target uses.
    expect(stepsKcal(8_000, 71)).toBe(284);
  });
});
