import { StyleSheet, Text } from 'react-native';

import type { HealthSource } from '@/api';
import { loc } from '@/lib/i18n';
import { type, themed } from '@/theme';

const LABEL: Record<HealthSource, { en: string; lv: string }> = {
  apple_health: { en: 'Data from Apple Health', lv: 'Dati no Apple Health' },
  health_connect: { en: 'Data from Health Connect', lv: 'Dati no Health Connect' },
  phone: { en: 'Steps counted by this phone', lv: 'Soļus skaita šis tālrunis' },
  manual: { en: 'Entered manually', lv: 'Ievadīts manuāli' },
};

export function SourceNote({ source, devices }: { source: HealthSource; devices?: string[] }) {
  const extra = devices?.length ? ` · ${devices.join(', ')}` : '';
  return <Text style={styles.note}>{loc(LABEL[source]) + extra}</Text>;
}

const styles = themed(() => StyleSheet.create({
  note: type.caption,
}));
