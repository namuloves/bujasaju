import { calculateSaju, validateBirthDate, type SajuResult } from '@bujasaju/saju';
import * as SecureStore from 'expo-secure-store';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Keyboard, Linking, Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { SajuChart } from '../components/saju-chart';
import { Body, Button, Headline, Screen } from '../components/screen';
import { koreanDate, todayInKorea, useDailyBirthday } from '../lib/daily-birthday';
import { iljuSummary } from '../lib/ilju-summary';
import { useTheme } from '../lib/theme';

const STORAGE_KEY = 'bujasaju.birth-date';
const FIRST_BIRTH_DATE = '1900-01-01';
const PRIVACY_URL = 'https://bujasaju.com/privacy';

function isSupportedBirthDate(value: string): boolean {
  return validateBirthDate(value) && value >= FIRST_BIRTH_DATE && value <= todayInKorea();
}

function formatBirthInput(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 8);
  return [digits.slice(0, 4), digits.slice(4, 6), digits.slice(6, 8)].filter(Boolean).join('-');
}

type Reading = { date: string; result: SajuResult };

export default function MySajuScreen() {
  const { colors } = useTheme();
  const { fontScale, width } = useWindowDimensions();
  const { state } = useDailyBirthday();
  const [reading, setReading] = useState<Reading | null>(null);
  const [input, setInput] = useState('');
  const [editing, setEditing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inputFocused, setInputFocused] = useState(false);

  useEffect(() => {
    let canceled = false;
    async function restore() {
      try {
        const date = await SecureStore.getItemAsync(STORAGE_KEY);
        if (!canceled && date && isSupportedBirthDate(date)) {
          setReading({ date, result: calculateSaju(date) });
          setInput(date);
        }
      } catch {
        if (!canceled) setError('저장한 생년월일을 불러오지 못했어요. 다시 입력해 주세요.');
      } finally {
        if (!canceled) setLoading(false);
      }
    }
    void restore();
    return () => { canceled = true; };
  }, []);

  async function save() {
    if (busy) return;
    if (!isSupportedBirthDate(input)) {
      setError('1900년 1월 1일부터 오늘까지의 실제 날짜를 입력해 주세요.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = calculateSaju(input);
      await SecureStore.setItemAsync(STORAGE_KEY, input, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
      setReading({ date: input, result });
      setEditing(false);
      Keyboard.dismiss();
    } catch {
      setError('생년월일을 저장하지 못했어요. 다시 시도해 주세요.');
    } finally {
      setBusy(false);
    }
  }

  async function clear() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await SecureStore.deleteItemAsync(STORAGE_KEY);
      setReading(null);
      setInput('');
      setEditing(false);
    } catch {
      setError('생년월일을 지우지 못했어요. 다시 시도해 주세요.');
    } finally {
      setBusy(false);
    }
  }

  const person = state.status === 'ready' ? state.response.person : null;
  const stackComparison = fontScale > 1.35 || width < 350;
  const summary = reading ? iljuSummary(reading.result.ilju) : undefined;
  const comparison = reading && person
    ? reading.result.ilju === person.ilju
      ? '태어난 날을 나타내는 일주가 같아요.'
      : reading.result.saju.day.stem === person.saju.day.stem
        ? '일주는 다르지만 일주의 첫 글자인 일간은 같아요.'
        : '두 사람의 일주와 일간이 서로 달라요.'
    : null;
  const errorMessage = error ? (
    <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={[styles.error, { color: colors.accent }]}>{error}</Text>
  ) : null;

  return (
    <Screen>
      <Headline level={1}>내 사주</Headline>
      {loading ? (
        <View style={[styles.loading, { borderColor: colors.line }]}>
          <ActivityIndicator color={colors.accent} accessibilityLabel="생년월일 불러오는 중" />
        </View>
      ) : reading && !editing ? (
        <>
          <View style={[styles.reading, { borderColor: colors.line }]}>
            <View style={styles.readingHeading}>
              <Text style={[styles.caption, { color: colors.muted }]}>{koreanDate(reading.date)} 출생</Text>
              <Headline>
                <Text style={{ color: colors.accent }}>{reading.result.ilju}</Text>{' 일주'}
              </Headline>
            </View>
            <SajuChart saju={reading.result.saju} />
            {summary && <Text style={[styles.readingSummary, { color: colors.ink }]}>{summary}</Text>}
            <Text style={[styles.caption, { color: colors.muted }]}>생년월일만으로 계산해 시주는 미상으로 표시해요.</Text>
          </View>
          {person && (
            <View style={[styles.comparisonSection, { borderColor: colors.line }]}>
              <Headline>오늘의 인물과 비교</Headline>
              <View style={[styles.comparison, stackComparison && styles.comparisonStack]}>
                <View style={[styles.comparisonItem, !stackComparison && styles.comparisonColumn]}>
                  <Text style={[styles.caption, { color: colors.muted }]}>나</Text>
                  <Text style={[styles.comparisonValue, { color: colors.accent }]}>{reading.result.ilju}일주</Text>
                </View>
                <View style={[
                  styles.comparisonItem,
                  !stackComparison && [styles.comparisonColumn, styles.comparisonSecond],
                  { borderColor: colors.line },
                ]}>
                  <Text style={[styles.caption, { color: colors.muted }]}>{person.name}</Text>
                  <Text style={[styles.comparisonValue, { color: colors.ink }]}>{person.ilju}일주</Text>
                </View>
              </View>
              <Body muted>{comparison}</Body>
            </View>
          )}
          {errorMessage}
          <View style={[styles.actions, { borderColor: colors.line }]}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: busy }}
              disabled={busy}
              onPress={() => { setError(null); setEditing(true); }}
              style={({ pressed }) => [styles.textAction, { opacity: busy ? 0.55 : pressed ? 0.7 : 1 }]}
            >
              <Text style={[styles.actionLabel, { color: colors.accent }]}>생년월일 수정</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: busy }}
              disabled={busy}
              onPress={() => void clear()}
              style={({ pressed }) => [styles.textAction, { opacity: busy ? 0.55 : pressed ? 0.7 : 1 }]}
            >
              <Text style={[styles.actionLabel, { color: colors.muted }]}>{busy ? '지우는 중…' : '저장한 생년월일 지우기'}</Text>
            </Pressable>
          </View>
        </>
      ) : (
        <View style={[styles.form, { borderColor: colors.line }]}>
          <Headline>양력 생년월일</Headline>
          <TextInput
            accessibilityLabel="양력 생년월일, 숫자 여덟 자리"
            autoCapitalize="none"
            autoCorrect={false}
            editable={!busy}
            inputMode="numeric"
            onBlur={() => setInputFocused(false)}
            onChangeText={(value) => { setInput(formatBirthInput(value)); setError(null); }}
            onFocus={() => setInputFocused(true)}
            onSubmitEditing={() => void save()}
            placeholder="예 1995-03-21"
            placeholderTextColor={colors.muted}
            returnKeyType="done"
            selectionColor={colors.accent}
            style={[
              styles.input,
              { borderColor: inputFocused || error ? colors.accent : colors.line, color: colors.ink },
            ]}
            value={input}
          />
          {errorMessage}
          <Text style={[styles.caption, { color: colors.muted }]}>생년월일은 이 기기에만 저장돼요.</Text>
          <View style={styles.formActions}>
            <Button label={busy ? '저장하는 중…' : '내 사주 보기'} onPress={() => void save()} disabled={busy} />
            {editing && reading && (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: busy }}
                disabled={busy}
                onPress={() => { setInput(reading.date); setError(null); setEditing(false); }}
                style={({ pressed }) => [styles.textAction, { opacity: busy ? 0.55 : pressed ? 0.7 : 1 }]}
              >
                <Text style={[styles.actionLabel, { color: colors.muted }]}>취소</Text>
              </Pressable>
            )}
          </View>
        </View>
      )}

      <Pressable
        accessibilityRole="link"
        onPress={() => void Linking.openURL(PRIVACY_URL).catch(() => Alert.alert('개인정보 처리방침', '페이지를 열지 못했어요.'))}
        style={styles.privacy}
      >
        <Text style={[styles.privacyText, { color: colors.muted }]}>개인정보 처리방침</Text>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  loading: { borderTopWidth: StyleSheet.hairlineWidth, alignItems: 'flex-start', paddingVertical: 20 },
  reading: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 14, gap: 12 },
  readingHeading: { gap: 3 },
  readingSummary: { fontSize: 19, lineHeight: 29, fontWeight: '400', letterSpacing: -0.35, marginTop: 2 },
  caption: { fontSize: 14, lineHeight: 21 },
  comparisonSection: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 16, gap: 11 },
  comparison: { flexDirection: 'row' },
  comparisonStack: { flexDirection: 'column', gap: 12 },
  comparisonItem: { gap: 3 },
  comparisonColumn: { flex: 1, minWidth: 0 },
  comparisonSecond: { borderLeftWidth: StyleSheet.hairlineWidth, paddingLeft: 14 },
  comparisonValue: { fontSize: 22, fontWeight: '400', letterSpacing: -0.55 },
  actions: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 18, borderTopWidth: StyleSheet.hairlineWidth },
  textAction: { minHeight: 48, minWidth: 48, justifyContent: 'center' },
  actionLabel: { fontSize: 15, fontWeight: '400' },
  form: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 18, gap: 10 },
  input: { minHeight: 55, paddingVertical: 10, borderBottomWidth: 1, fontSize: 26, fontWeight: '400', fontVariant: ['tabular-nums'] },
  formActions: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 14, marginTop: 6 },
  error: { fontSize: 15, lineHeight: 22, fontWeight: '400' },
  privacy: { alignSelf: 'flex-start', justifyContent: 'center', minHeight: 48 },
  privacyText: { fontSize: 14, textDecorationLine: 'underline' },
});
