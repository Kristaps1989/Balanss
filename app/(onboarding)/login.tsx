import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { api, ApiError } from '@/api';
import { Logo } from '@/components/Brand';
import { Button } from '@/components/Button';
import { BackButton } from '@/components/Header';
import { Screen } from '@/components/Screen';
import { tr } from '@/lib/i18n';
import { appleAvailable, googleAvailable, SignInCancelled, signInWithApple, signInWithGoogle } from '@/lib/auth';
import { privacyUrl, termsUrl } from '@/lib/links';
import { colors, fonts, type, themed } from '@/theme';

// The website has each page in both languages (English at /terms and /privacy, Latvian at the original paths).

type Step = 'closed' | 'edit' | 'sent' | 'code';

/** Sāksim ar kontu (prototype: Onb-Login.dc.html). */
export default function Login() {
  const [step, setStep] = useState<Step>('closed');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [devToken, setDevToken] = useState<string | undefined>();
  const [busy, setBusy] = useState<'google' | 'apple' | 'email' | 'verify' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (kind: 'google' | 'apple' | 'email' | 'verify', fn: () => Promise<unknown>) => {
    setBusy(kind);
    setError(null);
    try {
      await fn();
    } catch (e) {
      if (!(e instanceof SignInCancelled)) {
        setError(
          e instanceof ApiError && e.status === 400
            ? tr('Check the e-mail address.', 'Pārbaudi e-pasta adresi.')
            : e instanceof ApiError && e.status === 429
              ? tr('Please wait a moment, then try again.', 'Pārāk daudz mēģinājumu. Pamēģini pēc brīža.')
              : e instanceof ApiError && e.status === 0
                ? tr('Cannot reach the server. Check your internet connection and try again.', 'Nevar sasniegt serveri. Pārbaudi interneta savienojumu un mēģini vēlreiz.')
                : e instanceof ApiError && e.status >= 500
                  ? tr('The server is not available right now. Try again in a moment.', 'Serveris pašlaik nav pieejams. Pamēģini pēc brīža.')
                  : tr('Could not sign in. Try again.', 'Neizdevās pieslēgties. Mēģini vēlreiz.'),
        );
      }
    } finally {
      setBusy(null);
    }
  };

  const send = () =>
    run('email', async () => {
      const res = await api.requestMagicLink(email.trim());
      setDevToken(res.devToken);
      setStep(res.codeLogin ? 'code' : 'sent');
    });

  return (
    <Screen gap={20} testID="login">
      <View style={{ marginLeft: -10 }}>
        <BackButton onPress={() => (router.canGoBack() ? router.back() : router.replace('/welcome'))} />
      </View>
      <View style={styles.hero}>
        <Logo size={72} />
        <Text style={styles.title} accessibilityRole="header">
          {tr('Let’s start with an account', 'Sāksim ar kontu')}
        </Text>
        <Text style={styles.sub}>{tr('So your data is safe and there for you on a new phone too.', 'Lai tavi dati ir drošībā un pieejami arī jaunā tālrunī.')}</Text>
      </View>
      <View style={{ flexGrow: 1, minHeight: 24 }} />
      <View style={{ gap: 12 }}>
        {appleAvailable && (
          <Button label={tr('Continue with Apple', 'Turpināt ar Apple')} variant="dark" loading={busy === 'apple'} onPress={() => run('apple', signInWithApple)} />
        )}
        {googleAvailable && (
          <Button label={tr('Continue with Google', 'Turpināt ar Google')} variant="light" loading={busy === 'google'} onPress={() => run('google', signInWithGoogle)} />
        )}
        {(appleAvailable || googleAvailable) && (
          <View style={styles.or}>
            <View style={styles.line} />
            <Text style={type.caption}>{tr('or', 'vai')}</Text>
            <View style={styles.line} />
          </View>
        )}
        {step === 'closed' && <Button label={tr('Continue with e-mail', 'Turpināt ar e-pastu')} icon="mail" variant="light" onPress={() => setStep('edit')} testID="email-open" />}
        {step === 'edit' && (
          <View style={{ gap: 8 }}>
            <Text style={styles.label} nativeID="email-label">
              {tr('E-mail', 'E-pasts')}
            </Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder={tr('name@example.com', 'vards@piemers.lv')}
              placeholderTextColor={colors.muted}
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              textContentType="emailAddress"
              autoFocus
              onSubmitEditing={send}
              accessibilityLabelledBy="email-label"
              accessibilityLabel={tr('E-mail', 'E-pasts')}
              style={styles.input}
              testID="email-input"
            />
            <Button label={tr('Send sign-in link', 'Sūtīt pieslēgšanās saiti')} size="md" onPress={send} loading={busy === 'email'} disabled={!/.+@.+\..+/.test(email.trim())} testID="email-send" />
          </View>
        )}
        {step === 'code' && (
          <View style={{ gap: 8 }}>
            <Text style={styles.label}>{tr('Sign-in code', 'Pieslēgšanās kods')}</Text>
            <TextInput value={code} onChangeText={setCode} autoCapitalize="none" autoCorrect={false} autoFocus accessibilityLabel={tr('Sign-in code', 'Pieslēgšanās kods')} style={styles.input} testID="code-input" />
            <Button label={tr('Sign in', 'Pieslēgties')} size="md" onPress={() => run('verify', () => api.signInWithCode(email.trim(), code.trim()))} loading={busy === 'verify'} disabled={!code.trim()} testID="code-send" />
          </View>
        )}
        {step === 'sent' && (
          <View style={styles.sent} accessibilityLiveRegion="polite">
            <Text style={styles.sentTitle}>{tr('Check your e-mail', 'Pārbaudi e-pastu')}</Text>
            <Text style={styles.sentBody}>{tr(`We sent a link to ${email.trim()}. No password needed.`, `Nosūtījām saiti uz ${email.trim()}. Parole nav vajadzīga.`)}</Text>
            {devToken ? (
              <Pressable onPress={() => run('verify', () => api.verifyMagicLink(devToken))} accessibilityRole="button" testID="dev-open-link">
                <Text style={styles.sentLink}>{busy === 'verify' ? tr('Signing in…', 'Pieslēdzos…') : tr('Open the link (development mode)', 'Atvērt saiti (izstrādes režīms)')}</Text>
              </Pressable>
            ) : (
              <Pressable onPress={() => setStep('edit')} accessibilityRole="button">
                <Text style={styles.sentLink}>{tr('Change the e-mail or send again', 'Mainīt e-pastu vai sūtīt vēlreiz')}</Text>
              </Pressable>
            )}
          </View>
        )}
        {error && (
          <Text style={styles.error} accessibilityLiveRegion="assertive">
            {error}
          </Text>
        )}
      </View>
      <Text style={styles.legal}>
        {tr('Already have an account? The same buttons will sign you in.', 'Jau ir konts? Tās pašas pogas tevi pieslēgs.')}
        {'\n'}
        {tr('By continuing you agree to the', 'Turpinot tu piekrīti')}{' '}
        <Text style={styles.legalLink} onPress={() => Linking.openURL(termsUrl())} accessibilityRole="link">
          {tr('terms of use', 'lietošanas noteikumiem')}
        </Text>{' '}
        {tr('and the', 'un')}{' '}
        <Text style={styles.legalLink} onPress={() => Linking.openURL(privacyUrl())} accessibilityRole="link">
          {tr('privacy policy', 'privātuma politikai')}
        </Text>{' '}
        {tr('and confirm that you are 18 or over.', 'un apliecini, ka tev ir vismaz 18 gadu.')}
      </Text>
    </Screen>
  );
}

const styles = themed(() => StyleSheet.create({
  hero: { alignItems: 'center', gap: 12, paddingTop: 12 },
  title: { fontFamily: fonts.heading, fontSize: 30, lineHeight: 34, color: colors.ink, textAlign: 'center', marginTop: 4, letterSpacing: -0.9 },
  sub: { fontFamily: fonts.body, fontSize: 16, lineHeight: 23, color: colors.text2, textAlign: 'center', maxWidth: 300 },
  or: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4 },
  line: { flex: 1, height: 1, backgroundColor: colors.inputBorder },
  label: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.ink },
  input: {
    height: 54,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: colors.accent,
    backgroundColor: colors.card,
    paddingHorizontal: 16,
    fontFamily: fonts.body,
    fontSize: 16,
    color: colors.ink,
  },
  sent: { borderRadius: 18, backgroundColor: colors.moveSoft, paddingVertical: 14, paddingHorizontal: 16, gap: 6 },
  sentTitle: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.moveDeep },
  sentBody: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.text2 },
  sentLink: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.moveDeep, paddingTop: 4, minHeight: 32 },
  error: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.accentDeep, textAlign: 'center' },
  legal: { fontFamily: fonts.body, fontSize: 13, lineHeight: 19, color: colors.caption, textAlign: 'center' },
  legalLink: { fontFamily: fonts.bodySemi, color: colors.accentText },
}));
