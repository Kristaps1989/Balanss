import { useQuery } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { api } from '@/api';
import { useMe, useMeMutation } from '@/api/hooks';
import { Button } from '@/components/Button';
import { IconButton } from '@/components/Header';
import { Icon, type IconName } from '@/components/Icon';
import { Screen } from '@/components/Screen';
import { billingAvailable, loadOffers, purchase, restore, type PlanId } from '@/lib/billing';
import { tr } from '@/lib/i18n';
import { shortDate } from '@/lib/report';
import { colors, fonts, radius, type, themed } from '@/theme';

/** ZestWell Pro (prototype: Pro.dc.html). */
export default function Pro() {
  const me = useMe();
  const userId = me.data?.id ?? '';
  const offers = useQuery({ queryKey: ['offers', userId], queryFn: () => loadOffers(userId), enabled: !!userId });
  const [plan, setPlan] = useState<PlanId>('year');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const price = (id: PlanId) => offers.data?.find((o) => o.id === id)?.price ?? (id === 'year' ? tr('€49/year', '€49/gadā') : tr('€5.99/month', '€5,99/mēn.'));
  const isPro = me.data?.plan === 'pro';
  const test = me.data?.proTest;
  const tryPro = useMeMutation(api.setProTest);
  const benefits: { icon: IconName; title: string; text: string; href: Href }[] = [
    {
      icon: 'trend',
      title: tr('Your report', 'Tavs pārskats'),
      text: tr('7 and 30 days: averages against your targets, the foods you eat most and what is easy to add.', '7 un 30 dienas: vidējie rādītāji pret mērķiem, biežākie produkti un ko viegli pievienot.'),
      href: '/summary',
    },
    {
      icon: 'nutrition',
      title: tr('Recipes for today', 'Receptes šodienai'),
      text: tr('Three ideas that fit what you have eaten so far and your food preferences.', 'Trīs idejas, kas der tam, ko šodien jau esi ēdis, un taviem ēšanas paradumiem.'),
      href: '/recipes',
    },
    {
      icon: 'camera',
      title: tr('Photograph every meal', 'Fotografē katru maltīti'),
      text: test?.until
        ? tr('Up to 30 photo analyses a day during the test.', 'Izmēģinājumā līdz 30 foto analīzēm dienā.')
        : tr('No daily limit on photo analyses.', 'Foto analīzes bez dienas limita.'),
      href: '/nutrition/camera',
    },
  ];

  const buy = async () => {
    setBusy(true);
    setMsg(null);
    try {
      if (await purchase(userId, plan)) {
        setMsg(tr('Thank you! Pro will be active in a moment.', 'Paldies! Pro aktivizēsies pēc brīža.'));
        // The webhook updates the plan server-side; poll briefly.
        for (let i = 0; i < 5; i++) {
          await new Promise((r) => setTimeout(r, 2000));
          const r = await me.refetch();
          if (r.data?.plan === 'pro') break;
        }
      }
    } catch {
      setMsg(tr('The purchase did not go through. No money was taken — please try again.', 'Neizdevās pabeigt pirkumu. Nauda netika noņemta — mēģini vēlreiz.'));
    } finally {
      setBusy(false);
    }
  };

  // The comparison is only true for our list prices; a store in another currency has its own.
  const listPrices = /49\b/.test(price('year')) && /€/.test(price('year')) && /5[.,]99/.test(price('month'));
  const plans: { id: PlanId; name: string; sub: string }[] = [
    { id: 'year', name: tr('Yearly', 'Gada'), sub: listPrices ? tr('About €4.08 a month, 32% less', 'Apmēram €4,08 mēnesī, par 32\u00a0% mazāk') : tr('Pay once a year', 'Maksā reizi gadā') },
    { id: 'month', name: tr('Monthly', 'Mēneša'), sub: tr('Pay month by month', 'Maksā pa mēnesim') },
  ];

  return (
    <Screen gap={16} testID="pro">
      <View style={{ alignItems: 'flex-end' }}>
        <IconButton icon="close" label={tr('Close', 'Aizvērt')} bg={colors.chip} size={20} onPress={() => router.back()} />
      </View>
      <View style={{ gap: 8 }}>
        <Text style={styles.h1} accessibilityRole="header">
          ZestWell Pro
        </Text>
        <Text style={[type.secondary, { fontSize: 16, lineHeight: 23 }]}>
          {isPro
            ? tr('Everything Pro gives you, in one place.', 'Viss, ko dod Pro, vienuviet.')
            : tr(
                'Your own entries turned into answers: what works, what is easy to add and what to cook next.',
                'Tavi ieraksti pārvērsti atbildēs: kas strādā, ko viegli pievienot un ko pagatavot tālāk.',
              )}
        </Text>
      </View>
      <View style={styles.benefits}>
        {benefits.map((b, i) => {
          const row = (
            <>
              <View style={styles.benefitIcon}>
                <Icon name={b.icon} color={colors.accentText} size={22} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.benefitTitle}>{b.title}</Text>
                <Text style={styles.benefitText}>{b.text}</Text>
              </View>
              {isPro && <Icon name="chevron" color={colors.caption} size={20} />}
            </>
          );
          const style = [styles.benefit, i > 0 && styles.benefitLine];
          return isPro ? (
            <Pressable key={b.title} onPress={() => router.push(b.href)} accessibilityRole="button" accessibilityLabel={b.title} style={({ pressed }) => [...style, pressed && { opacity: 0.7 }]}>
              {row}
            </Pressable>
          ) : (
            <View key={b.title} style={style}>
              {row}
            </View>
          );
        })}
      </View>
      {!isPro && (
        <Text style={type.secondary}>
          {tr(
            'The free version stays free: 3 photo analyses a day, meals as text, device sync and daily tips in your style.',
            'Bezmaksas versija paliek bez maksas: 3 foto analīzes dienā, maltītes ar tekstu, ierīču sinhronizācija un dienas ieteikumi tavā stilā.',
          )}
        </Text>
      )}
      {isPro ? (
        <View style={styles.active}>
          <Icon name="check" color={colors.moveDeep} />
          <Text style={styles.activeText}>
            {test?.until
              ? tr(`Pro is on as a free test until ${shortDate(test.until)} Switch it off under Me.`, `Pro ir ieslēgts bezmaksas izmēģinājumā līdz ${shortDate(test.until)} Izslēgt vari sadaļā Es.`)
              : tr('You have ZestWell Pro. Thank you!', 'Tev ir ZestWell Pro. Paldies!')}
          </Text>
        </View>
      ) : (
        <View style={{ gap: 10 }}>
          {!billingAvailable && test?.available && (
            <>
              <Button label={tr('Try Pro free for 30 days', 'Izmēģināt Pro 30 dienas bez maksas')} onPress={() => tryPro.mutate(true)} loading={tryPro.isPending} testID="pro-try" />
              <Text style={[type.caption, { textAlign: 'center' }]}>
                {tr('No card and no payment. It ends by itself.', 'Bez kartes un maksājuma. Beidzas automātiski.')}
              </Text>
              <Text style={[type.section, { marginTop: 8 }]}>{tr('Prices once payments start', 'Cenas, kad sāksies maksājumi')}</Text>
            </>
          )}
          <View style={{ gap: 10 }} accessibilityRole="radiogroup" accessibilityLabel={tr('Plan', 'Plāns')}>
            {plans.map((p) => {
              const on = plan === p.id;
              return (
                <Pressable
                  key={p.id}
                  onPress={() => setPlan(p.id)}
                  accessibilityRole="radio"
                  aria-checked={on}
                  style={[styles.plan, { borderColor: on ? colors.accent : colors.inputBorder }]}>
                  <View style={[styles.radio, { borderColor: on ? colors.accent : colors.inputBorder, backgroundColor: on ? colors.accent : colors.card }]} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.planName}>{p.name}</Text>
                    <Text style={type.secondary}>{p.sub}</Text>
                  </View>
                  <Text style={styles.price}>{price(p.id)}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}
      <View style={{ flexGrow: 1 }} />
      {!isPro && (
        <View style={{ gap: 6 }}>
          {msg && <Text style={styles.msg}>{msg}</Text>}
          {(billingAvailable || !test?.available) && <Button
            label={
              billingAvailable
                ? plan === 'year'
                  ? tr('Continue with the yearly plan', 'Turpināt ar gada plānu')
                  : tr('Continue with the monthly plan', 'Turpināt ar mēneša plānu')
                : tr('Payments coming soon', 'Maksājumi drīzumā')
            }
            onPress={buy}
            loading={busy}
            disabled={!billingAvailable}
          />}
          <Button label={tr('Maybe later', 'Varbūt vēlāk')} variant="ghost" size="md" onPress={() => router.back()} />
          {billingAvailable && (
            <Button label={tr('Restore purchases', 'Atjaunot pirkumus')} variant="ghost" size="sm" onPress={() => restore(userId).then(() => me.refetch())} />
          )}
          {billingAvailable && (
            <>
              <Text style={[type.caption, { textAlign: 'center' }]}>
                {tr(
                  `Renews automatically (${price(plan)}) until you cancel. Cancel any time in the store, at least 24 hours before the next payment.`,
                  `Abonements atjaunojas automātiski (${price(plan)}), līdz to atcel. Atcelt var veikalā jebkurā brīdī, vismaz 24 stundas pirms nākamā maksājuma.`,
                )}
              </Text>
              <Button label={tr('Manage subscription', 'Pārvaldīt abonementu')} variant="ghost" size="sm" onPress={() => void Linking.openURL('https://play.google.com/store/account/subscriptions')} />
            </>
          )}
        </View>
      )}
    </Screen>
  );
}

const styles = themed(() => StyleSheet.create({
  h1: { fontFamily: fonts.heading, fontSize: 32, lineHeight: 36, color: colors.ink, letterSpacing: -1.0 },
  benefits: { borderRadius: radius.card, backgroundColor: colors.accentSoft, borderWidth: 1.5, borderColor: colors.accent, paddingHorizontal: 16 },
  benefit: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14 },
  benefitLine: { borderTopWidth: 1, borderTopColor: colors.divider },
  benefitIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  benefitTitle: { fontFamily: fonts.bodyBold, fontSize: 16, color: colors.ink },
  benefitText: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.text2 },
  plan: { minHeight: 68, borderRadius: radius.option, paddingVertical: 12, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: colors.card, borderWidth: 1.5 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2 },
  planName: { fontFamily: fonts.bodyBold, fontSize: 16, color: colors.ink },
  price: { fontFamily: fonts.number, fontSize: 18, color: colors.ink },
  msg: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.text2, textAlign: 'center' },
  active: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 16, backgroundColor: colors.moveSoft, padding: 14 },
  activeText: { flex: 1, fontFamily: fonts.bodySemi, fontSize: 15, color: colors.moveDeep },
}));
