import { Linking, Platform } from 'react-native';
import {
  aggregateRecord,
  getGrantedPermissions,
  getSdkStatus,
  initialize,
  openHealthConnectSettings,
  readRecords,
  requestPermission,
  SdkAvailabilityStatus,
  type Permission,
} from 'react-native-health-connect';

import { api } from '@/api';
import { addDays, lastNDates, parseISODate, toISODate } from '@shared/dates';

import { bmr } from '@shared/targets';

import { tr } from '@/lib/lang';
import { secureStore } from '@/lib/storage';

import { activeFromTotal, buildSyncPayload, dailyMaxByOrigin, readResilient, type HcDayAggregate } from './transform';
import { NO_DATA, type HealthCheck, type HealthConnector } from './types';

export * from './types';

const PERMISSIONS: Permission[] = [
  { accessType: 'read', recordType: 'Steps' },
  { accessType: 'read', recordType: 'ActiveCaloriesBurned' },
  { accessType: 'read', recordType: 'HeartRate' },
  { accessType: 'read', recordType: 'RestingHeartRate' },
  { accessType: 'read', recordType: 'HeartRateVariabilityRmssd' },
  { accessType: 'read', recordType: 'SleepSession' },
  { accessType: 'read', recordType: 'ExerciseSession' },
  { accessType: 'read', recordType: 'Weight' },
  // v2: Samsung Health writes total (not active) energy; BMR lets us derive active kcal.
  { accessType: 'read', recordType: 'TotalCaloriesBurned' },
  { accessType: 'read', recordType: 'BasalMetabolicRate' },
];
/** Bump when PERMISSIONS grows, so connected users are asked once for the new ones. */
const PERMISSIONS_VERSION = '2';
const ASKED_KEY = 'balanss.hc.permissionsAsked';

const HC_PACKAGE = 'com.google.android.apps.healthdata';
/** Our application id (kept from the working title; see CLAUDE.md). */
const APP_PACKAGE = 'lv.balanss.app';
/** Android 14+: Health Connect is part of the system and has a permission page per app. */
const HC_IN_SYSTEM = Platform.OS === 'android' && Number(Platform.Version) >= 34;

/** Apps that write to Health Connect, by package name, as the user knows them. */
const APP_NAME: Record<string, string> = {
  'com.sec.android.app.shealth': 'Samsung Health',
  'com.google.android.apps.fitness': 'Google Fit',
  'com.fitbit.FitbitMobile': 'Fitbit',
  'com.huami.watch.hmwatchmanager': 'Zepp',
  'com.xiaomi.wearable': 'Mi Fitness',
  'com.mi.health': 'Mi Fitness',
  'com.huawei.health': 'Huawei Health',
  'com.garmin.android.apps.connectmobile': 'Garmin Connect',
  'com.polar.polarflow': 'Polar Flow',
  'com.withings.wiscale2': 'Withings',
  'com.ouraring.oura': 'Oura',
  'com.google.android.apps.healthdata': 'Health Connect',
  'com.google.android.healthconnect.controller': 'Health Connect',
};

const hasCore = (g: Set<string>) => g.has('Steps') || g.has('SleepSession');

let ready = false;
async function init() {
  if (!ready) ready = await initialize();
  return ready;
}

async function granted(): Promise<Set<string>> {
  const list = await getGrantedPermissions();
  return new Set(list.filter((p) => p.accessType === 'read').map((p) => (p as Permission).recordType));
}

/** Read all pages of a record type in a time range. */
async function readAll<T extends Parameters<typeof readRecords>[0]>(type: T, startTime: string, endTime: string) {
  const out: Awaited<ReturnType<typeof readRecords<T>>>['records'] = [];
  let pageToken: string | undefined;
  do {
    const res = await readRecords(type, { timeRangeFilter: { operator: 'between', startTime, endTime }, pageToken, pageSize: 1000 });
    out.push(...res.records);
    pageToken = res.pageToken || undefined;
  } while (pageToken);
  return out;
}

/** Windows the last sync had to skip because the store could not return a record in them (shown in the diagnostics). */
let lastSkipped: string[] = [];

/** readAll that survives a record Health Connect cannot return (see readResilient). */
async function readSafe<T extends Parameters<typeof readRecords>[0]>(type: T, startTime: string, endTime: string) {
  type Rec = Awaited<ReturnType<typeof readRecords<T>>>['records'][number];
  const { records, skipped } = await readResilient<Rec>((s, e) => readAll(type, s, e), startTime, endTime);
  for (const k of skipped) lastSkipped.push(`${type} ${dhm(k.startTime)}–${dhm(k.endTime)}: ${k.reason}`);
  return records;
}

/** A daily aggregate, or 0 when the store cannot compute it (the per-record totals still count). */
async function aggregateSafe<T>(run: () => Promise<T>, pick: (r: T) => number): Promise<number> {
  try {
    return pick(await run());
  } catch {
    return 0;
  }
}

export const health: HealthConnector = {
  source: 'health_connect',

  async availability() {
    const status = await getSdkStatus();
    if (status === SdkAvailabilityStatus.SDK_AVAILABLE) return 'available';
    if (status === SdkAvailabilityStatus.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED) return 'needs_install';
    return 'unsupported';
  },

  async connect() {
    if (!(await init())) return false;
    await requestPermission(PERMISSIONS);
    await secureStore.set(ASKED_KEY, PERMISSIONS_VERSION);
    return hasCore(await granted());
  },

  async hasAccess() {
    try {
      if ((await getSdkStatus()) !== SdkAvailabilityStatus.SDK_AVAILABLE || !(await init())) return false;
      return hasCore(await granted());
    } catch {
      return false;
    }
  },

  async check(): Promise<HealthCheck> {
    try {
      if (!(await health.hasAccess())) return NO_DATA;
      const g = await granted();
      const end = new Date();
      const start = new Date(end.getTime() - 3 * 86_400_000).toISOString();
      const [steps, sleep] = await Promise.all([
        g.has('Steps') ? readSafe('Steps', start, end.toISOString()) : [],
        g.has('SleepSession') ? readSafe('SleepSession', start, end.toISOString()) : [],
      ]);
      const byDay = dailyMaxByOrigin(steps.map((r) => ({ ...r, value: r.count })));
      const apps = new Set<string>();
      for (const r of [...steps, ...sleep]) {
        const origin = r.metadata?.dataOrigin;
        if (origin) apps.add(APP_NAME[origin] ?? origin);
      }
      return { steps: [...byDay.values()].reduce((a, b) => a + b, 0), nights: sleep.length, apps: [...apps] };
    } catch {
      return NO_DATA;
    }
  },

  openInstall() {
    // Not openHealthConnectSettings(): without the Health Connect app there is nothing for it to open.
    Linking.openURL(`market://details?id=${HC_PACKAGE}`).catch(() =>
      Linking.openURL(`https://play.google.com/store/apps/details?id=${HC_PACKAGE}`).catch(() => undefined),
    );
  },

  async sync(days, profile) {
    if (!(await init())) return false;
    let g = await granted();
    if (g.size === 0) return false;
    // Ask once for permissions added in an app update (e.g. total energy for Samsung Health).
    if (PERMISSIONS.some((p) => !g.has(p.recordType)) && (await secureStore.get(ASKED_KEY)) !== PERMISSIONS_VERSION) {
      await secureStore.set(ASKED_KEY, PERMISSIONS_VERSION);
      await requestPermission(PERMISSIONS).catch(() => undefined);
      g = await granted();
    }
    lastSkipped = [];
    const age = profile.age;
    const today = toISODate(new Date());
    const dates = lastNDates(today, days);
    const start = parseISODate(dates[0]).toISOString();
    const end = new Date().toISOString();

    // Per-app daily totals: the largest one wins (see dailyMaxByOrigin).
    const [stepRecs, activeRecs, totalRecs, bmrRecs] = await Promise.all([
      g.has('Steps') ? readSafe('Steps', start, end) : [],
      g.has('ActiveCaloriesBurned') ? readSafe('ActiveCaloriesBurned', start, end) : [],
      g.has('TotalCaloriesBurned') ? readSafe('TotalCaloriesBurned', start, end) : [],
      g.has('BasalMetabolicRate') ? readSafe('BasalMetabolicRate', start, end) : [],
    ]);
    const stepsByDay = dailyMaxByOrigin(stepRecs.map((r) => ({ ...r, value: r.count })));
    const activeByDay = dailyMaxByOrigin(activeRecs.map((r) => ({ ...r, value: r.energy.inKilocalories })));
    const totalByDay = dailyMaxByOrigin(totalRecs.map((r) => ({ ...r, value: r.energy.inKilocalories })));
    const lastBmr = bmrRecs.at(-1)?.basalMetabolicRate.inKilocaloriesPerDay;
    const bmrPerDay = lastBmr && lastBmr > 500 ? lastBmr : bmr(profile);

    const dayAgg: HcDayAggregate[] = [];
    for (const d of dates) {
      const from = parseISODate(d);
      const to = d === today ? new Date() : parseISODate(addDays(d, 1));
      const range = { operator: 'between' as const, startTime: from.toISOString(), endTime: to.toISOString() };
      const aggSteps = g.has('Steps') ? await aggregateSafe(() => aggregateRecord({ recordType: 'Steps', timeRangeFilter: range }), (r) => r.COUNT_TOTAL) : 0;
      const aggActive = g.has('ActiveCaloriesBurned')
        ? await aggregateSafe(() => aggregateRecord({ recordType: 'ActiveCaloriesBurned', timeRangeFilter: range }), (r) => r.ACTIVE_CALORIES_TOTAL.inKilocalories)
        : 0;
      let activeKcal = Math.max(aggActive, activeByDay.get(d) ?? 0);
      if (activeKcal === 0) activeKcal = activeFromTotal(totalByDay.get(d) ?? 0, bmrPerDay, (to.getTime() - from.getTime()) / 86_400_000);
      dayAgg.push({ date: d, steps: Math.max(aggSteps, stepsByDay.get(d) ?? 0), activeKcal });
    }

    // Sleep that ended within the window may have started the evening before.
    const sleepStart = new Date(new Date(start).getTime() - 18 * 3600_000).toISOString();
    const [rhr, hrv, sleep, exercise, heartRate, weights] = await Promise.all([
      g.has('RestingHeartRate') ? readSafe('RestingHeartRate', start, end) : [],
      g.has('HeartRateVariabilityRmssd') ? readSafe('HeartRateVariabilityRmssd', start, end) : [],
      g.has('SleepSession') ? readSafe('SleepSession', sleepStart, end) : [],
      g.has('ExerciseSession') ? readSafe('ExerciseSession', start, end) : [],
      g.has('HeartRate') ? readSafe('HeartRate', start, end) : [],
      g.has('Weight') ? readSafe('Weight', start, end) : [],
    ]);

    const payload = buildSyncPayload({
      days: dayAgg,
      restingHr: rhr.map((r) => ({ time: r.time, value: r.beatsPerMinute, metadata: r.metadata })),
      hrv: hrv.map((r) => ({ time: r.time, value: r.heartRateVariabilityMillis, metadata: r.metadata })),
      sleep: sleep.filter((s) => s.endTime >= start),
      exercise,
      heartRate,
      weights: weights.map((w) => ({ time: w.time, value: w.weight.inKilograms, metadata: w.metadata })),
      age,
    });
    await api.healthSync(payload);
    return true;
  },

  openSettings() {
    const fallback = () => {
      try {
        openHealthConnectSettings();
      } catch {
        // Nothing to open; the screen keeps its instructions.
      }
    };
    if (!HC_IN_SYSTEM) return fallback();
    // Straight to "ZestWell" in Health Connect, where one switch allows everything.
    Linking.sendIntent('android.health.connect.action.MANAGE_HEALTH_PERMISSIONS', [
      { key: 'android.intent.extra.PACKAGE_NAME', value: APP_PACKAGE },
    ]).catch(fallback);
  },

  diagnostics: () => stepDiagnostics(),
};

const hm = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
const dhm = (iso: string) => `${toISODate(new Date(iso)).slice(5)} ${hm(iso)}`;

/**
 * What Health Connect holds for today and yesterday, per writing app and device. Used from
 * Me → Devices → Diagnostics when the step count does not match the watch app. Samsung Health
 * writes steps in long blocks (often one record per day), so the report also shows each
 * record's time span.
 */
export async function stepDiagnostics(): Promise<string> {
  const out: string[] = [];
  const status = await getSdkStatus();
  out.push(`Health Connect SDK: ${status === SdkAvailabilityStatus.SDK_AVAILABLE ? tr('available', 'pieejams') : tr(`status ${status}`, `statuss ${status}`)}`);
  if (!(await init())) return out.concat(tr('Could not initialise Health Connect.', 'Neizdevās inicializēt Health Connect.')).join('\n');
  const g = await granted();
  out.push(tr(`Permissions: ${[...g].sort().join(', ') || 'none'}`, `Atļaujas: ${[...g].sort().join(', ') || 'nav'}`));
  if (lastSkipped.length) out.push(tr(`Unreadable records skipped (${lastSkipped.length}): ${lastSkipped.slice(0, 8).join('; ')}`, `Izlaisti bojāti ieraksti (${lastSkipped.length}): ${lastSkipped.slice(0, 8).join('; ')}`));
  if (!g.has('Steps')) return out.join('\n');

  const now = new Date();
  const today = toISODate(now);
  const yesterday = addDays(today, -1);
  for (const d of [today, yesterday]) {
    const from = parseISODate(d);
    const to = d === today ? now : parseISODate(addDays(d, 1));
    const range = { operator: 'between' as const, startTime: from.toISOString(), endTime: to.toISOString() };
    const agg = await aggregateRecord({ recordType: 'Steps', timeRangeFilter: range });
    out.push('', `${d} (${hm(from.toISOString())}–${hm(to.toISOString())})`, tr(`  HC total (priority source): ${agg.COUNT_TOTAL}`, `  HC kopsumma (prioritātes avots): ${agg.COUNT_TOTAL}`));
    const recs = await readAll('Steps', range.startTime, range.endTime);
    const byOrigin = new Map<string, { n: number; sum: number; first: string; last: string; longest: number; devices: Set<string>; methods: Set<number> }>();
    for (const r of recs) {
      const origin = r.metadata?.dataOrigin ?? '?';
      const e = byOrigin.get(origin) ?? { n: 0, sum: 0, first: r.startTime, last: r.endTime, longest: 0, devices: new Set(), methods: new Set() };
      e.n += 1;
      e.sum += r.count;
      if (r.startTime < e.first) e.first = r.startTime;
      if (r.endTime > e.last) e.last = r.endTime;
      e.longest = Math.max(e.longest, (new Date(r.endTime).getTime() - new Date(r.startTime).getTime()) / 60_000);
      const dev = r.metadata?.device;
      if (dev?.model || dev?.manufacturer) e.devices.add([dev.manufacturer, dev.model].filter(Boolean).join(' '));
      if (r.metadata?.recordingMethod != null) e.methods.add(r.metadata.recordingMethod);
      byOrigin.set(origin, e);
    }
    if (!byOrigin.size) out.push(tr('  No records.', '  Ierakstu nav.'));
    for (const [origin, e] of byOrigin) {
      out.push(
        tr(
          `  ${origin}: ${e.sum} steps, ${e.n} records, ${dhm(e.first)}–${dhm(e.last)}, longest record ${Math.round(e.longest)} min`,
          `  ${origin}: ${e.sum} soļi, ${e.n} ieraksti, ${dhm(e.first)}–${dhm(e.last)}, garākais ieraksts ${Math.round(e.longest)} min`,
        ),
        tr(
          `    devices: ${[...e.devices].join('; ') || 'not given'}; method: ${[...e.methods].join(',') || '-'}`,
          `    ierīces: ${[...e.devices].join('; ') || 'nav norādītas'}; metode: ${[...e.methods].join(',') || '-'}`,
        ),
      );
    }
  }
  // Records that started before today's midnight but reach into today (Samsung day blocks spanning a date change).
  const spanFrom = new Date(parseISODate(yesterday).getTime());
  const spanning = (await readAll('Steps', spanFrom.toISOString(), now.toISOString())).filter((r) => r.startTime < parseISODate(today).toISOString() && r.endTime > parseISODate(today).toISOString());
  const spanList = spanning.map((r) => `${r.metadata?.dataOrigin ?? '?'} ${r.count} (${dhm(r.startTime)}–${dhm(r.endTime)})`).join('; ');
  if (spanning.length) out.push('', tr(`Records across midnight: ${spanList}`, `Ieraksti pāri pusnaktij: ${spanList}`));
  return out.join('\n');
}
