import { useMutation, useQueryClient } from '@tanstack/react-query';
import { StyleSheet, Text, View } from 'react-native';

import { api } from '@/api';
import { useMeMutation } from '@/api/hooks';
import { Button } from '@/components/Button';
import { confirm } from '@/components/Confirm';
import { Screen } from '@/components/Screen';
import { signOutProviders } from '@/lib/auth';
import { openDownload } from '@/lib/download';
import { tr } from '@/lib/i18n';
import { colors, fonts, type, themed } from '@/theme';
import { MIN_AGE } from '@shared/safety';

/**
 * Shown instead of the app to an account whose age is under 18 (they could join at 16 until 0.7).
 * Nothing is collected here; their own data can still be taken along or deleted.
 */
export function AdultsOnly() {
  const qc = useQueryClient();
  const setAge = useMeMutation(() => api.updateProfile({ age: MIN_AGE }));
  const exportData = useMutation({ mutationFn: api.exportData, onSuccess: (r) => openDownload(r.downloadUrl) });
  const logout = useMutation({
    mutationFn: async () => {
      await signOutProviders();
      await api.logout();
    },
    onSuccess: () => qc.clear(),
  });
  const del = useMutation({ mutationFn: api.deleteAccount, onSuccess: () => qc.clear() });
  const busy = setAge.isPending || exportData.isPending || logout.isPending || del.isPending;
  const error = setAge.isError || exportData.isError || logout.isError || del.isError;

  const askDelete = async () => {
    if (
      await confirm({
        title: tr('Delete all data and account?', 'Dzēst visus datus un kontu?'),
        message: tr('This cannot be undone.', 'To nevarēs atsaukt.'),
        confirmLabel: tr('Delete everything', 'Dzēst visu'),
        destructive: true,
      })
    )
      del.mutate();
  };

  return (
    <Screen gap={18} testID="adults-only">
      <View style={{ gap: 10, paddingTop: 24 }}>
        <Text style={styles.h1} accessibilityRole="header">
          {tr('ZestWell is now for adults only', 'ZestWell tagad ir tikai pieaugušajiem')}
        </Text>
        <Text style={styles.body}>
          {tr(
            'The app is for people aged 18 and over, and your profile says you are younger. You can save a copy of your data or delete the account. Until then it stays as it is, and you can come back when you are 18.',
            'Lietotne ir paredzēta cilvēkiem no 18 gadu vecuma, bet tavā profilā norādīts mazāks vecums. Vari saglabāt savu datu kopiju vai dzēst kontu. Līdz tam viss paliek, kā ir, un vari atgriezties, kad būs 18.',
          )}
        </Text>
      </View>
      <View style={{ gap: 10 }}>
        <Button label={tr('Export my data', 'Eksportēt manus datus')} variant="light" onPress={() => exportData.mutate()} disabled={busy} testID="adults-export" />
        <Button label={tr('Delete all data and account', 'Dzēst visus datus un kontu')} variant="danger" onPress={() => void askDelete()} disabled={busy} testID="adults-delete" />
        <Button label={tr('Sign out', 'Iziet no konta')} variant="light" onPress={() => logout.mutate()} disabled={busy} testID="adults-logout" />
      </View>
      {error && <Text style={type.secondary}>{tr('That did not work. Please try again.', 'Neizdevās. Mēģini vēlreiz.')}</Text>}
      <Text style={type.link} accessibilityRole="button" onPress={() => !busy && setAge.mutate(undefined)} testID="adults-confirm">
        {tr('I am 18 or over', 'Man ir vismaz 18 gadi')}
      </Text>
    </Screen>
  );
}

const styles = themed(() => StyleSheet.create({
  h1: { fontFamily: fonts.heading, fontSize: 28, lineHeight: 33, color: colors.ink, letterSpacing: -0.8 },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: colors.ink },
}));
