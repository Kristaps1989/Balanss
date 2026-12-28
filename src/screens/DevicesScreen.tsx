import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Device from 'expo-device';
import { router } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, AppState, Linking, Platform, StyleSheet, Text, View } from 'react-native';

import { api } from '@/api';
import { useMe, useMeMutation } from '@/api/hooks';
import { Button } from '@/components/Button';
import { BackButton, StepHeader } from '@/components/Header';
import { Icon } from '@/components/Icon';
import { Screen } from '@/components/Screen';
import { formatNumber, plural } from '@/lib/format';
import { health } from '@/lib/health';
import { phoneSteps } from '@/lib/health/phoneSteps';
import { tr } from '@/lib/i18n';
import { lastSyncError, syncHealth, syncProfile } from '@/lib/services';
import { colors, fonts, radius, type, themed } from '@/theme';

/** Watch apps that can pass data to Health Connect; the phone maker's own comes first. */
const WATCH_APPS = [
  { name: 'Samsung Health', pkg: 'com.sec.android.app.shealth', maker: 'samsung' },
  { name: 'Google Fit', pkg: 'com.google.android.apps.fitness', maker: 'google' },
  { name: 'Fitbit', pkg: 'com.fitbit.FitbitMobile', maker: '' },
  { name: 'Zepp', pkg: 'com.huami.watch.hmwatchmanager', maker: 'xiaomi' },
];

/** Google Play shows "Open" for an installed app and "Install" otherwise, so one link serves both. */
const openApp = (pkg: string) =>
  Linking.openURL(`market://details?id=${pkg}`).catch(() => Linking.openURL(`https://play.google.com/store/apps/details?id=${pkg}`).catch(() => undefined));

type StepState = 'done' | 'now' | 'later';

/**
 * Connect your watch (prototype: Onb-Device.dc.html), written so that nobody has to guess.
 *
 * On Android the connection is three numbered steps, each with a tick when it is done:
 * 1 Health Connect is on the phone, 2 ZestWell may read it, 3 data is really arriving.
 * Only the step that is next has a button. Steps 1 and 2 leave the app (Google Play, the
 * permission screen); every time the user comes back we look again and carry on by
 * ourselves. Step 3 reads the store and says in plain words what it found, because a
 * connection with no data in it looks exactly like one that works.
 *
 * Without a watch, the phone's own step sensor can be used instead (steps only).
 */
export function DevicesScreen({ mode }: { mode: 'onboarding' | 'edit' }) {
  const me = useMe();
  const qc = useQueryClient();
  const isAndroid = Platform.OS === 'android';
  const avail = useQuery({ queryKey: ['health-availability'], queryFn: () => health.availability() });
  const access = useQuery({ queryKey: ['health-access'], queryFn: () => health.hasAccess() });
  const check = useQuery({ queryKey: ['health-check'], queryFn: () => health.check(), enabled: access.data === true });
  const phoneOk = useQuery({ queryKey: ['phone-steps-supported'], queryFn: () => phoneSteps.supported() });
  const phoneToday = useQuery({ queryKey: ['phone-steps-today'], queryFn: () => phoneSteps.today() });
  // 'asked': the permission dialog was shown and gave nothing; the next button opens the permission page instead.
  const [state, setState] = useState<'idle' | 'busy' | 'asked' | 'error'>('idle');
  const [phoneState, setPhoneState] = useState<'idle' | 'busy' | 'denied' | 'no_sensor' | 'error'>('idle');
  const saveDevices = useMeMutation(api.updateDevices);
  const devices = me.data?.devices;
  const connected = !!devices?.connected && devices.source === health.source;
  const onPhone = !!devices?.connected && devices.source === 'phone';

  const installed = avail.data === 'available';
  const allowed = installed && access.data === true;
  const found = check.data;
  const arriving = allowed && !!found && (found.steps > 0 || found.nights > 0);

  /** Permissions are there: upload the first days. */
  const upload = async () => {
    setState('busy');
    try {
      const synced = await syncHealth(qc, syncProfile(me.data?.profile), true, 'store');
      await me.refetch();
      // Permissions are given but nothing reached the server: say so instead of looking connected.
      setState(synced || !lastSyncError() ? 'idle' : 'error');
    } catch {
      setState('error');
    }
  };

  const allow = async () => {
    if (state === 'asked') return health.openSettings();
    setState('busy');
    try {
      const ok = (await health.hasAccess()) || (await health.connect().catch(() => false));
      await access.refetch();
      // Android stops showing the dialog after two refusals, so the next tap opens the permission page itself.
      setState(ok ? 'idle' : 'asked');
    } catch {
      setState('asked');
    }
  };

  // Coming back from Google Play or from the permission screen: look again.
  const lookAgain = async () => {
    await avail.refetch();
    const ok = (await access.refetch()).data;
    if (ok) void check.refetch();
    void phoneToday.refetch();
  };
  const lookAgainRef = useRef(lookAgain);
  useEffect(() => {
    lookAgainRef.current = lookAgain;
  });
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => s === 'active' && void lookAgainRef.current());
    return () => sub.remove();
  }, []);

  // Allowed but the account does not know yet (first time, or a first upload that did not get through): upload once.
  const uploadRef = useRef(upload);
  useEffect(() => {
    uploadRef.current = upload;
  });
  const uploaded = useRef(false);
  const ready = !!me.data;
  useEffect(() => {
    if (!allowed || connected || onPhone || uploaded.current || !ready) return;
    uploaded.current = true;
    void uploadRef.current();
  }, [allowed, connected, onPhone, ready]);

  const startPhone = async () => {
    setPhoneState('busy');
    try {
      const res = await phoneSteps.enable();
      if (res !== 'ok') return setPhoneState(res);
      await syncHealth(qc, syncProfile(me.data?.profile), true, 'phone');
      await Promise.all([me.refetch(), phoneToday.refetch()]);
      setPhoneState(lastSyncError() ? 'error' : 'idle');
    } catch {
      setPhoneState('error');
    }
  };

  const stopPhone = async () => {
    uploaded.current = false;
    await saveDevices.mutateAsync({ connected: false, source: null });
  };

  const managePermissions = async () => {
    await saveDevices.mutateAsync({ connected: false });
    health.openSettings();
  };

  const next = () => (mode === 'onboarding' ? router.push('/goals') : router.back());

  const maker = (Device.manufacturer ?? '').toLowerCase();
  const apps = [...WATCH_APPS].sort((a, b) => Number(b.maker === maker) - Number(a.maker === maker)).slice(0, 3);

  const s1: StepState = installed ? 'done' : 'now';
  const s2: StepState = !installed ? 'later' : allowed ? 'done' : 'now';
  const s3: StepState = !allowed ? 'later' : arriving ? 'done' : 'now';
  const looking = check.isFetching || state === 'busy';

  const guide = (
    <View style={styles.card} testID="health-guide">
      <View style={styles.cardTop}>
        <View style={[styles.icon, { backgroundColor: colors.moveSoft }]}>
          <Icon name="watch" color={colors.moveDeep} size={28} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.cardTitle}>{tr('I have a watch or a band', 'Man ir pulkstenis vai aproce')}</Text>
          <Text style={type.secondary}>{tr('Three short steps. We show which one is next.', 'Trīs īsi soļi. Parādām, kurš ir nākamais.')}</Text>
        </View>
      </View>

      <GuideStep
        n={1}
        state={s1}
        title={tr('Get Health Connect', 'Iegūsti Health Connect')}
        done={tr('Health Connect is on this phone.', 'Health Connect ir šajā tālrunī.')}
        body={tr(
          'A free app from Google that passes your watch data on to ZestWell. Install it, then come back here.',
          'Bezmaksas Google lietotne, kas nodod pulksteņa datus ZestWell. Instalē to un atgriezies šeit.',
        )}>
        <Button
          label={tr('Install from Google Play', 'Instalēt no Google Play')}
          onPress={() => {
            health.openInstall();
          }}
          testID="connect-health"
        />
      </GuideStep>

      <GuideStep
        n={2}
        state={s2}
        title={tr('Allow ZestWell to read it', 'Atļauj ZestWell to nolasīt')}
        done={tr('ZestWell may read your steps and sleep.', 'ZestWell drīkst nolasīt tavus soļus un miegu.')}
        body={
          state === 'asked'
            ? tr(
                'The permissions are not on yet. On the next screen switch on “Allow all”, then come back here.',
                'Atļaujas vēl nav ieslēgtas. Nākamajā logā ieslēdz „Atļaut visu” un atgriezies šeit.',
              )
            : tr(
                'ZestWell reads your steps, active, total and resting energy, heart rate, heart rate variability, sleep, workouts and weight, to show your day and work out your targets. They are stored on our server in the EU and never sold.\n\nIf that is fine with you, tap “Allow”, and on the next screen “Allow all”.',
                'ZestWell nolasa tavus soļus, aktīvo, kopējo un miera enerģiju, pulsu, sirds ritma mainību, miegu, treniņus un svaru, lai parādītu tavu dienu un aprēķinātu mērķus. Dati glabājas mūsu serverī ES un netiek pārdoti.\n\nJa piekrīti, pieskaries „Atļaut” un nākamajā logā — „Atļaut visu”.',
              )
        }>
        <Button
          label={state === 'asked' ? tr('Open permissions', 'Atvērt atļaujas') : tr('Allow', 'Atļaut')}
          onPress={() => void allow()}
          loading={state === 'busy'}
          testID="connect-health"
        />
      </GuideStep>

      <GuideStep
        n={3}
        state={s3}
        title={tr('Check that your data arrives', 'Pārbaudi, vai dati pienāk')}
        done={
          found
            ? tr(
                `It works. We received ${formatNumber(found.steps)} ${plural(found.steps, 'step', 'steps')} and ${found.nights} ${plural(found.nights, 'night', 'nights')} of sleep${found.apps.length ? ` from ${found.apps.join(', ')}` : ''}.`,
                `Viss strādā. Saņēmām ${formatNumber(found.steps)} ${plural(found.steps, 'soli', 'soļus')} un ${found.nights} ${plural(found.nights, 'miega nakti', 'miega naktis')}${found.apps.length ? ` no ${found.apps.join(', ')}` : ''}.`,
              )
            : ''
        }
        body={
          looking
            ? tr('Looking for your steps and sleep…', 'Meklējam tavus soļus un miegu…')
            : tr(
                'Nothing is arriving yet. Open your watch app, find Health Connect in its settings and switch it on. Then come back and tap “Check again”.',
                'Dati vēl nepienāk. Atver sava pulksteņa lietotni, tās iestatījumos atrodi Health Connect un ieslēdz to. Tad atgriezies un pieskaries „Pārbaudīt vēlreiz”.',
              )
        }>
        {looking ? (
          <ActivityIndicator color={colors.accent} style={{ alignSelf: 'flex-start' }} />
        ) : (
          <View style={{ gap: 8 }}>
            <View style={styles.apps}>
              {apps.map((a) => (
                <Button key={a.pkg} label={a.name} variant="light" size="sm" onPress={() => void openApp(a.pkg)} accessibilityLabel={tr(`Open ${a.name}`, `Atvērt ${a.name}`)} />
              ))}
            </View>
            <Button label={tr('Check again', 'Pārbaudīt vēlreiz')} onPress={() => void check.refetch()} testID="health-check-again" />
          </View>
        )}
      </GuideStep>

      {state === 'error' && (
        <Text style={styles.warn} testID="connect-error">
          {tr(
            'Your data could not be sent to ZestWell just now. Check the internet connection and tap “Check again”.',
            'Datus šobrīd neizdevās nosūtīt uz ZestWell. Pārbaudi interneta savienojumu un pieskaries „Pārbaudīt vēlreiz”.',
          )}
          {lastSyncError() ? ` (${lastSyncError()})` : ''}
        </Text>
      )}
      {allowed && (
        <Text style={type.caption}>
          {tr(
            'Polar, Garmin, Oura, Withings and other devices come through Health Connect too — nothing else to connect.',
            'Arī Polar, Garmin, Oura, Withings un citas ierīces pienāk caur Health Connect — atsevišķi nekas nav jāsavieno.',
          )}
        </Text>
      )}
      {mode === 'edit' && allowed && (
        <View style={styles.apps}>
          <Button label={tr('Manage permissions', 'Pārvaldīt atļaujas')} variant="light" size="sm" onPress={managePermissions} />
          <Button label={tr('Diagnostics', 'Diagnostika')} variant="light" size="sm" onPress={() => router.push('/me/health-debug')} />
        </View>
      )}
    </View>
  );

  const stepsToday = phoneToday.data ?? 0;
  const phoneCard = phoneOk.data ? (
    <View style={styles.card} testID="phone-steps">
      <View style={styles.cardTop}>
        <View style={[styles.icon, { backgroundColor: colors.accentSoft }]}>
          <Icon name="phone" color={colors.accentText} size={28} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.cardTitle}>{tr('I have no watch', 'Man nav pulksteņa')}</Text>
          <Text style={type.secondary}>{tr('This phone can count your steps by itself.', 'Šis tālrunis pats var skaitīt tavus soļus.')}</Text>
        </View>
      </View>
      {onPhone ? (
        <View style={styles.ok}>
          <View style={styles.okHead}>
            <Icon name="check" color={colors.moveDeep} size={20} />
            <Text style={styles.okTitle}>{tr('This phone is counting your steps', 'Šis tālrunis skaita tavus soļus')}</Text>
          </View>
          <Text style={styles.okBody}>
            {tr(
              `${formatNumber(stepsToday)} ${plural(stepsToday, 'step', 'steps')} so far today. Carry the phone with you; the count is updated each time you open ZestWell.`,
              `Šodien līdz šim ${formatNumber(stepsToday)} ${plural(stepsToday, 'solis', 'soļi')}. Nēsā tālruni līdzi; skaits atjaunojas katru reizi, kad atver ZestWell.`,
            )}
          </Text>
          <Text style={styles.okBody}>
            {tr('Sleep and heart rate need a watch. Step counts from a phone are approximate.', 'Miegam un pulsam vajadzīgs pulkstenis. Tālruņa skaitītie soļi ir aptuveni.')}
          </Text>
          {mode === 'edit' && (
            <Button label={tr('Stop counting with the phone', 'Beigt skaitīt ar tālruni')} variant="light" size="sm" onPress={stopPhone} style={{ alignSelf: 'flex-start' }} />
          )}
        </View>
      ) : (
        <View style={{ gap: 8 }}>
          <Button
            label={tr('Count steps with this phone', 'Skaitīt soļus ar šo tālruni')}
            variant={arriving ? 'light' : 'dark'}
            onPress={() => void startPhone()}
            loading={phoneState === 'busy'}
            testID="use-phone-steps"
          />
          <Text style={styles.hint}>
            {phoneState === 'denied'
              ? tr(
                  'The phone asked whether ZestWell may see your physical activity, and the answer was no. Tap the button again and choose “Allow”.',
                  'Tālrunis jautāja, vai ZestWell drīkst redzēt tavu fizisko aktivitāti, un atbilde bija nē. Pieskaries pogai vēlreiz un izvēlies „Atļaut”.',
                )
              : phoneState === 'no_sensor'
                ? tr('This phone has no step sensor.', 'Šim tālrunim nav soļu sensora.')
                : phoneState === 'error'
                  ? tr(
                      'The steps could not be sent just now. Check the internet connection and try again.',
                      'Soļus šobrīd neizdevās nosūtīt. Pārbaudi interneta savienojumu un mēģini vēlreiz.',
                    )
                  : tr(
                      'ZestWell reads this phone’s step sensor. The steps per day and the energy worked out from them are stored on our server in the EU. If that is fine with you, tap the button, then “Allow”. Counting starts from now.',
                      'ZestWell nolasa šī tālruņa soļu sensoru. Soļi pa dienām un no tiem aprēķinātā enerģija glabājas mūsu serverī ES. Ja piekrīti, pieskaries pogai un tad „Atļaut”. Skaitīšana sākas no šī brīža.',
                    )}
          </Text>
        </View>
      )}
    </View>
  ) : null;

  /** Platforms without a guided flow yet (iOS until HealthKit arrives, web). */
  const plainCard = (
    <View style={styles.card}>
      <View style={styles.cardTop}>
        <View style={[styles.icon, { backgroundColor: isAndroid ? colors.moveSoft : colors.healthSoft }]}>
          <Icon name={isAndroid ? 'movement' : 'heart'} color={isAndroid ? colors.moveDeep : colors.health} size={28} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.cardTitle}>{isAndroid ? 'Health Connect' : 'Apple Health'}</Text>
          <Text style={type.secondary}>{isAndroid ? tr('For Android phones', 'Android tālruņiem') : tr('iPhone and Apple Watch', 'iPhone un Apple Watch')}</Text>
        </View>
      </View>
      <Text style={type.secondary}>
        {tr('This device does not support the connection yet. You can enter your data by hand.', 'Šī ierīce vēl neatbalsta savienojumu. Datus vari ievadīt manuāli.')}
      </Text>
    </View>
  );

  const guided = isAndroid && avail.data !== undefined && avail.data !== 'unsupported';
  const anyConnection = connected || onPhone;

  return (
    <Screen gap={18} testID="devices">
      {mode === 'onboarding' ? (
        <StepHeader step={3} onBack={() => router.back()} />
      ) : (
        <View style={{ marginLeft: -10 }}>
          <BackButton />
        </View>
      )}
      <View style={{ gap: 6 }}>
        <Text style={styles.h1} accessibilityRole="header">
          {tr('Connect your watch', 'Pievieno savu pulksteni')}
        </Text>
        <Text style={styles.lead}>
          {tr(
            'So your steps, heart rate and sleep show up by themselves. No watch? Your phone can count the steps.',
            'Lai soļi, pulss un miegs parādītos paši. Nav pulksteņa? Soļus var skaitīt tālrunis.',
          )}
        </Text>
      </View>
      {!onPhone && (guided ? guide : avail.data === undefined && isAndroid ? null : plainCard)}
      {phoneCard}
      <View style={{ flexGrow: 1 }} />
      <View style={{ gap: 6 }}>
        <Button label={mode === 'onboarding' ? tr('Next', 'Tālāk') : tr('Done', 'Gatavs')} onPress={next} testID="devices-next" />
        {mode === 'onboarding' && !anyConnection && (
          <Button label={tr('Later — I will enter it by hand', 'Vēlāk — ievadīšu manuāli')} variant="ghost" size="md" onPress={next} testID="devices-later" />
        )}
      </View>
    </Screen>
  );
}

/** One numbered step: a tick and one line when done, the explanation and the button when it is next, greyed out before that. */
function GuideStep({ n, state, title, body, done, children }: { n: number; state: StepState; title: string; body: string; done: string; children: ReactNode }) {
  const isDone = state === 'done';
  const isNow = state === 'now';
  return (
    <View
      style={[styles.step, state === 'later' && { opacity: 0.45 }]}
      accessible={!isNow}
      accessibilityLabel={!isNow ? `${n}. ${title}. ${isDone ? tr('Done', 'Izdarīts') : tr('After the step before', 'Pēc iepriekšējā soļa')}` : undefined}
      testID={`guide-step-${n}-${state}`}>
      <View style={[styles.num, isDone && styles.numDone, isNow && styles.numNow]}>
        {isDone ? <Icon name="check" color={colors.moveDeep} size={20} strokeWidth={3} /> : <Text style={[styles.numText, isNow && styles.numTextNow]}>{n}</Text>}
      </View>
      <View style={{ flex: 1, gap: 8 }}>
        <Text style={styles.stepTitle}>{title}</Text>
        {isDone && !!done && <Text style={styles.stepBody}>{done}</Text>}
        {isNow && <Text style={styles.stepBody}>{body}</Text>}
        {isNow && children}
      </View>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  h1: { fontFamily: fonts.heading, fontSize: 28, lineHeight: 32, color: colors.ink, letterSpacing: -0.8 },
  lead: { ...type.body, color: colors.text2 },
  card: { backgroundColor: colors.card, borderRadius: radius.card, padding: 18, gap: 16 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  icon: { width: 52, height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  cardTitle: { fontFamily: fonts.bodyBold, fontSize: 18, color: colors.ink },
  step: { flexDirection: 'row', gap: 14, alignItems: 'flex-start' },
  num: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.chip },
  numDone: { backgroundColor: colors.moveSoft },
  numNow: { backgroundColor: colors.accent },
  numText: { fontFamily: fonts.bodyBold, fontSize: 17, color: colors.text2 },
  numTextNow: { color: colors.onAccent },
  stepTitle: { fontFamily: fonts.bodyBold, fontSize: 17, lineHeight: 36, color: colors.ink },
  stepBody: { fontFamily: fonts.body, fontSize: 16, lineHeight: 23, color: colors.text2, marginTop: -6 },
  apps: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  ok: { borderRadius: 16, backgroundColor: colors.moveSoft, paddingVertical: 12, paddingHorizontal: 14, gap: 6 },
  okHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  okTitle: { fontFamily: fonts.bodyBold, fontSize: 16, color: colors.moveDeep, flex: 1 },
  okBody: { fontFamily: fonts.body, fontSize: 15, lineHeight: 21, color: colors.text2 },
  warn: { fontFamily: fonts.body, fontSize: 15, lineHeight: 21, color: colors.accentDeep },
  hint: { fontFamily: fonts.body, fontSize: 15, lineHeight: 21, color: colors.text2 },
}));
