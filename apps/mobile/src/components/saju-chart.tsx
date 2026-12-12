import type { Ju } from '@bujasaju/saju';
import { BRANCH_TO_OHAENG, STEM_TO_OHAENG } from '@bujasaju/saju/constants';
import type { OHaeng } from '@bujasaju/saju/types';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { BRANCH_HANJA, ELEMENT_COLOR, STEM_HANJA } from '../lib/saju-glyphs';
import { useTheme } from '../lib/theme';

type Pillars = { hour: Ju | null; day: Ju; month: Ju; year: Ju };

const pillarLabels = [['hour', '시주'], ['day', '일주'], ['month', '월주'], ['year', '연주']] as const;

function PillarGlyph({ hanja, reading, element }: { hanja: string; reading: string; element: OHaeng }) {
  return (
    <View style={[styles.glyphCell, { backgroundColor: ELEMENT_COLOR[element] }]}>
      <Text style={styles.hanja}>{hanja}</Text>
      <Text style={styles.reading}>{reading}</Text>
    </View>
  );
}

export function SajuChart({ saju }: { saju: Pillars }) {
  const { colors } = useTheme();
  const { fontScale, width } = useWindowDimensions();
  const wraps = fontScale > 1.45 || width < 345;
  const columns = wraps ? 2 : 4;

  return (
    <View style={[styles.row, { borderColor: colors.line }]}>
      {pillarLabels.map(([key, label], index) => {
        const pillar = saju[key];
        const highlighted = key === 'day';
        const description = pillar
          ? `${label}, 천간 ${pillar.stem}, 오행 ${STEM_TO_OHAENG[pillar.stem]}, 지지 ${pillar.branch}, 오행 ${BRANCH_TO_OHAENG[pillar.branch]}`
          : `${label}, 출생 시각 미상`;
        return (
          <View
            key={key}
            accessible
            accessibilityLabel={description}
            style={[
              styles.pillar,
              wraps ? styles.wrappedPillar : styles.inlinePillar,
              index % columns !== 0 && styles.columnRule,
              index >= columns && styles.rowRule,
              { borderColor: colors.line },
            ]}
          >
            <Text style={[styles.label, { color: highlighted ? colors.accent : colors.muted }]}>{label}</Text>
            <View style={styles.glyphStack}>
              {pillar ? (
                <>
                  <PillarGlyph hanja={STEM_HANJA[pillar.stem]} reading={pillar.stem} element={STEM_TO_OHAENG[pillar.stem]} />
                  <PillarGlyph hanja={BRANCH_HANJA[pillar.branch]} reading={pillar.branch} element={BRANCH_TO_OHAENG[pillar.branch]} />
                </>
              ) : (
                <>
                  <View style={[styles.glyphCell, styles.unknownCell, { borderColor: colors.line }]}>
                    <Text style={[styles.hanja, { color: colors.muted }]}>–</Text>
                    <Text style={[styles.reading, { color: colors.muted }]}>미상</Text>
                  </View>
                  <View style={[styles.glyphCell, styles.unknownCell, { borderColor: colors.line }]}>
                    <Text style={[styles.hanja, { color: colors.muted }]}>–</Text>
                  </View>
                </>
              )}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth },
  pillar: { alignItems: 'center', paddingHorizontal: 4, paddingVertical: 10, gap: 7 },
  inlinePillar: { flex: 1 },
  wrappedPillar: { width: '50%' },
  columnRule: { borderLeftWidth: StyleSheet.hairlineWidth },
  rowRule: { borderTopWidth: StyleSheet.hairlineWidth },
  label: { fontSize: 13, fontWeight: '400', textAlign: 'center' },
  glyphStack: { flex: 1, alignItems: 'stretch', gap: 5 },
  glyphCell: { minHeight: 54, minWidth: 51, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6, paddingVertical: 4, borderRadius: 5 },
  unknownCell: { flex: 1, borderWidth: StyleSheet.hairlineWidth, borderStyle: 'dashed' },
  hanja: { color: '#171311', fontSize: 26, lineHeight: 30, fontWeight: '400', textAlign: 'center' },
  reading: { color: '#171311', fontSize: 12, lineHeight: 15, fontWeight: '400', textAlign: 'center' },
});
