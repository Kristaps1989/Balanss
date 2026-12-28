import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { ApiError, type WeeklyPreview, type WeeklySummary } from '@/api';
import { useMe, useWeeklyPreview, useWeeklySummary } from '@/api/hooks';
import { AiLabel, AiReport } from '@/components/AiLabel';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { BackButton } from '@/components/Header';
import { Icon } from '@/components/Icon';
import { Screen } from '@/components/Screen';
import { ProBadge } from '@/components/ProCard';
import { ErrorState, Loading } from '@/components/States';
import { duration, formatNumber, plural } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { useToday } from '@/lib/today';
import { colors, fonts, radius, type, themed } from '@/theme';

/** Nedēļas AI kopsavilkums (Pro): patterns from the last weeks, phrased in the user's tone. */
export default function Summary() {
  const date = useToday();
  const me = useMe();
  const pro = me.data?.plan === 'pro';
  const s = useWeeklySummary(date, pro);
  const free = useWeeklyPreview(date, !!me.data && !pro);
  const header = (
    <View style={{ marginLeft: -10 }}>
      <BackButton />
    </View>
  );
  if (me.data && !pro) {
    return (
      <Screen testID="summary-preview">
        {header}
        <Text style={styles.h1} accessibilityRole="header">
          {tr('Your week', 'Tava nedēļa')}
        </Text>
        {free.isPending ? <Loading /> : <Preview p={free.data} />}
      </Screen>
    );
  }
  if (s.isPending) return <Screen>{header}<Loading label={tr('Looking at your week…', 'Analizēju nedēļu…')} /></Screen>;
  if (s.isError) {
    return s.error instanceof ApiError && s.error.status === 402 ? (
      <Screen>
        {header}
        <Button label={tr('Find out about Pro', 'Uzzināt par Pro')} onPress={() => router.replace('/me/pro')} />
      </Screen>
    ) : (
      <ErrorState onRetry={() => s.refetch()} />
    );
  }
  const d = s.data;
  const [sd, sm] = [d.periodStart.slice(8, 10), d.periodStart.slice(5, 7)];
  const [ed, em] = [d.periodEnd.slice(8, 10), d.periodEnd.slice(5, 7)];
  return (
    <Screen testID="summary">
      {header}
      <View style={{ gap: 6 }}>
        <Text style={styles.over}>
          {tr('Week', 'Nedēļa')} · {Number(sd)}.{sm}.–{Number(ed)}.{em}.
        </Text>
        <Text style={styles.h1} accessibilityRole="header">
          {d.headline}
        </Text>
      </View>

      <Stats s={d.stats} />

      {d.observations.map((o) => (
        <Card key={o.title} style={styles.card}>
          <Text style={type.section}>{o.title}</Text>
          <Text style={styles.body}>{o.text}</Text>
        </Card>
      ))}

      <View style={styles.suggestion}>
        <View style={styles.row}>
          <Icon name="bulb" color={colors.accentDeep} size={18} />
          <Text style={styles.sugTitle}>{tr('One small step for next week', 'Viens mazs solis nākamnedēļ')}</Text>
        </View>
        <Text style={styles.body}>{d.suggestion}</Text>
      </View>

      <Card style={styles.card}>
        <View style={styles.row}>
          <Icon name="chat" color={colors.accentDeep} size={18} />
          <Text style={styles.sugTitle}>{tr('Something to think about', 'Pārdomām')}</Text>
        </View>
        <Text style={styles.body}>{d.reflection}</Text>
      </Card>

      {d.findings.length > 0 && (
        <Card style={styles.card}>
          <Text style={type.section}>{tr('What I noticed in the data', 'Ko pamanīju datos')}</Text>
          {d.findings.map((f) => (
            <View key={f.kind + f.fact} style={styles.finding}>
              <Icon name={f.polarity === 'positive' ? 'check' : 'target'} color={f.polarity === 'positive' ? colors.moveDeep : colors.accentText} size={18} />
              <Text style={[styles.body, { flex: 1, fontSize: 14 }]}>{f.fact}</Text>
            </View>
          ))}
        </Card>
      )}

      <AiLabel ai={d.aiGenerated} />
      {d.aiGenerated && <AiReport kind="summary" />}
      <Text style={type.caption}>
        {tr(
          `Based on ${d.stats.daysLogged} ${plural(d.stats.daysLogged, 'day', 'days')} with entries. The analysis describes habits, not your state of health.`,
          `Balstīts uz ${d.stats.daysLogged} dienām ar ierakstiem. Analīze apraksta paradumus, nevis veselības stāvokli.`,
        )}
      </Text>
    </Screen>
  );
}

/** Free plan: the real numbers and one real pattern, then what the full summary adds. */
function Preview({ p }: { p: WeeklyPreview | undefined }) {
  const more = p ? p.patterns - 1 : 0;
  const locked = [
    ...(more > 0 ? [tr(`${more} more ${plural(more, 'pattern', 'patterns')} from your own data`, `Vēl ${more} ${plural(more, 'likumsakarība', 'likumsakarības')} no taviem datiem`)] : []),
    tr('What is working, and why', 'Kas strādā un kāpēc'),
    tr('One small step for next week, in your style', 'Viens mazs solis nākamnedēļ, tavā stilā'),
    tr('A new summary every week', 'Jauns kopsavilkums katru nedēļu'),
  ];
  return (
    <>
      {p && p.stats.daysLogged > 0 && <Stats s={p.stats} />}
      {p?.first ? (
        <Card style={styles.card}>
          <Text style={type.section}>{tr('What I noticed in the data', 'Ko pamanīju datos')}</Text>
          <View style={styles.finding}>
            <Icon name={p.first.polarity === 'positive' ? 'check' : 'target'} color={p.first.polarity === 'positive' ? colors.moveDeep : colors.accentText} size={18} />
            <Text style={[styles.body, { flex: 1 }]}>{p.first.fact}</Text>
          </View>
        </Card>
      ) : (
        <Text style={type.secondary}>
          {tr('Your first patterns appear after about five days of entries.', 'Pirmās likumsakarības parādās pēc apmēram piecām dienām ar ierakstiem.')}
        </Text>
      )}
      <View style={styles.suggestion}>
        <View style={styles.row}>
          <ProBadge />
          <Text style={styles.sugTitle}>{tr('In the whole summary', 'Pilnajā kopsavilkumā')}</Text>
        </View>
        {locked.map((t) => (
          <View key={t} style={styles.finding}>
            <Icon name="lock" color={colors.accentDeep} size={18} />
            <Text style={[styles.body, { flex: 1 }]}>{t}</Text>
          </View>
        ))}
      </View>
      <Button label={tr('Open the whole summary with Pro', 'Atvērt visu kopsavilkumu ar Pro')} onPress={() => router.push('/me/pro')} testID="summary-unlock" />
      <Text style={type.caption}>{tr('The analysis describes habits, not your state of health.', 'Analīze apraksta paradumus, nevis veselības stāvokli.')}</Text>
    </>
  );
}

function Stats({ s }: { s: WeeklySummary['stats'] }) {
  return (
    <View style={styles.stats}>
      <Stat label={tr('Avg. kcal', 'Vidēji kcal')} value={formatNumber(s.avgKcal)} />
      <Stat label={tr('Protein', 'Olbaltumv.')} value={`${formatNumber(s.avgProteinG)} g`} />
      {s.avgSteps !== null && <Stat label={tr('Steps', 'Soļi')} value={formatNumber(s.avgSteps)} />}
      {s.avgSleepMin !== null && <Stat label={tr('Sleep', 'Miegs')} value={duration(s.avgSleepMin)} />}
    </View>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={type.caption}>{label}</Text>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  over: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.accentText },
  h1: { fontFamily: fonts.heading, fontSize: 28, lineHeight: 32, color: colors.ink, letterSpacing: -0.8 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  stat: { flexGrow: 1, minWidth: '22%', backgroundColor: colors.card, borderRadius: 16, padding: 12, gap: 2 },
  statValue: { fontFamily: fonts.number, fontSize: 18, color: colors.ink },
  card: { padding: 18, gap: 8 },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: colors.ink },
  suggestion: { backgroundColor: colors.accentSoft, borderRadius: radius.card, padding: 18, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sugTitle: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.accentDeep },
  finding: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', paddingTop: 4 },
}));
