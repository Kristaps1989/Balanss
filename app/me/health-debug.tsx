import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Share, StyleSheet, Text, View } from 'react-native';

import { useMe, useMovement } from '@/api/hooks';
import { Button } from '@/components/Button';
import { BackButton } from '@/components/Header';
import { Screen } from '@/components/Screen';
import { Loading } from '@/components/States';
import { formatNumber } from '@/lib/format';
import { health } from '@/lib/health';
import { getLang, tr } from '@/lib/i18n';
import { lastSyncError, syncHealth, syncProfile, syncVia } from '@/lib/services';
import { useToday } from '@/lib/today';
import { colors, fonts, radius, type, themed } from '@/theme';

/**
 * Health Connect diagnostics: syncs now, then shows what the store holds per app and device
 * next to what ZestWell saved. For support when steps don't match the watch app.
 */
export default function HealthDebug() {
  const date = useToday();
  const qc = useQueryClient();
  const me = useMe();
  const mv = useMovement(date);
  const report = useQuery({
    queryKey: ['health-diagnostics'],
    queryFn: async () => {
      const ok = await syncHealth(qc, syncProfile(me.data?.profile), true, syncVia(me.data?.devices));
      const err = lastSyncError();
      const line = ok
        ? tr('Sync: done', 'Sinhronizācija: izdevās')
        : err
          ? tr(`Sync DID NOT COMPLETE: ${err}`, `Sinhronizācija NEIZDEVĀS: ${err}`)
          : tr('Sync: nothing to send (no permissions, or Health Connect is not available)', 'Sinhronizācija: nav ko sūtīt (nav atļauju vai Health Connect nav pieejams)');
      return `${line}\n${await health.diagnostics()}`;
    },
    staleTime: 0,
    gcTime: 0,
  });
  const steps = mv.data ? formatNumber(mv.data.today.steps.value) : '…';
  const lastSync = me.data?.devices.lastSyncAt ? new Date(me.data.devices.lastSyncAt).toLocaleString(getLang() === 'lv' ? 'lv-LV' : 'en-GB') : '—';
  const text = [
    `ZestWell ${date}`,
    tr(`Saved on the server today: ${steps} steps`, `Saglabāts serverī šodien: ${steps} soļi`),
    tr(`Last sync: ${lastSync}`, `Pēdējā sinhronizācija: ${lastSync}`),
    '',
    report.data ?? '',
  ].join('\n');

  return (
    <Screen gap={16}>
      <View style={{ marginLeft: -10 }}>
        <BackButton />
      </View>
      <Text style={type.h2} accessibilityRole="header">
        {tr('Health Connect diagnostics', 'Health Connect diagnostika')}
      </Text>
      <Text style={type.secondary}>
        {tr(
          'What Health Connect holds for today and yesterday — by app and device. Send this text if your steps differ from the watch app.',
          'Kas Health Connect ir ierakstīts par šodienu un vakardienu — pa lietotnēm un ierīcēm. Nosūti šo tekstu, ja soļi nesakrīt ar pulksteņa lietotni.',
        )}
      </Text>
      {report.isPending ? (
        <Loading label={tr('Syncing and reading Health Connect…', 'Sinhronizēju un lasu Health Connect…')} />
      ) : (
        <View style={styles.box}>
          <Text style={styles.mono} selectable>
            {report.isError ? tr(`Could not read: ${String(report.error)}`, `Neizdevās nolasīt: ${String(report.error)}`) : text}
          </Text>
        </View>
      )}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button label={tr('Refresh', 'Atjaunot')} variant="light" size="md" onPress={() => report.refetch()} disabled={report.isFetching} style={{ flex: 1 }} />
        <Button label={tr('Send', 'Nosūtīt')} icon="arrowRight" size="md" onPress={() => Share.share({ message: text })} disabled={!report.data} style={{ flex: 1 }} />
      </View>
    </Screen>
  );
}

const styles = themed(() => StyleSheet.create({
  box: { backgroundColor: colors.card, borderRadius: radius.option, padding: 14 },
  mono: { fontFamily: fonts.body, fontSize: 13, lineHeight: 19, color: colors.ink },
}));
