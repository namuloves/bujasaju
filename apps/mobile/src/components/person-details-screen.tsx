import type { MobilePersonResponse } from '@bujasaju/saju/types';
import { useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { fetchBrowse, readBrowsePreview } from '../lib/mobile-browse';
import { useTheme } from '../lib/theme';
import { PersonProfile } from './person-profile';
import { Body, Button, Card, Screen } from './screen';

type Result = { id: string; status: 'not-found' | 'error' } | { id: string; status: 'ready'; profile: MobilePersonResponse };

type PersonDetailsScreenProps = {
  id?: string;
  backLabel: string;
  onBack: () => void;
  initialProfile?: MobilePersonResponse;
};

function ProfileLoading() {
  const { colors } = useTheme();
  const [opacity] = useState(() => new Animated.Value(0));

  useEffect(() => {
    let active = true;
    let animation: Animated.CompositeAnimation | undefined;

    function reveal(reducedMotion: boolean) {
      if (!active) return;
      animation = Animated.timing(opacity, {
        toValue: 1,
        delay: 120,
        duration: reducedMotion ? 0 : 160,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: Platform.OS !== 'web',
      });
      animation.start();
    }

    void AccessibilityInfo.isReduceMotionEnabled().then(reveal, () => reveal(true));
    return () => {
      active = false;
      animation?.stop();
    };
  }, [opacity]);

  return (
    <Animated.View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="인물 정보 불러오는 중"
      accessibilityLiveRegion="polite"
      style={[styles.loading, { opacity }]}
    >
      <View style={[styles.loadingLine, { backgroundColor: colors.line, width: '96%' }]} />
      <View style={[styles.loadingLine, { backgroundColor: colors.line, width: '88%' }]} />
      <View style={[styles.loadingLine, { backgroundColor: colors.line, width: '61%' }]} />
    </Animated.View>
  );
}

export function PersonDetailsScreen({ id, backLabel, onBack, initialProfile }: PersonDetailsScreenProps) {
  const { colors } = useTheme();
  const suppliedProfile = initialProfile && initialProfile.person.id === id ? initialProfile : undefined;
  const [result, setResult] = useState<Result | null>(() => (
    suppliedProfile ? { id: suppliedProfile.person.id, status: 'ready', profile: suppliedProfile } : null
  ));
  const preview = useMemo(() => id ? readBrowsePreview(id) : undefined, [id]);
  const current = result?.id === id ? result : null;
  const profile = suppliedProfile ?? (current?.status === 'ready' ? current.profile : null);
  const notFound = !profile && (!id || current?.status === 'not-found');
  const person = notFound ? null : (profile?.person ?? preview);

  useEffect(() => {
    if (!id || current) return;
    const request = new AbortController();
    let active = true;

    const load = async () => {
      try {
        const profile = await fetchBrowse<MobilePersonResponse>(`/api/mobile/people/${encodeURIComponent(id)}`, request);
        if (!active) return;
        if (!profile) {
          setResult({ id, status: 'not-found' });
          return;
        }
        if (profile.person?.id !== id || typeof profile.date !== 'string') throw new Error('Invalid profile');
        setResult({ id, status: 'ready', profile });
      } catch {
        if (active) setResult({ id, status: 'error' });
      }
    };
    void load();
    return () => {
      active = false;
      request.abort();
    };
  }, [current, id]);

  function retry() {
    setResult(null);
  }

  let pending;
  if (id && !current && !profile) pending = <ProfileLoading />;
  if (!profile && current?.status === 'error') {
    pending = (
      <Card>
        <Body>인물 정보를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.</Body>
        <Button label="다시 시도" onPress={retry} secondary />
      </Card>
    );
  }

  return (
    <Screen showsVerticalScrollIndicator={Platform.OS !== 'web'}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${backLabel}로 돌아가기`} onPress={onBack} style={styles.back}>
        <Text style={[styles.backText, { color: colors.accent }]}>‹ {backLabel}</Text>
      </Pressable>
      {person ? (
        <PersonProfile key={id} person={person} date={profile?.date} previewPhotoUrl={preview?.photoUrl}>
          {pending}
        </PersonProfile>
      ) : pending}
      {notFound && <Card><Body>이 인물을 찾을 수 없어요.</Body></Card>}
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { alignSelf: 'flex-start', justifyContent: 'center', minHeight: 48, paddingRight: 16 },
  backText: { fontSize: 16, fontWeight: '400' },
  loading: { gap: 11, paddingVertical: 5 },
  loadingLine: { height: 9, borderRadius: 4 },
});
