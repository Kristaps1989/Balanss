import type { SyncProfile } from './types';

/**
 * Step counting with the phone's own sensor, for people without a watch.
 * Android only for now (phoneSteps.android.ts); elsewhere it is simply not offered.
 */
export interface PhoneSteps {
  /** True when this phone has a step sensor the app can read. */
  supported(): Promise<boolean>;
  /** Ask for the "physical activity" permission and take the first reading. */
  enable(): Promise<'ok' | 'denied' | 'no_sensor'>;
  /** Read the counter, add the new steps to their days and upload them. False when nothing could be read. */
  sync(profile: SyncProfile): Promise<boolean>;
  /** Steps counted so far today (after a sync). */
  today(): Promise<number>;
}

export const phoneSteps: PhoneSteps = {
  supported: async () => false,
  enable: async () => 'no_sensor',
  sync: async () => false,
  today: async () => 0,
};
