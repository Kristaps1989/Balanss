import * as Device from 'expo-device';
import { NativeModules, PermissionsAndroid, Platform } from 'react-native';

import { api } from '@/api';
import { secureStore } from '@/lib/storage';

import type { PhoneSteps } from './phoneSteps';
import { applyReading, EMPTY_STATE, localDate, stepsKcal, type PhoneStepState } from './phoneStepsLogic';
import type { SyncProfile } from './types';

export type { PhoneSteps } from './phoneSteps';

/** android/app/src/main/java/lv/balanss/app/steps/StepCounterModule.kt */
interface Native {
  isAvailable(): Promise<boolean>;
  read(): Promise<{ steps: number; bootMs: number } | null>;
}
const native = (): Native | null => (NativeModules.ZestSteps as Native | undefined) ?? null;

const KEY = 'zestwell.phoneSteps';
const PERMISSION = 'android.permission.ACTIVITY_RECOGNITION' as Parameters<typeof PermissionsAndroid.request>[0];
/** Before Android 10 the step sensor needs no permission. */
const NEEDS_PERMISSION = Number(Platform.Version) >= 29;

async function load(): Promise<PhoneStepState> {
  try {
    const raw = await secureStore.get(KEY);
    const parsed = raw ? (JSON.parse(raw) as PhoneStepState) : null;
    return parsed && typeof parsed.days === 'object' ? parsed : EMPTY_STATE;
  } catch {
    return EMPTY_STATE;
  }
}

/** Reads the sensor and adds the new steps to their days. Returns the state, or null when there was no reading. */
async function update(): Promise<PhoneStepState | null> {
  const reading = await native()?.read();
  if (!reading) return null;
  const next = applyReading(await load(), { ...reading, at: Date.now() });
  await secureStore.set(KEY, JSON.stringify(next));
  return next;
}

export const phoneSteps: PhoneSteps = {
  async supported() {
    try {
      return (await native()?.isAvailable()) ?? false;
    } catch {
      return false;
    }
  },

  async enable() {
    if (!(await phoneSteps.supported())) return 'no_sensor';
    if (NEEDS_PERMISSION) {
      const res = await PermissionsAndroid.request(PERMISSION);
      if (res !== PermissionsAndroid.RESULTS.GRANTED) return 'denied';
    }
    // The sensor may stay silent until the next step; counting then starts at the next sync.
    await update();
    return 'ok';
  },

  async sync(profile: SyncProfile) {
    if (NEEDS_PERMISSION && !(await PermissionsAndroid.check(PERMISSION))) return false;
    const state = (await update()) ?? (await load());
    const today = localDate(Date.now());
    const days = { [today]: 0, ...state.days };
    await api.healthSync({
      source: 'phone',
      devices: [Device.modelName ?? Device.manufacturer ?? 'Phone'],
      days: Object.entries(days).map(([date, steps]) => ({ date, steps, activeKcal: stepsKcal(steps, profile.weightKg), restingHr: null, hrvMs: null })),
      nights: [],
      workouts: [],
    });
    return true;
  },

  async today() {
    return (await load()).days[localDate(Date.now())] ?? 0;
  },
};
