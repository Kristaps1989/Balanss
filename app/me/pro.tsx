import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { useMe } from '@/api/hooks';
import { Button } from '@/components/Button';
import { IconButton } from '@/components/Header';
import { Icon } from '@/components/Icon';
import { Screen } from '@/components/Screen';
import { billingAvailable, loadOffers, purchase, restore, type PlanId } from '@/lib/billing';
import { tr } from '@/lib/i18n';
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
          {tr(
            'See what works in your week, photograph every meal and always know what to cook next. The free version stays free.',
            'Uzzini, kas tavā nedēļā strādā, fotografē katru maltīti un vienmēr zini, ko pagatavot. Bezmaksas versija paliek bez maksas.',
          )}
        </Text>
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={[styles.col, { backgroundColor: colors.card }]}>
          <Text style={[styles.colTitle, { color: colors.text2 }]}>{tr('Free', 'Bezmaksas')}</Text>
          {[tr('3 photo analyses a day', '3 foto analīzes dienā'), tr('Device sync', 'Ierīču sinhronizācija'), tr('Tips in your style', 'Ieteikumi tavā stilā')].map((t) => (
            <Feature key={t} text={t} color={colors.moveDeep} />
          ))}
        </View>
        <View style={[styles.col, { backgroundColor: colors.accentSoft, borderColor: colors.accent, borderWidth: 1.5 }]}>
          <Text style={[styles.colTitle, { color: colors.accentDeep }]}>Pro</Text>
          {[tr('Unlimited photos', 'Foto bez limita'), tr('Weekly AI summary', 'Nedēļas AI kopsavilkums'), tr('Recipes for your goal', 'Receptes tavam mērķim')].map((t) => (
            <Feature key={t} text={t} color={colors.accentText} />
          ))}
        </View>
      </View>
      {isPro ? (
        <View style={styles.active}>
          <Icon name="check" color={colors.moveDeep} />
          <Text style={styles.activeText}>{tr('You have ZestWell Pro. Thank you!', 'Tev ir ZestWell Pro. Paldies!')}</Text>
        </View>
      ) : (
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
      )}
      <View style={{ flexGrow: 1 }} />
      {!isPro && (
        <View style={{ gap: 6 }}>
          {msg && <Text style={styles.msg}>{msg}</Text>}
          <Button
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
          />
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

function Feature({ text, color }: { text: string; color: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 6 }}>
      <Icon name="check" color={color} size={18} />
      <Text style={styles.feature}>{text}</Text>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  h1: { fontFamily: fonts.heading, fontSize: 32, lineHeight: 36, color: colors.ink, letterSpacing: -1.0 },
  col: { flex: 1, borderRadius: radius.option, padding: 14, gap: 10 },
  colTitle: { fontFamily: fonts.bodyBold, fontSize: 14 },
  feature: { flex: 1, fontFamily: fonts.body, fontSize: 14, lineHeight: 19, color: colors.ink },
  plan: { minHeight: 68, borderRadius: radius.option, paddingVertical: 12, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: colors.card, borderWidth: 1.5 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2 },
  planName: { fontFamily: fonts.bodyBold, fontSize: 16, color: colors.ink },
  price: { fontFamily: fonts.number, fontSize: 18, color: colors.ink },
  msg: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.text2, textAlign: 'center' },
  active: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 16, backgroundColor: colors.moveSoft, padding: 14 },
  activeText: { fontFamily: fonts.bodySemi, fontSize: 15, color: colors.moveDeep },
}));
