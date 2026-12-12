import type { MobilePeopleFilterKey, MobilePeopleFilters, MobilePeopleFiltersResponse } from '@bujasaju/saju/types';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Keyboard, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fetchBrowse } from '../lib/mobile-browse';
import { useTheme } from '../lib/theme';
import { Button, Headline } from './screen';

type FilterGroup = MobilePeopleFiltersResponse['groups'][number];

export const browseFilterKeys = ['nationality', 'industry', 'wealthOrigin', 'gender', 'ilgan', 'ilju', 'missingOhaeng'] as const satisfies readonly MobilePeopleFilterKey[];

export function BrowseFilters({ filters, onApply }: { filters: MobilePeopleFilters; onApply: (filters: MobilePeopleFilters) => void }) {
  const { colors } = useTheme();
  const { bottom } = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<MobilePeopleFilters>({});
  const [selectedKey, setSelectedKey] = useState<MobilePeopleFilterKey | null>(null);
  const [groups, setGroups] = useState<FilterGroup[] | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const group = groups?.find(item => item.key === selectedKey);
  const count = Object.keys(filters).length;

  useEffect(() => {
    if (!open || groups) return;
    const request = new AbortController();
    let active = true;

    async function load() {
      try {
        const response = await fetchBrowse<MobilePeopleFiltersResponse>('/api/mobile/people?filters=1', request);
        if (!response || !Array.isArray(response.groups)) throw new Error('Filters unavailable');
        if (active) setGroups(response.groups);
      } catch {
        if (active) setError(true);
      }
    }

    void load();
    return () => {
      active = false;
      request.abort();
    };
  }, [attempt, groups, open]);

  function select(key: MobilePeopleFilterKey, value: string) {
    const next = { ...draft };
    if (value) next[key] = value;
    else delete next[key];
    if (value && key === 'ilgan') delete next.ilju;
    if (value && key === 'ilju') delete next.ilgan;
    setDraft(next);
    setSelectedKey(null);
  }

  function close() {
    if (group) setSelectedKey(null);
    else setOpen(false);
  }

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={count ? `필터 ${count}개 적용 중` : '필터'}
        accessibilityState={{ expanded: open }}
        onPress={() => {
          Keyboard.dismiss();
          setDraft(filters);
          setSelectedKey(null);
          setError(false);
          setOpen(true);
        }}
        style={[styles.trigger, { borderColor: count ? colors.accent : colors.line, backgroundColor: count ? colors.accentSoft : colors.surface }]}
      >
        <Text style={[styles.triggerLabel, { color: count ? colors.accent : colors.ink }]}>{count ? `필터 ${count}` : '필터'}</Text>
      </Pressable>
      <Modal transparent animationType="slide" visible={open} onRequestClose={close}>
        <View style={styles.overlay}>
          <Pressable accessible={false} importantForAccessibility="no-hide-descendants" onPress={() => setOpen(false)} style={StyleSheet.absoluteFill} />
          <View accessibilityViewIsModal style={[styles.sheet, { backgroundColor: colors.surface, paddingBottom: Math.max(bottom, 16) }]}>
            <View style={[styles.header, { borderColor: colors.line }]}>
              <Headline level={1} style={styles.headingText}>{group?.label ?? '필터'}</Headline>
              <Pressable accessibilityRole="button" onPress={close} style={styles.textButton}>
                <Text style={[styles.actionLabel, { color: colors.accent }]}>{group ? '뒤로' : '닫기'}</Text>
              </Pressable>
            </View>
            <ScrollView key={selectedKey ?? 'groups'} style={styles.scroll} keyboardShouldPersistTaps="handled">
              {group ? [{ value: '', label: '전체' }, ...group.options].map(option => {
                const selected = (draft[group.key] ?? '') === option.value;
                return (
                  <Pressable
                    key={option.value}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    onPress={() => select(group.key, option.value)}
                    style={[styles.row, { borderColor: colors.line }]}
                  >
                    <Text style={[styles.rowLabel, { color: colors.ink }]}>{option.label}</Text>
                    {selected && <Text accessible={false} style={[styles.actionLabel, { color: colors.accent }]}>✓</Text>}
                  </Pressable>
                );
              }) : groups?.map(item => (
                <Pressable key={item.key} accessibilityRole="button" onPress={() => setSelectedKey(item.key)} style={[styles.row, { borderColor: colors.line }]}>
                  <Text style={[styles.rowLabel, { color: colors.ink }]}>{item.label}</Text>
                  <Text style={[styles.value, { color: draft[item.key] ? colors.accent : colors.muted }]}>
                    {item.options.find(option => option.value === draft[item.key])?.label ?? '전체'} ›
                  </Text>
                </Pressable>
              ))}
              {!groups && (error ? (
                <View style={styles.state}>
                  <Text style={[styles.rowLabel, { color: colors.ink }]}>필터를 불러오지 못했어요.</Text>
                  <Button label="다시 시도" onPress={() => { setError(false); setAttempt(value => value + 1); }} secondary />
                </View>
              ) : <ActivityIndicator accessibilityLabel="필터 불러오는 중" color={colors.accent} style={styles.state} />)}
            </ScrollView>
            {!group && groups && (
              <View style={[styles.footer, { borderColor: colors.line }]}>
                <Pressable accessibilityRole="button" onPress={() => setDraft({})} style={styles.textButton}>
                  <Text style={[styles.actionLabel, { color: colors.accent }]}>초기화</Text>
                </Pressable>
                <View style={styles.apply}>
                  <Button label="적용" onPress={() => { onApply(draft); setOpen(false); }} />
                </View>
              </View>
            )}
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  trigger: { minHeight: 48, minWidth: 58, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, justifyContent: 'center', alignItems: 'center' },
  triggerLabel: { fontSize: 15 },
  overlay: { flex: 1, justifyContent: 'flex-end', alignItems: 'center', backgroundColor: '#00000066' },
  sheet: { width: '100%', maxWidth: 520, maxHeight: '90%', borderTopLeftRadius: 18, borderTopRightRadius: 18, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 20, paddingRight: 8, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  headingText: { flexShrink: 1 },
  actionLabel: { fontSize: 15 },
  textButton: { minWidth: 48, minHeight: 48, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 10 },
  scroll: { flexGrow: 0 },
  row: { minHeight: 48, paddingHorizontal: 20, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  rowLabel: { fontSize: 16, flexShrink: 1 },
  value: { fontSize: 14, flexShrink: 1, textAlign: 'right' },
  footer: { flexDirection: 'row', alignItems: 'center', columnGap: 12, paddingTop: 12, paddingHorizontal: 16, borderTopWidth: StyleSheet.hairlineWidth },
  apply: { flex: 1 },
  state: { padding: 20, gap: 12 },
});
