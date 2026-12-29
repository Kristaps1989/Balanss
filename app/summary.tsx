import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Share, StyleSheet, Text, View } from 'react-native';

import type { ReportDays, WeeklyPreview, WeeklySummary } from '@/api';
import { useMe, useReport, useWeeklyPreview, useWeeklySummary } from '@/api/hooks';
import { AiLabel, AiReport } from '@/components/AiLabel';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Segmented } from '@/components/Controls';
import { BackButton } from '@/components/Header';
import { Icon } from '@/components/Icon';
import { Screen } from '@/components/Screen';
import { ProBadge } from '@/components/ProCard';
import { Averages, DayRhythm, Foods, Helpers, Sources } from '@/components/ReportSections';
import { Loading } from '@/components/States';
import { duration, formatNumber, plural } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { reportText, shortDate } from '@/lib/report';
import { useToday } from '@/lib/today';
import { colors, fonts, radius, type, themed } from '@/theme';

/**
 * Pārskats (Pro): the last 7 or 30 days. The week opens with the AI summary in the user's tone;
 * both periods then show the user's own entries put together (averages, foods, what is easy to add).
 */
export default function Summary() {
  const date = useToday();
  const me = useMe();
  const pro = me.data?.plan === 'pro';
  const [days, setDays] = useState<ReportDays>(7);
  const report = useReport(date, days, pro);
  const free = useWeeklyPreview(date, !!me.data && !pro);
  const header = (
    <View style={styles.header}>
      <BackButton />
      {pro && report.data?.enough && (
        <Pressable
          onPress={() => void Share.share({ message: reportText(report.data) }).catch(() => {})}
          accessibilityRole="button"
          accessibilityHint={tr('You choose where to send it', 'Tu izvēlies, kur to sūtīt')}
          hitSlop={8}
          style={styles.share}
          testID="report-share">
          <Text style={type.link}>{tr('Share', 'Dalīties')}</Text>
        </Pressable>
      )}
    </View>
  );
  if (me.isPending) return <Loading />;
  if (!pro) {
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
  const r = report.data;
  return (
    <Screen testID="summary">
      {header}
      <Segmented
        options={[
          { value: 7, label: tr('7 days', '7 dienas') },
          { value: 30, label: tr('30 days', '30 dienas') },
        ]}
        value={days}
        onChange={setDays}
      />
      {days === 7 ? <WeekText date={date} /> : r && <Heading period={r} title={tr('Your last 30 days', 'Tavas pēdējās 30 dienas')} />}

      {report.isPending ? (
        <Loading label={tr('Putting your entries together…', 'Apkopoju tavus ierakstus…')} />
      ) : !r ? (
        <Button label={tr('Try again', 'Mēģināt vēlreiz')} variant="light" onPress={() => report.refetch()} />
      ) : r.enough ? (
        <>
          <Helpers r={r} />
          <Averages r={r} />
          <Foods r={r} />
          <Sources r={r} />
          <DayRhythm r={r} />
        </>
      ) : (
        <Card style={styles.card} testID="report-wait">
          <Text style={type.section}>{tr('Your averages and foods', 'Tavi vidējie rādītāji un produkti')}</Text>
          <Text style={styles.body}>
            {tr(
              `They appear after 3 days with at least 2 meals each. So far there are ${r.loggedDays}. You can also fill in earlier days on Food.`,
              `Tie parādīsies pēc 3 dienām, kurās ir vismaz 2 maltītes. Pagaidām tādas ir ${r.loggedDays}. Iepriekšējās dienas vari aizpildīt sadaļā Uzturs.`,
            )}
          </Text>
          <Button label={tr('Add food', 'Pievienot ēdienu')} variant="light" size="md" onPress={() => router.push('/food-add')} />
        </Card>
      )}
      {days === 7 && <MorePatterns date={date} />}
      <Text style={type.caption}>
        {r?.enough &&
          tr(
            `Based on ${r.loggedDays} ${plural(r.loggedDays, 'day', 'days')} with entries. `,
            `Balstīts uz ${r.loggedDays} ${plural(r.loggedDays, 'dienu', 'dienām')} ar ierakstiem. `,
          )}
        {tr('The analysis describes habits, not your state of health.', 'Analīze apraksta paradumus, nevis veselības stāvokli.')}
      </Text>
    </Screen>
  );
}

function Heading({ period, title }: { period: { periodStart: string; periodEnd: string }; title: string }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.over}>
        {shortDate(period.periodStart)}–{shortDate(period.periodEnd)}
      </Text>
      <Text style={styles.h1} accessibilityRole="header">
        {title}
      </Text>
    </View>
  );
}

/** The other patterns of the week. One already told in the summary is not repeated. */
function MorePatterns({ date }: { date: string }) {
  const d = useWeeklySummary(date, true).data;
  const told = new Set(d?.observations.map((o) => o.text));
  const more = d?.findings.filter((f) => !told.has(f.fact)) ?? [];
  if (!more.length) return null;
  return (
    <Card style={styles.card}>
      <Text style={type.section}>{tr('What I noticed in the data', 'Ko pamanīju datos')}</Text>
      {more.map((f) => (
        <View key={f.kind + f.fact} style={styles.finding}>
          <Icon name={f.polarity === 'positive' ? 'check' : 'target'} color={f.polarity === 'positive' ? colors.moveDeep : colors.accentText} size={18} />
          <Text style={[styles.body, { flex: 1, fontSize: 14 }]}>{f.fact}</Text>
        </View>
      ))}
    </Card>
  );
}

/** The week in words: what is working, one step, one question. */
function WeekText({ date }: { date: string }) {
  const s = useWeeklySummary(date, true);
  if (s.isPending) return <Loading label={tr('Looking at your week…', 'Analizēju nedēļu…')} />;
  if (s.isError) return <Button label={tr('Try again', 'Mēģināt vēlreiz')} variant="light" onPress={() => s.refetch()} />;
  const d = s.data;
  // Nothing to say yet: the card below tells what the report needs.
  if (!d.findings.length) return <Heading period={d} title={tr('Your week', 'Tava nedēļa')} />;
  return (
    <>
      <Heading period={d} title={d.headline} />
      <Card style={[styles.card, { gap: 14 }]}>
        {d.observations.map((o) => (
          <View key={o.title + o.text} style={{ gap: 4 }}>
            <Text style={type.section}>{o.title}</Text>
            <Text style={styles.body}>{o.text}</Text>
          </View>
        ))}
      </Card>
      <View style={styles.suggestion}>
        <View style={styles.row}>
          <Icon name="bulb" color={colors.accentDeep} size={18} />
          <Text style={styles.sugTitle}>{tr('One small step for next week', 'Viens mazs solis nākamnedēļ')}</Text>
        </View>
        <Text style={styles.body}>{d.suggestion}</Text>
        <View style={[styles.row, { paddingTop: 8 }]}>
          <Icon name="chat" color={colors.accentDeep} size={18} />
          <Text style={styles.sugTitle}>{tr('Something to think about', 'Pārdomām')}</Text>
        </View>
        <Text style={styles.body}>{d.reflection}</Text>
      </View>
      <View>
        <AiLabel ai={d.aiGenerated} />
        {d.aiGenerated && <AiReport kind="summary" />}
      </View>
    </>
  );
}

/** Free plan: the real numbers and one real pattern, then what the full summary adds. */
function Preview({ p }: { p: WeeklyPreview | undefined }) {
  const more = p ? p.patterns - 1 : 0;
  const locked = [
    ...(more > 0 ? [tr(`${more} more ${plural(more, 'pattern', 'patterns')} from your own data`, `Vēl ${more} ${plural(more, 'likumsakarība', 'likumsakarības')} no taviem datiem`)] : []),
    tr('What is easy to add from foods you already eat', 'Ko viegli pievienot no tā, ko jau ēd'),
    tr('Protein, fibre, calcium and water against your targets, for 7 and 30 days', 'Olbaltumvielas, šķiedrvielas, kalcijs un ūdens pret taviem mērķiem 7 un 30 dienās'),
    tr('The foods you eat most, and what each one gives you', 'Produkti, ko ēd visbiežāk, un ko tie tev dod'),
    tr('One small step for next week, in your style', 'Viens mazs solis nākamnedēļ, tavā stilā'),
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
          <Text style={styles.sugTitle}>{tr('In your full report', 'Tavā pilnajā pārskatā')}</Text>
        </View>
        {locked.map((t) => (
          <View key={t} style={styles.finding}>
            <Icon name="lock" color={colors.accentDeep} size={18} />
            <Text style={[styles.body, { flex: 1 }]}>{t}</Text>
          </View>
        ))}
      </View>
      <Button label={tr('Open the full report with Pro', 'Atvērt pilno pārskatu ar Pro')} onPress={() => router.push('/me/pro')} testID="summary-unlock" />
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
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginLeft: -10 },
  share: { minHeight: 44, justifyContent: 'center', paddingLeft: 12 },
  over: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.accentText },
  h1: { fontFamily: fonts.heading, fontSize: 28, lineHeight: 32, color: colors.ink, letterSpacing: -0.8 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  stat: { flexGrow: 1, minWidth: '40%', backgroundColor: colors.card, borderRadius: 16, padding: 12, gap: 2 },
  statValue: { fontFamily: fonts.number, fontSize: 18, color: colors.ink },
  card: { padding: 18, gap: 8 },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: colors.ink },
  suggestion: { backgroundColor: colors.accentSoft, borderRadius: radius.card, padding: 18, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sugTitle: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.accentDeep },
  finding: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', paddingTop: 4 },
}));
