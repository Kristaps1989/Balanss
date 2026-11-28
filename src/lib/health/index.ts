import { tr } from '../lang';
import { NO_DATA, type HealthConnector } from './types';

export * from './types';

/** Web (and any platform without a health store): nothing to connect. */
export const health: HealthConnector = {
  source: null,
  availability: async () => 'unsupported',
  connect: async () => false,
  sync: async () => false,
  hasAccess: async () => false,
  check: async () => NO_DATA,
  openInstall: () => undefined,
  openSettings: () => undefined,
  diagnostics: async () => tr('Diagnostics are not available on this device.', 'Diagnostika nav pieejama šajā ierīcē.'),
};
