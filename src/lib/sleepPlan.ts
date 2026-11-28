import { eveningMinutes, fromEveningMinutes } from '@shared/sleep';

import { tr } from './lang';

export interface WindDownStep {
  time: string;
  title: string;
  text: string;
  kind: 'nudge' | 'calm' | 'window';
}

/**
 * Evening wind-down timeline before the sleep window (prototype: Sleep).
 * The nudge and the window start are always shown; the intermediate steps
 * only when they fall after the nudge.
 */
export function windDownSteps(windowStart: string, windowEnd: string, leadMin: number): WindDownStep[] {
  const w = eveningMinutes(windowStart);
  const all: (WindDownStep & { at: number; always: boolean })[] = [
    { at: w - leadMin, always: true, kind: 'nudge', title: tr('Hey, your sleep window is coming up', 'Hei, miega logs tuvojas'), text: tr('Screens and devices aside — the phone can stay in another room.', 'Ekrāni un ierīces malā — telefons var palikt citā istabā.'), time: '' },
    { at: w - 30, always: false, kind: 'calm', title: tr('Caffeine-free tea', 'Tēja bez kofeīna'), text: tr('Camomile or peppermint tea, the lights a little dimmer.', 'Kumelīšu vai piparmētru tēja, gaismas nedaudz blāvākas.'), time: '' },
    { at: w - 15, always: false, kind: 'calm', title: tr('Winding down', 'Nomierināšanās'), text: tr('A paper book or 5 minutes of calm breathing.', 'Grāmata papīrā vai 5 minūtes mierīgas elpošanas.'), time: '' },
    { at: w, always: true, kind: 'window', title: tr('Your sleep window starts', 'Miega logs sākas'), text: tr(`The best time to go to bed: ${windowStart}–${windowEnd}.`, `Labākais brīdis iet gulēt: ${windowStart}–${windowEnd}.`), time: '' },
  ];
  return all
    .filter((s) => s.always || s.at > w - leadMin)
    .map(({ at, kind, title, text }) => ({ time: fromEveningMinutes(at), kind, title, text }));
}

/** Position (0..1) of a time on the 21:00–01:00 evening axis. */
export function eveningAxisPos(hm: string): number {
  const start = eveningMinutes('21:00');
  return Math.max(0, Math.min(1, (eveningMinutes(hm) - start) / 240));
}

/** No value in the whole window: the device doesn't send this metric to Health Connect / Apple Health. */
const noDeviceData = () => tr('the device does not share this data', 'ierīce šos datus nenodod');

/** Short trend label for resting HR over 7 days. */

export function hrTrend(series: (number | null)[]): string {
  const v = series.filter((x): x is number => x !== null);
  if (v.length === 0) return noDeviceData();
  if (v.length < 3) return tr('not much data yet', 'vēl maz datu');
  const range = Math.max(...v) - Math.min(...v);
  const today = v[v.length - 1];
  const avg = v.reduce((a, b) => a + b, 0) / v.length;
  if (today > avg + 4) return tr('a little higher today', 'šodien nedaudz augstāks');
  return range <= 5 ? tr('steady', 'stabils') : tr('varies a little', 'nedaudz svārstās');
}

export function hrvTrend(series: (number | null)[]): string {
  const v = series.filter((x): x is number => x !== null);
  if (v.length === 0) return noDeviceData();
  if (v.length < 3) return tr('not much data yet', 'vēl maz datu');
  const avg = v.reduce((a, b) => a + b, 0) / v.length;
  const today = v[v.length - 1];
  return Math.abs(today - avg) <= avg * 0.15 ? tr('within your usual range', 'tavā ierastajā robežā') : today < avg ? tr('lower than usual', 'zemāka nekā parasti') : tr('higher than usual', 'augstāka nekā parasti');
}
