import { BRANCH_TO_OHAENG, STEM_TO_OHAENG } from '@bujasaju/saju/constants';
import type { CheonGan, JiJi, MobilePeopleFilters, MobilePeopleResponse, MobilePeopleSection, MobilePeopleSectionsResponse } from '@bujasaju/saju/types';
import { Link, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Keyboard, Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BrowseFilters, browseFilterKeys } from '../../components/browse-filters';
import { LinkPressable } from '../../components/link-pressable';
import { Body, Button, Headline } from '../../components/screen';
import { fetchBrowse, rememberBrowsePreview } from '../../lib/mobile-browse';
import { BRANCH_HANJA, ELEMENT_COLOR, STEM_HANJA } from '../../lib/saju-glyphs';
import { useTheme } from '../../lib/theme';

type Person = MobilePeopleResponse['people'][number];
type Results = MobilePeopleResponse & { key: string; status: 'ready' | 'paging' | 'page-error' };
type BrowseState = { key: string; status: 'loading' | 'error' } | { key: string; status: 'sections'; sections: MobilePeopleSection[] } | Results;

function PersonCard({ person, columns }: { person: Person; columns: number }) {
  const { colors } = useTheme();
  const [failedPhoto, setFailedPhoto] = useState<string | null>(null);
  const photo = person.photoUrl;
  const stem = person.ilju[0] as CheonGan;
  const branch = person.ilju[1] as JiJi;
  const ilju = person.ilju ? `${person.ilju}일주` : null;
  const stemHanja = STEM_HANJA[stem];
  const branchHanja = BRANCH_HANJA[branch];
  const displayPhoto = photo && photo !== failedPhoto ? photo : null;

  function openProfile() {
    rememberBrowsePreview({ ...person, photoUrl: displayPhoto });
    Keyboard.dismiss();
  }

  return (
    <Link href={{ pathname: '/browse/[id]', params: { id: person.id } }} asChild onPress={openProfile}>
      <LinkPressable
        accessibilityRole="link"
        accessibilityLabel={[person.name, person.company, ilju].filter(Boolean).join(', ')}
        style={StyleSheet.flatten([styles.cardLink, { width: `${100 / columns}%` }])}
      >
        {({ pressed }) => (
          <View style={[styles.card, { borderColor: colors.line, backgroundColor: pressed ? colors.accentSoft : colors.surface }]}>
            <View style={[styles.portrait, { backgroundColor: colors.accentSoft }]}>
              {displayPhoto ? (
                <Image
                  alt=""
                  accessible={false}
                  source={{ uri: displayPhoto }}
                  style={styles.photo}
                  resizeMode="cover"
                  onError={() => setFailedPhoto(displayPhoto)}
                />
              ) : (
                <Text style={[styles.initial, { color: colors.accent }]}>{Array.from(person.name)[0]}</Text>
              )}
            </View>
            <View style={styles.cardBody}>
              <Text numberOfLines={1} style={[styles.name, { color: colors.ink }]}>{person.name}</Text>
              {person.company && (
                <Text numberOfLines={1} style={[styles.company, { color: colors.muted }]}>{person.company}</Text>
              )}
              {ilju && (
                <View style={styles.ilju}>
                  {stemHanja && branchHanja && (
                    <View accessible={false} importantForAccessibility="no-hide-descendants" style={styles.glyphs}>
                      <Text style={[styles.glyph, { backgroundColor: ELEMENT_COLOR[STEM_TO_OHAENG[stem]] }]}>
                        {stemHanja}
                      </Text>
                      <Text style={[styles.glyph, { backgroundColor: ELEMENT_COLOR[BRANCH_TO_OHAENG[branch]] }]}>
                        {branchHanja}
                      </Text>
                    </View>
                  )}
                  <Text style={[styles.iljuLabel, { color: colors.muted }]}>{ilju}</Text>
                </View>
              )}
            </View>
          </View>
        )}
      </LinkPressable>
    </Link>
  );
}

function BrowseLink({ href, label, accessibilityLabel, replace = false }: {
  href: Href;
  label: string;
  accessibilityLabel?: string;
  replace?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Link href={href} asChild push={!replace} replace={replace}>
      <Pressable accessibilityRole="link" accessibilityLabel={accessibilityLabel} style={styles.navigationLink}>
        <Text style={[styles.navigationLabel, { color: colors.accent }]}>{label}</Text>
      </Pressable>
    </Link>
  );
}

function Collection({ section, columns }: { section: MobilePeopleSection; columns: number }) {
  return (
    <View style={styles.collection}>
      <View style={styles.collectionHeader}>
        <Headline style={styles.headingText}>{section.title}</Headline>
        {(section.hasMore || section.people.length > columns) && (
          <BrowseLink
            label={`전체 ${section.total}명 보기`}
            accessibilityLabel={`${section.title} 전체 ${section.total}명 보기`}
            href={{ pathname: '/browse', params: { section: section.id } }}
          />
        )}
      </View>
      <View style={styles.collectionCards}>
        {section.people.slice(0, columns).map(person => <PersonCard key={person.id} person={person} columns={columns} />)}
      </View>
    </View>
  );
}

export default function BrowseScreen() {
  const params = useLocalSearchParams<{ section?: string; all?: string } & MobilePeopleFilters>();
  const { section, all } = params;
  const router = useRouter();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const usableWidth = width - insets.left - insets.right;
  const regularColumns = usableWidth >= 900 ? 4 : usableWidth >= 650 ? 3 : 2;
  const columns = fontScale > 1.45 || usableWidth < 320 ? 1 : regularColumns;
  const [value, setValue] = useState('');
  const query = value.trim();
  const filters: MobilePeopleFilters = {};
  const filterParams = new URLSearchParams();
  for (const key of browseFilterKeys) {
    const selected = params[key];
    if (typeof selected !== 'string' || !selected) continue;
    filters[key] = selected;
    filterParams.set(key, selected);
  }
  const filterQuery = filterParams.toString();
  const showCollections = !query && !section && !filterQuery && all !== '1';
  const listKey = JSON.stringify([query, section, showCollections, filterQuery]);
  const [state, setState] = useState<BrowseState | null>(null);
  const activeRequest = useRef<AbortController | null>(null);
  const list = useRef<FlatList<Person>>(null);

  const load = useCallback(async (page: number, previous?: Results) => {
    activeRequest.current?.abort();
    const request = new AbortController();
    activeRequest.current = request;
    setState(previous ? { ...previous, status: 'paging' } : { key: listKey, status: 'loading' });

    try {
      if (showCollections) {
        const response = await fetchBrowse<MobilePeopleSectionsResponse>('/api/mobile/people?sections=1', request);
        if (!response || !Array.isArray(response.sections)) throw new Error('Sections unavailable');
        if (activeRequest.current === request) setState({ key: listKey, status: 'sections', sections: response.sections });
        return;
      }

      const searchParams = new URLSearchParams(filterQuery);
      searchParams.set('q', query);
      searchParams.set('page', String(page));
      if (section) searchParams.set('section', section);
      const response = await fetchBrowse<MobilePeopleResponse>(`/api/mobile/people?${searchParams}`, request);
      if (!response || !Array.isArray(response.people)) throw new Error('People unavailable');
      if (activeRequest.current !== request) return;

      const previousIds = new Set(previous?.people.map(person => person.id));
      const people = previous
        ? [...previous.people, ...response.people.filter(person => !previousIds.has(person.id))]
        : response.people;
      setState({ ...response, key: listKey, people, status: 'ready' });
    } catch {
      if (activeRequest.current !== request) return;
      setState(previous ? { ...previous, status: 'page-error' } : { key: listKey, status: 'error' });
    } finally {
      if (activeRequest.current === request) activeRequest.current = null;
    }
  }, [filterQuery, listKey, query, section, showCollections]);

  useEffect(() => {
    const timer = setTimeout(() => {
      list.current?.scrollToOffset({ offset: 0, animated: false });
      void load(1);
    }, query ? 280 : 0);
    return () => {
      clearTimeout(timer);
      activeRequest.current?.abort();
      activeRequest.current = null;
    };
  }, [load, query]);

  const current = state?.key === listKey ? state : null;
  const results = current && 'people' in current ? current : null;
  const collections = current?.status === 'sections' ? current.sections : null;

  function applyFilters(next: MobilePeopleFilters) {
    router.setParams(Object.fromEntries(browseFilterKeys.map(key => [key, next[key] ?? undefined])));
  }

  function loadMore() {
    if (results?.nextPage == null || activeRequest.current) return;
    void load(results.nextPage, results);
  }

  let empty;
  if (current?.status === 'error') {
    empty = (
      <View style={styles.state}>
        <Body>인물을 불러오지 못했어요. 인터넷 연결을 확인해 주세요.</Body>
        <Button label="다시 시도" onPress={() => void load(1)} secondary />
      </View>
    );
  } else if (results || collections) {
    const message = filterQuery ? '조건에 맞는 인물이 없어요.' : query ? '검색 결과가 없어요. 다른 이름이나 회사를 입력해 보세요.' : '표시할 인물이 없어요.';
    empty = <View style={styles.state}><Body muted>{message}</Body></View>;
  } else {
    empty = (
      <View style={styles.state} accessibilityLiveRegion="polite">
        <ActivityIndicator color={colors.accent} />
        <Body muted>인물을 불러오는 중이에요.</Body>
      </View>
    );
  }

  return (
    <View style={[styles.screen, { backgroundColor: colors.background, paddingTop: insets.top + 18, paddingLeft: insets.left + 12, paddingRight: insets.right + 12 }]}>
      <View style={styles.shell}>
        <View style={styles.header}>
          {(section || all === '1') && <BrowseLink href="/browse" label="‹ 둘러보기" replace />}
          <View style={styles.headingRow}>
            <Headline level={1} style={styles.headingText}>{results?.sectionTitle ?? (all === '1' ? '전체 인물' : '부자 둘러보기')}</Headline>
            {showCollections && <BrowseLink href={{ pathname: '/browse', params: { all: '1' } }} label="전체 인물" />}
          </View>
          <View style={styles.searchRow}>
            <View style={[styles.search, { borderColor: colors.line, backgroundColor: colors.surface }]}>
              <TextInput
                accessibilityLabel="이름 또는 회사 검색"
                autoCapitalize="none"
                autoCorrect={false}
                maxLength={100}
                onChangeText={setValue}
                onSubmitEditing={Keyboard.dismiss}
                placeholder="이름 또는 회사 검색"
                placeholderTextColor={colors.muted}
                returnKeyType="search"
                style={[styles.searchInput, { color: colors.ink }]}
                value={value}
              />
              {value !== '' && (
                <Pressable accessibilityRole="button" accessibilityLabel="검색어 지우기" onPress={() => setValue('')} style={styles.clear}>
                  <Text style={[styles.clearText, { color: colors.accent }]}>지우기</Text>
                </Pressable>
              )}
            </View>
            <BrowseFilters filters={filters} onApply={applyFilters} />
          </View>
          {typeof results?.total === 'number' && <Text accessibilityLiveRegion="polite" style={[styles.resultCount, { color: colors.muted }]}>{results.total.toLocaleString('ko-KR')}명</Text>}
        </View>
        {showCollections ? (
          <FlatList
            data={collections ?? []}
            keyExtractor={item => item.id}
            renderItem={({ item }) => <Collection section={item} columns={columns} />}
            initialNumToRender={3}
            showsVerticalScrollIndicator={false}
            style={styles.list}
            contentContainerStyle={styles.listBody}
            ListEmptyComponent={empty}
          />
        ) : (
          <FlatList
            key={columns}
            ref={list}
            numColumns={columns}
            initialNumToRender={6}
            showsVerticalScrollIndicator={false}
            data={results?.people ?? []}
            keyExtractor={person => person.id}
            renderItem={({ item }) => <PersonCard person={item} columns={columns} />}
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
            automaticallyAdjustKeyboardInsets
            style={styles.list}
            contentContainerStyle={styles.listBody}
            ListEmptyComponent={empty}
            ListFooterComponent={results?.nextPage != null ? (
              <View style={styles.state}>
                {results.status === 'page-error' && <Body>다음 인물을 불러오지 못했어요.</Body>}
                <Button
                  label={results.status === 'paging' ? '불러오는 중…' : results.status === 'page-error' ? '다시 시도' : '더 보기'}
                  onPress={loadMore}
                  disabled={results.status === 'paging'}
                  secondary
                />
              </View>
            ) : undefined}
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: 'center' },
  shell: { flex: 1, width: '100%', maxWidth: 980 },
  header: { gap: 12, paddingHorizontal: 6, paddingBottom: 14 },
  headingRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 12 },
  headingText: { flexShrink: 1 },
  navigationLink: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  navigationLabel: { fontSize: 13 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  search: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 10, minHeight: 48 },
  searchInput: { flex: 1, minWidth: 0, minHeight: 48, paddingHorizontal: 13, paddingVertical: 10, fontSize: 16 },
  resultCount: { fontSize: 14 },
  clear: { minHeight: 48, minWidth: 48, paddingHorizontal: 10, justifyContent: 'center', alignItems: 'center' },
  clearText: { fontSize: 13 },
  list: { flex: 1 },
  listBody: { paddingTop: 2, paddingBottom: 24 },
  cardLink: { paddingHorizontal: 6, paddingBottom: 14 },
  collection: { paddingBottom: 10 },
  collectionHeader: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 12, paddingHorizontal: 6, paddingBottom: 4 },
  collectionCards: { flexDirection: 'row' },
  card: { flex: 1, borderWidth: 1, borderRadius: 10, overflow: 'hidden' },
  portrait: { width: '100%', aspectRatio: 1, alignItems: 'center', justifyContent: 'center' },
  photo: { width: '100%', height: '100%' },
  initial: { fontSize: 38 },
  cardBody: { flex: 1, paddingHorizontal: 11, paddingVertical: 10, gap: 3 },
  name: { fontSize: 17, letterSpacing: -0.35 },
  company: { fontSize: 13, lineHeight: 18 },
  ilju: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginTop: 5 },
  glyphs: { flexDirection: 'row', gap: 2 },
  glyph: { minWidth: 20, paddingHorizontal: 3, paddingVertical: 2, borderRadius: 3, color: '#171311', fontSize: 12, textAlign: 'center' },
  iljuLabel: { fontSize: 12 },
  state: { gap: 12, paddingHorizontal: 6, paddingVertical: 18 },
});
