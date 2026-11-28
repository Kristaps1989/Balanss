import type { Profile } from '@shared/api';

/** What the reader needs from the profile: age for HR zones, the rest for resting energy. */
export type SyncProfile = Pick<Profile, 'age' | 'sex' | 'weightKg' | 'heightCm'>;

export type HealthAvailability = 'available' | 'needs_install' | 'unsupported';

/** What the health store actually holds for the last few days: the proof that the connection works. */
export interface HealthCheck {
  steps: number;
  nights: number;
  /** Names of the apps that wrote the data ("Samsung Health", "Google Fit"). */
  apps: string[];
}

export const NO_DATA: HealthCheck = { steps: 0, nights: 0, apps: [] };

export interface HealthConnector {
  /** Which store this platform reads from. */
  source: 'health_connect' | 'apple_health' | null;
  availability(): Promise<HealthAvailability>;
  /** Ask for read permissions; returns true if at least steps and sleep were granted. */
  connect(): Promise<boolean>;
  /** Read the last `days` days and upload them. Returns false if nothing could be read. */
  sync(days: number, profile: SyncProfile): Promise<boolean>;
  /** True when steps or sleep can be read right now (given in the dialog or later in the store's own settings). */
  hasAccess(): Promise<boolean>;
  /** Steps and nights found in the store for the last 3 days, and which apps wrote them. Needs access. */
  check(): Promise<HealthCheck>;
  /** Opens the app-store page of the health store app, for `needs_install`. */
  openInstall(): void;
  /** Opens this app's permission page in the health store (or the store's settings where there is no such page). */
  openSettings(): void;
  /** Plain-text report of what the health store holds for today and yesterday (steps per app and device), for support. */
  diagnostics(): Promise<string>;
}
