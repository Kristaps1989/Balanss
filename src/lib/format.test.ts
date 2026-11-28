import { describe, expect, it } from 'vitest';

import { dayLabel, formatNumber, itemList, litres, longDate, plural, syncedAgo } from './format';
import { setCurrentLang } from './lang';

describe('syncedAgo', () => {
  const now = new Date('2026-11-10T18:00:00Z');
  const ago = (min: number) => new Date(now.getTime() - min * 60000).toISOString();
  it('reads naturally in Latvian', () => {
    setCurrentLang('lv');
    expect(syncedAgo(ago(0), now)).toBe('tikko');
    expect(syncedAgo(ago(5), now)).toBe('pirms 5 min');
    expect(syncedAgo(ago(180), now)).toBe('pirms 3 h');
    expect(syncedAgo(ago(3 * 24 * 60), now)).toMatch(/^\d\d\.\d\d\.$/);
  });
});

describe('language', () => {
  it('English is the default: numbers, dates and plurals', () => {
    setCurrentLang('en');
    expect(formatNumber(1480)).toBe('1,480');
    expect(litres(1200)).toBe('1.2\u00a0l');
    expect(litres(2000)).toBe('2\u00a0l');
    expect(longDate(new Date(2026, 8, 28))).toBe('Monday, 28 September');
    expect(dayLabel('2026-09-27', '2026-09-28')).toBe('Yesterday');
    expect(syncedAgo(new Date(Date.now() - 5 * 60000).toISOString())).toBe('5 min ago');
    expect([1, 2, 21].map((n) => plural(n, 'step', 'steps'))).toEqual(['step', 'steps', 'steps']);
  });
  it('Latvian keeps its formats', () => {
    setCurrentLang('lv');
    expect(formatNumber(1480)).toBe('1\u00a0480');
    expect(litres(1200)).toBe('1,2\u00a0l');
    expect(longDate(new Date(2026, 8, 28))).toBe('Pirmdiena, 28. septembris');
    expect(dayLabel('2026-09-27', '2026-09-28')).toBe('Vakar');
    expect([1, 2, 11, 21].map((n) => plural(n, 'solis', 'soļi'))).toEqual(['solis', 'soļi', 'soļi', 'solis']);
  });
});

describe('itemList', () => {
  it('lower-cases items after the first, keeping acronyms', () => {
    expect(itemList(['Auzu putra', 'Kafija ar pienu', 'BCAA dzēriens'])).toBe('Auzu putra, kafija ar pienu, BCAA dzēriens');
  });
});
