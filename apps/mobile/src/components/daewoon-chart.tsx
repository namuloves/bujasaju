import { BRANCH_TO_OHAENG, STEM_TO_OHAENG } from '@bujasaju/saju/constants';
import type { MobilePersonProfile } from '@bujasaju/saju/types';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { BRANCH_HANJA, ELEMENT_COLOR, STEM_HANJA } from '../lib/saju-glyphs';
import { useTheme } from '../lib/theme';
import { Headline } from './screen';

type Daewoon = NonNullable<MobilePersonProfile['daewoon']>;

export function DaewoonChart({ daewoon, currentAge }: { daewoon: Daewoon; currentAge: number }) {
  const { colors } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const columns = width < 345 || fontScale > 1.45 ? 2 : 4;
  const cellWidth = columns === 2 ? '50%' : '25%';

  return (
    <View style={styles.section}>
      <View style={styles.header}>
        <Headline>대운 흐름</Headline>
        <Text style={[styles.meta, { color: colors.muted }]}>
          {daewoon.isForward ? '순행' : '역행'} · {daewoon.startAge}세 시작
        </Text>
      </View>
      <View style={[styles.grid, { borderColor: colors.line }]}>
        {daewoon.periods.map(({ startAge, stem, branch }, index) => {
          const endAge = startAge + 9;
          const current = startAge <= currentAge && currentAge <= endAge;
          const reading = `${stem}${branch}`;
          return (
            <View
              key={startAge}
              accessible
              accessibilityLabel={`${startAge}세부터 ${endAge}세, ${reading}${current ? ', 현재 대운' : ''}`}
              style={[
                styles.period,
                { width: cellWidth, borderColor: colors.line, backgroundColor: current ? colors.accentSoft : undefined },
                index % columns > 0 && styles.columnRule,
                index >= columns && styles.rowRule,
              ]}
            >
              <Text style={[styles.age, { color: colors.muted }]}>{startAge}–{endAge}세</Text>
              <View style={styles.pair}>
                <Text style={[styles.glyph, { backgroundColor: ELEMENT_COLOR[STEM_TO_OHAENG[stem]] }]}>{STEM_HANJA[stem]}</Text>
                <Text style={[styles.glyph, { backgroundColor: ELEMENT_COLOR[BRANCH_TO_OHAENG[branch]] }]}>{BRANCH_HANJA[branch]}</Text>
              </View>
              <Text style={[styles.meta, { color: current ? colors.accent : colors.muted }]}>
                {reading}{current ? ' · 현재' : ''}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 10 },
  header: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 },
  meta: { fontSize: 12, fontWeight: '400', textAlign: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth },
  period: { alignItems: 'center', gap: 6, paddingVertical: 9, paddingHorizontal: 3 },
  columnRule: { borderLeftWidth: StyleSheet.hairlineWidth },
  rowRule: { borderTopWidth: StyleSheet.hairlineWidth },
  age: { fontSize: 12, fontWeight: '400', textAlign: 'center', fontVariant: ['tabular-nums'] },
  pair: { flexDirection: 'row', justifyContent: 'center', gap: 3 },
  glyph: { minWidth: 25, borderRadius: 4, paddingHorizontal: 2, paddingVertical: 3, color: '#171311', textAlign: 'center', fontSize: 17, fontWeight: '400' },
});
