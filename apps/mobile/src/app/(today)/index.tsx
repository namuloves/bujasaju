import { calculateSaju, type Ju } from '@bujasaju/saju';
import { BRANCH_TO_OHAENG, STEM_TO_OHAENG } from '@bujasaju/saju/constants';
import type { MobilePersonProfile } from '@bujasaju/saju/types';
import { Link } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, View } from 'react-native';
import { LinkPressable } from '../../components/link-pressable';
import { Body, Button, Headline, Screen } from '../../components/screen';
import { koreanDate, todayInKorea, useDailyBirthday } from '../../lib/daily-birthday';
import { rememberBrowsePreview } from '../../lib/mobile-browse';
import { BRANCH_HANJA, ELEMENT_COLOR, STEM_HANJA } from '../../lib/saju-glyphs';
import { useTheme } from '../../lib/theme';

function PillarGlyphs({ stem, branch }: Ju) {
  return (
    <View accessible={false} aria-hidden importantForAccessibility="no-hide-descendants" style={styles.glyphs}>
      <Text style={[styles.glyph, { backgroundColor: ELEMENT_COLOR[STEM_TO_OHAENG[stem]] }]}>{STEM_HANJA[stem]}</Text>
      <Text style={[styles.glyph, { backgroundColor: ELEMENT_COLOR[BRANCH_TO_OHAENG[branch]] }]}>{BRANCH_HANJA[branch]}</Text>
    </View>
  );
}

function BirthdayFeature({ person }: { person: MobilePersonProfile }) {
  const { colors } = useTheme();
  const [failedPhoto, setFailedPhoto] = useState<string | null>(null);
  const { id, name, company, birthday, birthplace, ilju, photoUrl } = person;
  const birthDate = koreanDate(birthday);
  const dayPillar = `${ilju}일주`;
  const profileLabel = [name, company, birthDate, dayPillar, birthplace].filter(Boolean).join(', ');
  const bio = person.bio.trim();
  const photo = photoUrl && photoUrl !== failedPhoto ? photoUrl : null;

  function openProfile() {
    rememberBrowsePreview({ id, name, company, ilju, photoUrl: photo });
  }

  return (
    <View style={styles.feature}>
      <Link href={{ pathname: '/today/[id]', params: { id } }} asChild onPress={openProfile}>
        <LinkPressable accessibilityRole="link" accessibilityLabel={profileLabel} accessibilityHint="인물 상세 화면을 엽니다">
          {({ pressed }) => (
            <View style={[styles.featureHeader, pressed && styles.pressed]}>
              {photo && (
                <Image
                  alt=""
                  accessible={false}
                  source={{ uri: photo }}
                  onError={() => setFailedPhoto(photo)}
                  resizeMode="cover"
                  fadeDuration={0}
                  style={styles.portrait}
                />
              )}
              <View style={styles.identity}>
                <Headline>{name}</Headline>
                {company && <Text style={[styles.company, { color: colors.muted }]}>{company}</Text>}
                <View style={styles.metadata}>
                  <Text style={[styles.metadataText, { color: colors.muted }]}>{birthDate}</Text>
                  <View style={styles.pillar}>
                    <PillarGlyphs {...person.saju.day} />
                    <Text style={[styles.metadataText, { color: colors.ink }]}>{dayPillar}</Text>
                  </View>
                  {birthplace && <Text style={[styles.metadataText, { color: colors.muted }]}>{birthplace}</Text>}
                </View>
              </View>
            </View>
          )}
        </LinkPressable>
      </Link>
      {bio ? <Body>{bio}</Body> : null}
    </View>
  );
}

export default function TodayScreen() {
  const { state, refresh } = useDailyBirthday();
  const { colors } = useTheme();
  const daily = state.status === 'ready' ? state.response : null;
  const person = daily?.person;
  const date = daily?.date ?? todayInKorea();
  const { ilju, saju: { day } } = calculateSaju(date);

  return (
    <Screen>
      <View style={styles.heading}>
        <Headline level={1}>오늘 태어난 부자</Headline>
        <View style={styles.dateLine}>
          <Text style={[styles.date, { color: colors.muted }]}>{koreanDate(date)} · {ilju}일</Text>
          <PillarGlyphs {...day} />
        </View>
      </View>

      {state.status === 'loading' && (
        <View style={styles.status} accessibilityLiveRegion="polite" accessibilityState={{ busy: true }}>
          <ActivityIndicator color={colors.accent} />
          <Body muted>오늘의 인물을 불러오고 있어요.</Body>
        </View>
      )}

      {state.status === 'error' && (
        <View style={styles.message}>
          <Body>오늘의 인물을 불러오지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.</Body>
          <Button label="다시 시도" onPress={() => void refresh()} secondary />
        </View>
      )}

      {daily && !person && <Body>오늘 날짜에 생일이 확인된 인물이 없어요.</Body>}

      {person && <BirthdayFeature key={person.id} person={person} />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  heading: { alignItems: 'center', gap: 5 },
  dateLine: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: 6 },
  date: { flexShrink: 1, fontSize: 14, lineHeight: 20, fontVariant: ['tabular-nums'], textAlign: 'center' },
  feature: { gap: 16 },
  featureHeader: { flexDirection: 'row', alignItems: 'center', minHeight: 48, gap: 16 },
  pressed: { opacity: 0.75 },
  portrait: { width: '35%', maxWidth: 148, aspectRatio: 0.86, borderRadius: 3 },
  identity: { flex: 1, minWidth: 0, gap: 5 },
  company: { fontSize: 15, lineHeight: 20 },
  metadata: { gap: 4, marginTop: 3 },
  metadataText: { fontSize: 14, lineHeight: 20 },
  pillar: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  glyphs: { flexDirection: 'row', gap: 3 },
  glyph: { minWidth: 22, paddingHorizontal: 4, paddingVertical: 1, borderRadius: 3, color: '#171311', fontSize: 14, lineHeight: 20, textAlign: 'center' },
  status: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10, minHeight: 90 },
  message: { gap: 12 },
});
