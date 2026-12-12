import type { MobilePersonListItem, MobilePersonProfile } from '@bujasaju/saju/types';
import { useMemo, useState, type ReactNode } from 'react';
import { Image, Linking, Pressable, StyleSheet, Text, View, type ImageURISource } from 'react-native';
import { koreanDate, todayInKorea } from '../lib/daily-birthday';
import { iljuSummary } from '../lib/ilju-summary';
import { useTheme } from '../lib/theme';
import { DaewoonChart } from './daewoon-chart';
import { ProfileStory } from './profile-story';
import { SajuChart } from './saju-chart';
import { Body, Headline } from './screen';

type PersonProfileProps = {
  person: MobilePersonListItem | MobilePersonProfile;
  date?: string;
  previewPhotoUrl?: string | null;
  children?: ReactNode;
};

function ageOnDate(birthday: string, date: string) {
  const birthdayIsUpcoming = date.slice(5) < birthday.slice(5);
  return Number(date.slice(0, 4)) - Number(birthday.slice(0, 4)) - (birthdayIsUpcoming ? 1 : 0);
}

export function PersonProfile({ person, date, previewPhotoUrl, children }: PersonProfileProps) {
  const { colors } = useTheme();
  const [failedPhotos, setFailedPhotos] = useState<string[]>([]);
  const profile = 'birthday' in person ? person : null;
  const photoUrl = [previewPhotoUrl, person.photoUrl].find(url => url && !failedPhotos.includes(url));
  const photoSource = useMemo<ImageURISource | undefined>(() => photoUrl ? {
    uri: photoUrl,
    cache: photoUrl === previewPhotoUrl ? 'force-cache' : 'default',
  } : undefined, [photoUrl, previewPhotoUrl]);
  const photoCredit = photoUrl === profile?.photoUrl ? profile?.photoCredit : undefined;
  const photoLicense = photoCredit?.license;
  const summary = profile && iljuSummary(profile.ilju);

  return (
    <>
      <View style={styles.feature}>
        <View style={[styles.featureHeader, previewPhotoUrl != null && styles.anchoredHeader]}>
          {photoSource && (
            <View style={styles.photoSection}>
              <Image
                accessible
                alt={`${person.name} 사진`}
                accessibilityLabel={`${person.name} 사진`}
                fadeDuration={0}
                source={photoSource}
                onError={() => {
                  if (!photoUrl) return;
                  setFailedPhotos(failed => failed.includes(photoUrl) ? failed : [...failed, photoUrl]);
                }}
                resizeMode="cover"
                style={[styles.photo, { backgroundColor: colors.accentSoft }]}
              />
              {photoCredit && (
                <Pressable
                  accessibilityRole="link"
                  accessibilityLabel={`사진 출처 ${photoCredit.text}`}
                  hitSlop={10}
                  onPress={() => void Linking.openURL(photoCredit.url).catch(() => {})}
                  style={styles.photoCreditLink}
                >
                  <Text style={[styles.photoCredit, { color: colors.muted }]}>{photoCredit.text}</Text>
                </Pressable>
              )}
              {photoLicense && (
                <Text style={[styles.photoCredit, { color: colors.muted }]}>
                  <Text
                    accessibilityRole="link"
                    onPress={() => void Linking.openURL(photoLicense.url).catch(() => {})}
                    style={{ textDecorationLine: 'underline' }}
                  >
                    {photoLicense.text}
                  </Text>
                  {photoCredit?.cropped && ' · 인물 부분 발췌'}
                </Text>
              )}
            </View>
          )}
          <View style={styles.identity}>
            <Headline level={1}>{person.name}</Headline>
            {person.company && <Text style={[styles.company, { color: colors.accent }]}>{person.company}</Text>}
            {profile && <Text style={[styles.details, { color: colors.muted }]}>{koreanDate(profile.birthday)} 출생</Text>}
          </View>
        </View>
        {!!profile?.bio && <Body>{profile.bio}</Body>}
      </View>
      {profile ? (
        <>
          <View style={[styles.reading, { borderColor: colors.line }]}>
            <View style={styles.readingHeader}>
              <Headline>이 인물의 사주</Headline>
              <Text style={[styles.ilju, { color: colors.accent }]}>{profile.ilju}일주</Text>
            </View>
            <SajuChart saju={profile.saju} />
            {summary && <Body>{summary}</Body>}
          </View>
          {profile.daewoon && (
            <DaewoonChart daewoon={profile.daewoon} currentAge={ageOnDate(profile.birthday, date ?? todayInKorea())} />
          )}
          <ProfileStory life={profile.life} timeline={profile.timeline} />
        </>
      ) : children}
    </>
  );
}

const styles = StyleSheet.create({
  feature: { gap: 15 },
  featureHeader: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  anchoredHeader: { alignItems: 'flex-start' },
  photoSection: { width: '43%', gap: 5 },
  photo: { width: '100%', aspectRatio: 0.87, borderRadius: 4 },
  photoCreditLink: { alignSelf: 'flex-start' },
  photoCredit: { fontSize: 10, lineHeight: 14 },
  identity: { flex: 1, minWidth: 0, gap: 9 },
  company: { fontSize: 14, lineHeight: 21, fontWeight: '400' },
  details: { fontSize: 13, lineHeight: 20, fontWeight: '400' },
  reading: { borderTopWidth: 1, paddingTop: 19, gap: 13 },
  readingHeader: {
    flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'baseline', gap: 8,
  },
  ilju: { fontSize: 15, fontWeight: '400' },
});
