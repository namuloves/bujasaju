import { StyleSheet, Text, View } from 'react-native';
import { Body, Headline } from './screen';
import { useTheme } from '../lib/theme';

export function ProfileStory({ life, timeline }: {
  life?: string | null;
  timeline?: { year: string; event: string }[];
}) {
  const { colors } = useTheme();

  return (
    <>
      {!!life && (
        <View style={[styles.section, { borderColor: colors.line }]}>
          <Headline>생애</Headline>
          <Body>{life}</Body>
        </View>
      )}
      {!!timeline?.length && (
        <View style={[styles.section, { borderColor: colors.line }]}>
          <Headline>타임라인</Headline>
          <View>
            {timeline.map(({ year, event }, index) => (
              <View key={`${year}-${event}`} style={[
                styles.event,
                index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
              ]}>
                <Text style={[styles.year, { color: colors.accent }]}>{year}</Text>
                <View style={styles.eventDescription}><Body>{event}</Body></View>
              </View>
            ))}
          </View>
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  section: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 17, gap: 9 },
  event: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 14, rowGap: 3, paddingVertical: 8 },
  year: { minWidth: 62, fontSize: 14, fontWeight: '400', fontVariant: ['tabular-nums'] },
  eventDescription: { flex: 1, minWidth: 160 },
});
