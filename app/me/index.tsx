import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import type { ReactNode } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { api, type Reminders } from '@/api';
import { useMe, useMeMutation } from '@/api/hooks';
import { Card } from '@/components/Card';
import { confirm } from '@/components/Confirm';
import { Segmented, Toggle } from '@/components/Controls';
import { BackButton } from '@/components/Header';
import { Icon, type IconName } from '@/components/Icon';
import { LangSwitch } from '@/components/LangSwitch';
import { ProBadge, ProCard } from '@/components/ProCard';
import { Screen } from '@/components/Screen';
import { ErrorState, Loading } from '@/components/States';
import { TraitBars } from '@/components/TraitBars';
import { signOutProviders } from '@/lib/auth';
import { openDownload } from '@/lib/download';
import { duration, formatNumber, litres, monthYear, plural } from '@/lib/format';
import { loc, tr } from '@/lib/i18n';
import { shortDate } from '@/lib/report';
import { privacyUrl, supportUrl, termsUrl } from '@/lib/links';
import { themePrefs, useThemeStore } from '@/lib/theme';
import { colors, fonts, radius, type, themed } from '@/theme';
import type { Loc } from '@shared/i18n';
import { PERSONALITY_ITEMS } from '@shared/personality';

const REMINDERS: { key: keyof Pick<Reminders, 'water' | 'food' | 'move' | 'sleepWindow'>; label: Loc }[] = [
  { key: 'water', label: { en: 'Water', lv: 'Ūdens' } },
  { key: 'food', label: { en: 'Meal logging', lv: 'Maltīšu ieraksti' } },
  { key: 'move', label: { en: 'Movement', lv: 'Kustība' } },
  { key: 'sleepWindow', label: { en: 'Sleep window', lv: 'Miega logs' } },
];

const GOAL_LABEL: Record<'health' | 'fit' | 'weight' | 'routine', Loc> = {
  health: { en: 'health', lv: 'veselība' },
  fit: { en: 'fitness', lv: 'forma' },
  weight: { en: 'weight', lv: 'svars' },
  routine: { en: 'routine', lv: 'rutīna' },
};

const DIET_LABEL: Record<'any' | 'vegetarian' | 'vegan' | 'pescatarian', Loc> = {
  any: { en: 'I eat everything', lv: 'Ēdu visu' },
  vegetarian: { en: 'Vegetarian', lv: 'Veģetārs' },
  vegan: { en: 'Vegan', lv: 'Vegāns' },
  pescatarian: { en: 'Pescatarian', lv: 'Peskatārs' },
};

/** Es (prototype: Me.dc.html). */
export default function MeScreen() {
  const qc = useQueryClient();
  const me = useMe();
  const setTone = useMeMutation(api.setTone);
  const reminders = useMeMutation(api.updateReminders);
  const setAi = useMeMutation(api.setAiPersonalization);
  const proTest = useMeMutation(api.setProTest);
  const deletePersonality = useMeMutation(api.deletePersonality);
  const exportData = useMutation({ mutationFn: api.exportData, onSuccess: (r) => openDownload(r.downloadUrl) });
  const logout = useMutation({
    mutationFn: async () => {
      await signOutProviders();
      await api.logout();
    },
    onSuccess: () => qc.clear(),
  });
  const del = useMutation({ mutationFn: api.deleteAccount, onSuccess: () => qc.clear() });
  const themePref = useThemeStore((s) => s.pref);
  const setThemePref = useThemeStore((s) => s.setPref);

  if (me.isPending) return <Loading />;
  if (!me.data) return <ErrorState onRetry={() => me.refetch()} />;
  const m = me.data;
  const p = m.profile;
  const pers = m.personality;
  const canRetest = !pers || new Date(pers.retestFrom) <= new Date();
  const weightGoal =
    p.goals.includes('weight') && p.goalWeightKg
      ? tr(`Desired weight ${formatNumber(p.goalWeightKg)} kg`, `Vēlamais svars ${formatNumber(p.goalWeightKg)} kg`)
      : null;
  const goalText = [weightGoal, ...p.goals.filter((g) => g !== 'weight').map((g) => loc(GOAL_LABEL[g]))].filter(Boolean).join(' · ') || '—';
  const sourceName = m.devices.source === 'health_connect' ? 'Health Connect' : m.devices.source === 'apple_health' ? 'Apple Health' : null;

  return (
    <Screen testID="me">
      <View style={{ marginLeft: -10, marginBottom: -6 }}>
        <BackButton />
      </View>
      <Pressable onPress={() => router.push('/me/basics')} accessibilityRole="button" accessibilityLabel={tr('Edit profile', 'Labot profilu')} style={styles.head}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{(p.firstName || '?').charAt(0).toUpperCase()}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{p.firstName || tr('Profile', 'Profils')}</Text>
          <Text style={type.secondary}>
            {tr(`${p.age} years`, `${p.age} gadi`)} · {p.heightCm} cm · {formatNumber(p.weightKg, Number.isInteger(p.weightKg) ? 0 : 1)} kg
          </Text>
        </View>
        <Icon name="edit" color={colors.caption} size={20} />
      </Pressable>

      {m.plan !== 'pro' && !m.care.active && (
        <ProCard
          testID="pro-banner"
          kicker="ZestWell Pro"
          title={tr('Your full report, recipes for today and unlimited photos', 'Pilns pārskats, receptes šodienai un foto bez limita')}
          cta={tr('See what is included', 'Skatīt, kas iekļauts')}
          href="/me/pro"
          label="ZestWell Pro"
        />
      )}

      {(m.plan === 'pro' || m.proTest?.available) && (
        <Card style={styles.section} testID="pro-section">
          {m.plan === 'pro' && (
            <Pressable onPress={() => router.push('/me/pro')} accessibilityRole="button" style={[styles.line, styles.first]}>
              <View style={styles.inline}>
                <ProBadge />
                <Text style={styles.rowTitleBold}>{tr('Your Pro tools', 'Tavi Pro rīki')}</Text>
              </View>
              <Icon name="chevron" color={colors.caption} size={20} />
            </Pressable>
          )}
          {m.proTest?.available && (
            <View style={[styles.line, m.plan !== 'pro' && styles.first, { paddingVertical: 10 }]}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.rowTitle}>{tr('Pro test mode', 'Pro izmēģinājuma režīms')}</Text>
                <Text style={type.caption}>
                  {m.proTest.until
                    ? tr(`Free, on until ${shortDate(m.proTest.until)}`, `Bez maksas, ieslēgts līdz ${shortDate(m.proTest.until)}`)
                    : tr('All Pro features free for 30 days, no payment', 'Visas Pro funkcijas 30 dienas bez maksas')}
                </Text>
              </View>
              <Toggle value={!!m.proTest.until} onChange={(v) => proTest.mutate(v)} label={tr('Pro test mode', 'Pro izmēģinājuma režīms')} testID="pro-test-toggle" />
            </View>
          )}
        </Card>
      )}

      <Card style={styles.card}>
        <View style={styles.cardHead}>
          <Text style={type.section}>{tr('Personality profile', 'Personības profils')}</Text>
          {pers && <Text style={type.caption}>{pers.styleName}</Text>}
        </View>
        {pers ? (
          <>
            <Pressable onPress={() => router.push('/me/personality')} accessibilityRole="button" accessibilityLabel={tr('View personality profile', 'Skatīt personības profilu')}>
              <TraitBars personality={pers} short />
            </Pressable>
            <Pressable onPress={() => router.push('/me/tone')} accessibilityRole="button" style={styles.toneLink}>
              <Text style={styles.toneLinkText}>{tr('Same data, different tone', 'Tie paši dati, cits tonis')}</Text>
              <Icon name="chevron" color={colors.accentDeep} size={20} />
            </Pressable>
            <View style={styles.rowToggle}>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>{tr('Go back to a neutral tone', 'Atgriezties uz neitrālu toni')}</Text>
                <Text style={type.secondary}>{tr('Tips without the personality fit', 'Ieteikumi bez personības pielāgojuma')}</Text>
              </View>
              <Toggle
                value={m.tonePreference === 'neutral'}
                onChange={(v) => setTone.mutate(v ? 'neutral' : 'auto')}
                label={tr('Neutral tone', 'Neitrāls tonis')}
                testID="neutral-toggle"
              />
            </View>
            {canRetest ? (
              <Pressable onPress={() => router.push('/me/personality-test')} accessibilityRole="button" style={styles.inline}>
                <Icon name="clock" color={colors.accentText} size={18} />
                <Text style={[type.link]}>{tr('Retake the test', 'Atkārtot testu')}</Text>
              </Pressable>
            ) : (
              <View style={styles.inline}>
                <Icon name="clock" color={colors.caption} size={18} />
                <Text style={type.caption}>
                  {tr(`You can retake the test from ${monthYear(pers.retestFrom)}`, `Atkārtot testu varēsi no ${monthYear(pers.retestFrom)}`)}
                </Text>
              </View>
            )}
          </>
        ) : (
          <>
            <Text style={type.secondary}>
              {tr(
                `No profile yet, so tips come in a neutral tone. 1 minute, ${PERSONALITY_ITEMS.length} statements, and they will fit you.`,
                `Profila nav — ieteikumi ir neitrālā tonī. 1 minūte, ${PERSONALITY_ITEMS.length} apgalvojumi, un tie pielāgosies tev.`,
              )}
            </Text>
            <Pressable
              onPress={async () => {
                const ok = await confirm({
                  title: tr('Find out your style?', 'Uzzināt savu stilu?'),
                  message: tr(
                    'I allow my result to be used to tailor my tips. This can be changed or deleted at any time. This is not a clinical or diagnostic test.',
                    'Atļauju izmantot rezultātu ieteikumu pielāgošanai. To var mainīt vai dzēst jebkurā brīdī. Šis nav klīnisks vai diagnostisks tests.',
                  ),
                  confirmLabel: tr('I agree, start', 'Piekrītu, sākt'),
                });
                if (ok) router.push('/me/personality-test');
              }}
              accessibilityRole="button"
              style={styles.toneLink}>
              <Text style={styles.toneLinkText}>{tr('Find out your style', 'Uzzināt savu stilu')}</Text>
              <Icon name="chevron" color={colors.accentDeep} size={20} />
            </Pressable>
          </>
        )}
      </Card>

      <Section title={tr('Goals', 'Mērķi')} onPress={() => router.push('/me/goals')} actionLabel={tr('Edit', 'Labot')}>
        <KV k={tr('Goals', 'Mērķi')} v={goalText} />
        <KV k={tr('Energy', 'Enerģija')} v={`${formatNumber(m.targets.kcal)} kcal`} />
        <KV k={tr('Protein', 'Olbaltumvielas')} v={`${m.targets.proteinG} g`} />
        <KV
          k={tr('Water · steps · sleep', 'Ūdens · soļi · miegs')}
          v={`${litres(m.targets.waterMl)} · ${formatNumber(m.targets.steps)} · ${duration(m.targets.sleepMin)}`}
        />
      </Section>

      <Section title={tr('Eating habits', 'Ēšanas paradumi')} onPress={() => router.push('/me/preferences')} actionLabel={tr('Change', 'Mainīt')}>
        <KV k={tr('Diet', 'Uzturs')} v={loc(DIET_LABEL[m.preferences.diet])} />
        <KV
          k={tr('I avoid', 'Izvairos no')}
          v={
            m.preferences.avoid.length
              ? tr(
                  `${m.preferences.avoid.length} ${plural(m.preferences.avoid.length, 'food group', 'food groups')}`,
                  `${m.preferences.avoid.length} produktu grupām`,
                )
              : '—'
          }
        />
      </Section>

      <Section title={tr('AI and privacy', 'AI un privātums')}>
        <View style={styles.line}>
          <View style={{ flex: 1 }}>
            <Text style={styles.rowTitle}>{tr('AI personalisation', 'AI personalizācija')}</Text>
            <Text style={type.caption}>{tr('Tips and questions based on your data', 'Ieteikumi un jautājumi no tavu datu analīzes')}</Text>
          </View>
          <Toggle value={m.aiPersonalization} onChange={(v) => setAi.mutate(v)} label={tr('AI personalisation', 'AI personalizācija')} testID="me-ai-toggle" />
        </View>
        <Pressable onPress={() => router.push('/me/ai')} accessibilityRole="button" style={[styles.line, { minHeight: 52 }]}>
          <Text style={styles.rowTitle}>{tr('How the AI works and what data it uses', 'Kā darbojas AI un kādi dati tiek izmantoti')}</Text>
          <Icon name="chevron" color={colors.caption} size={20} />
        </Pressable>
      </Section>

      <Section title={tr('Devices', 'Ierīces')}>
        <Pressable onPress={() => router.push('/me/devices')} accessibilityRole="button" style={styles.device}>
          <View style={[styles.devIcon, { backgroundColor: m.devices.source === 'apple_health' ? colors.healthSoft : colors.moveSoft }]}>
            <Icon name={m.devices.source === 'apple_health' ? 'heart' : 'movement'} color={m.devices.source === 'apple_health' ? colors.health : colors.moveDeep} size={22} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.rowTitleBold}>{sourceName ?? tr('Not connected', 'Nav savienots')}</Text>
            <Text style={type.secondary}>
              {m.devices.devices.length ? m.devices.devices.join(' · ') : tr('Add a watch or phone', 'Pievieno pulksteni vai telefonu')}
            </Text>
          </View>
          <Text style={[styles.status, { color: m.devices.connected ? colors.moveDeep : colors.accentText }]}>
            {m.devices.connected ? tr('Synced', 'Sinhronizēts') : tr('Connect', 'Savienot')}
          </Text>
        </Pressable>
      </Section>

      <Section title={tr('Language', 'Valoda')}>
        <View style={{ paddingTop: 2, paddingBottom: 12, gap: 8 }}>
          <LangSwitch compact={false} returnTo="/me" testID="lang-picker" />
          <Text style={type.caption}>
            {tr('Tips, reminders and recipes follow this language too.', 'Arī ieteikumi, atgādinājumi un receptes būs šajā valodā.')}
          </Text>
        </View>
      </Section>

      <Section title={tr('Appearance', 'Izskats')}>
        <View style={{ paddingTop: 2, paddingBottom: 12, gap: 8 }} testID="theme-picker">
          <Segmented options={themePrefs()} value={themePref} onChange={(v) => setThemePref(v, '/me')} />
          <Text style={type.caption}>
            {tr('Dark mode is the default. “Same as phone” follows your phone’s setting.', 'Tumšais režīms ir noklusējums. “Kā tālrunī” seko tālruņa iestatījumam.')}
          </Text>
        </View>
      </Section>

      <Section title={tr('Reminders', 'Atgādinājumi')}>
        {REMINDERS.map((r) => (
          <View key={r.key} style={styles.line}>
            <Text style={styles.rowTitle}>{loc(r.label)}</Text>
            <Toggle value={m.reminders[r.key]} onChange={(v) => reminders.mutate({ [r.key]: v })} label={loc(r.label)} testID={`reminder-${r.key}`} />
          </View>
        ))}
        <View style={[styles.lineTop, { paddingTop: 10, paddingBottom: 12, gap: 8 }]}>
          <Text style={styles.rowTitle}>{tr('How often', 'Cik bieži')}</Text>
          <Segmented
            options={[
              { value: 'low', label: tr('Rarely', 'Reti') },
              { value: 'mid', label: tr('Sometimes', 'Vidēji') },
              { value: 'high', label: tr('Often', 'Bieži') },
            ]}
            value={m.reminders.frequency}
            onChange={(f) => reminders.mutate({ frequency: f })}
          />
        </View>
      </Section>

      <Section title={tr('Privacy and data', 'Privātums un dati')}>
        <Row label={tr('Privacy policy', 'Privātuma politika')} icon="lock" onPress={() => void Linking.openURL(privacyUrl())} />
        <Row label={tr('Terms of use', 'Lietošanas noteikumi')} icon="check" onPress={() => void Linking.openURL(termsUrl())} />
        <Row label={tr('Help and contact', 'Palīdzība un saziņa')} icon="chat" onPress={() => void Linking.openURL(supportUrl())} />
        <Row
          label={
            exportData.isPending
              ? tr('Preparing…', 'Sagatavoju…')
              : exportData.isSuccess
                ? tr('Export ready — download opened', 'Eksports gatavs — lejupielāde atvērta')
                : tr('Export my data', 'Eksportēt manus datus')
          }
          icon="download"
          onPress={() => exportData.mutate()}
        />
        {pers && (
          <Row
            label={tr('Delete personality profile', 'Dzēst personības profilu')}
            icon="trash"
            onPress={async () => {
              if (
                await confirm({
                  title: tr('Delete personality profile?', 'Dzēst personības profilu?'),
                  message: tr(
                    'Your test answers and result will be deleted. Tips will come in a neutral tone.',
                    'Testa atbildes un rezultāts tiks izdzēsti. Ieteikumi būs neitrālā tonī.',
                  ),
                  confirmLabel: tr('Delete profile', 'Dzēst profilu'),
                  destructive: true,
                })
              )
                deletePersonality.mutate();
            }}
          />
        )}
        <Row
          label={tr('Delete all data and account', 'Dzēst visus datus un kontu')}
          icon="trash"
          danger
          onPress={async () => {
            if (
              await confirm({
                title: tr('Delete all data and account?', 'Dzēst visus datus un kontu?'),
                message: tr(
                  'We will permanently delete your profile, meals, health data, personality profile and account. This cannot be undone.',
                  'Neatgriezeniski izdzēsīsim profilu, maltītes, veselības datus, personības profilu un kontu. To nevarēs atsaukt.',
                ),
                confirmLabel: tr('Delete everything', 'Dzēst visu'),
                destructive: true,
              })
            )
              del.mutate();
          }}
        />
      </Section>

      <Section title={tr('Account', 'Konts')}>
        <KV k={tr('Email', 'E-pasts')} v={m.email} />
        <KV k={tr('Plan', 'Plāns')} v={m.plan === 'pro' ? (m.proTest?.until ? tr('Pro (test)', 'Pro (izmēģinājums)') : 'Pro') : tr('Free', 'Bezmaksas')} />
        <Row label={tr('Sign out', 'Iziet no konta')} icon="logout" onPress={() => logout.mutate()} />
      </Section>

    </Screen>
  );
}

function Section({ title, children, onPress, actionLabel }: { title: string; children: ReactNode; onPress?: () => void; actionLabel?: string }) {
  return (
    <Card style={styles.section}>
      <View style={styles.sectionHead}>
        <Text style={type.section}>{title}</Text>
        {onPress && (
          <Pressable onPress={onPress} accessibilityRole="button" hitSlop={8} style={{ paddingVertical: 8, paddingLeft: 12 }}>
            <Text style={type.link}>{actionLabel}</Text>
          </Pressable>
        )}
      </View>
      {children}
    </Card>
  );
}

function KV({ k, v }: { k: string; v: string }) {
  return (
    <View style={styles.line}>
      <Text style={styles.k}>{k}</Text>
      <Text style={styles.v}>{v}</Text>
    </View>
  );
}

function Row({ label, icon, onPress, danger, href }: { label: string; icon: IconName; onPress?: () => void; danger?: boolean; href?: Href }) {
  return (
    <Pressable
      onPress={onPress ?? (href ? () => router.push(href) : undefined)}
      accessibilityRole="button"
      style={({ pressed }) => [styles.line, { minHeight: 52 }, pressed && { opacity: 0.7 }]}>
      <Text style={[styles.rowTitle, danger && { color: colors.accentDeep, fontFamily: fonts.bodySemi }]}>{label}</Text>
      <Icon name={icon} color={danger ? colors.accentDeep : colors.caption} size={20} />
    </Pressable>
  );
}

const styles = themed(() => StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatar: { width: 60, height: 60, borderRadius: 30, backgroundColor: colors.avatar, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: fonts.heading, fontSize: 24, color: colors.ink, letterSpacing: -0.7 },
  name: { fontFamily: fonts.heading, fontSize: 28, lineHeight: 32, color: colors.ink, letterSpacing: -0.8 },
  card: { padding: 18, gap: 14 },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' },
  toneLink: {
    minHeight: 52,
    borderRadius: 16,
    backgroundColor: colors.accentSoft,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  toneLinkText: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.accentDeep },
  rowToggle: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowTitle: { fontFamily: fonts.body, fontSize: 15, color: colors.ink, flexShrink: 1 },
  rowTitleBold: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.ink },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 32 },
  section: { paddingVertical: 6, paddingHorizontal: 18, borderRadius: radius.card },
  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 12, paddingBottom: 4 },
  line: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 48, borderTopWidth: 1, borderTopColor: colors.divider, gap: 12 },
  first: { borderTopWidth: 0 },
  lineTop: { borderTopWidth: 1, borderTopColor: colors.divider },
  k: { fontFamily: fonts.body, fontSize: 15, color: colors.text2 },
  v: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.ink, flexShrink: 1, textAlign: 'right' },
  device: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, borderTopWidth: 1, borderTopColor: colors.divider },
  devIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  status: { fontFamily: fonts.bodySemi, fontSize: 13 },
}));
