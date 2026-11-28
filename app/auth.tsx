import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { api } from '@/api';
import { Button } from '@/components/Button';
import { Loading } from '@/components/States';
import { tr } from '@/lib/i18n';
import { colors, space, type, themed } from '@/theme';

/** Magic-link landing: balanss://auth?token=… (or /auth?token=… on web). */
export default function AuthLink() {
  const { token } = useLocalSearchParams<{ token?: string }>();
  const [failed, setFailed] = useState(false);
  const done = useRef(false);
  useEffect(() => {
    if (!token || done.current) return;
    done.current = true;
    api
      .verifyMagicLink(token)
      .then(() => router.replace('/'))
      .catch(() => setFailed(true));
  }, [token]);
  if (!token || failed) {
    return (
      <View style={styles.root}>
        <Text style={type.h2}>{tr('This link is no longer valid', 'Saite vairs nav derīga')}</Text>
        <Text style={type.secondary}>
          {tr('A sign-in link works for 15 minutes and only once. Ask for a new one.', 'Pieslēgšanās saite der 15 minūtes un tikai vienu reizi. Pieprasi jaunu.')}
        </Text>
        <Button label={tr('Go to sign-in', 'Uz pieslēgšanos')} onPress={() => router.replace('/login')} />
      </View>
    );
  }
  return <Loading label={tr('Signing in…', 'Pieslēdzos…')} />;
}

const styles = themed(() => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, justifyContent: 'center', padding: space.xxl, gap: space.md },
}));
