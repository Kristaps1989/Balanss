import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { api, PANTRY_FRESH_DAYS } from '@/api';
import { keys } from '@/api/hooks';
import { Button } from '@/components/Button';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { tr } from '@/lib/i18n';
import { preparePhoto } from '@/lib/photo';
import { useToday } from '@/lib/today';
import { colors, fonts, radius, type, themed } from '@/theme';

const split = (text: string) =>
  text
    .split(/[,;\n]+/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

/**
 * "Kas ir mājās?": what the user has at home, so food tips need no shopping.
 * Typed or from a fridge photo (the AI lists what it sees; nothing is saved until "Saglabāt").
 */
export default function PantrySheet() {
  const params = useLocalSearchParams<{ date?: string }>();
  const today = useToday();
  const date = params.date ?? today;
  const qc = useQueryClient();
  const current = useQuery({ queryKey: ['pantry'], queryFn: api.pantry });
  const [items, setItems] = useState<string[] | null>(null);
  const [text, setText] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const list = items ?? (current.data?.fresh ? current.data.items : []);

  const add = (more: string[]) => {
    setItems([...new Set([...list, ...more])]);
    setText('');
  };

  const scan = useMutation({
    mutationFn: async () => {
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9 });
      if (res.canceled || !res.assets[0]) return null;
      const photo = await preparePhoto(res.assets[0].uri, res.assets[0].width);
      return api.scanPantry(photo.base64);
    },
    onSuccess: (r) => {
      if (!r) return;
      if (!r.items.length)
        return setMessage(tr("I couldn't recognise any foods in the photo. Try again or type them in.", 'Foto neizdevās atpazīt produktus. Pamēģini vēlreiz vai ieraksti tos.'));
      add(r.items);
      setMessage(tr(`I found ${r.items.length}. Check the list and remove anything you don't have.`, `Atradu ${r.items.length}. Pārbaudi sarakstu un izdzēs, kā nav.`));
    },
    onError: () => setMessage(tr("Couldn't process the photo. Try again or type the foods in.", 'Neizdevās apstrādāt foto. Pamēģini vēlreiz vai ieraksti produktus.')),
  });

  const save = useMutation({
    mutationFn: async () => {
      const all = [...new Set([...list, ...split(text)])];
      const pantry = await api.savePantry(all);
      qc.setQueryData(['pantry'], pantry);
      return api.refreshTip(date);
    },
    onSuccess: (tip) => {
      qc.setQueryData(keys.tip(date), tip);
      router.back();
    },
    onError: () => setMessage(tr("Couldn't save. Please try again.", 'Neizdevās saglabāt. Mēģini vēlreiz.')),
  });

  return (
    <Sheet title={tr("What's at home?", 'Kas ir mājās?')} scroll>
      <Text style={type.secondary}>
        {tr(
          `Tips will use only what you already have — no shopping needed. The list stays valid for ${PANTRY_FRESH_DAYS} days.`,
          `Ieteikumi izmantos tikai to, kas tev jau ir — bez iepirkšanās. Saraksts derēs ${PANTRY_FRESH_DAYS} dienas.`,
        )}
      </Text>

      {list.length > 0 && (
        <View style={styles.chips} testID="pantry-items">
          {list.map((i) => (
            <Pressable
              key={i}
              onPress={() => setItems(list.filter((x) => x !== i))}
              accessibilityRole="button"
              accessibilityLabel={tr(`Remove: ${i}`, `Noņemt: ${i}`)}
              style={styles.item}>
              <Text style={styles.itemText}>{i}</Text>
              <Icon name="close" color={colors.caption} size={16} />
            </Pressable>
          ))}
        </View>
      )}

      <View style={{ gap: 8 }}>
        <TextInput
          value={text}
          onChangeText={setText}
          onSubmitEditing={() => add(split(text))}
          placeholder={tr('For example: eggs, milk, oats', 'Piemēram: olas, piens, auzu pārslas')}
          placeholderTextColor={colors.muted}
          accessibilityLabel={tr('Foods, separated by commas', 'Produkti, ar komatu')}
          style={styles.input}
          testID="pantry-input"
        />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button label={tr('Add', 'Pievienot')} variant="light" size="md" onPress={() => add(split(text))} disabled={!split(text).length} style={{ flex: 1 }} testID="pantry-add" />
          <Button
            label={scan.isPending ? tr('Looking…', 'Skatos…') : tr('Photo', 'Foto')}
            icon="camera"
            variant="light"
            size="md"
            onPress={() => scan.mutate()}
            disabled={scan.isPending}
            style={{ flex: 1 }}
            accessibilityLabel={tr('Take a photo of your fridge', 'Nofotografēt ledusskapi')}
          />
        </View>
      </View>

      {message && (
        <Text style={styles.message} accessibilityLiveRegion="polite">
          {message}
        </Text>
      )}

      <Button
        label={tr('Save and refresh the tip', 'Saglabāt un atjaunot ieteikumu')}
        onPress={() => save.mutate()}
        loading={save.isPending}
        disabled={!list.length && !split(text).length}
        testID="pantry-save"
      />
      <Text style={type.caption}>{tr("The photo isn't stored; we keep only the names of the foods.", 'Foto netiek saglabāts; saglabājam tikai produktu nosaukumus.')}</Text>
    </Sheet>
  );
}

const styles = themed(() => StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  item: {
    minHeight: 44,
    borderRadius: 22,
    paddingLeft: 14,
    paddingRight: 10,
    backgroundColor: colors.chip,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  itemText: { fontFamily: fonts.bodySemi, fontSize: 15, color: colors.ink },
  input: {
    minHeight: 52,
    borderRadius: radius.option,
    borderWidth: 1,
    borderColor: colors.inputBorder,
    paddingHorizontal: 16,
    fontFamily: fonts.body,
    fontSize: 16,
    color: colors.ink,
    backgroundColor: colors.card,
  },
  message: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.accentText },
}));
