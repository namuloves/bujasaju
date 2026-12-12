import { useFonts, type FontFamilyDefinition } from 'expo-font';
import { Tabs } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet, View, type ColorValue } from 'react-native';
import { DailyBirthdayProvider } from '../lib/daily-birthday';
import { useTheme } from '../lib/theme';

const headlineFonts: FontFamilyDefinition[] = [{
  fontFamily: 'Pretendard',
  fontDefinitions: [{
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- Metro bundles this local font asset.
    path: require('../../assets/fonts/Pretendard-Medium.otf'),
    weight: 500,
    style: 'normal',
  }],
}];

function TabIcon({ color, kind }: { color: ColorValue; kind: 'calendar' | 'browse' | 'chart' }) {
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={styles.icon}>
      {kind === 'calendar' ? (
        <View style={[styles.calendar, { borderColor: color }]}>
          <View style={[styles.calendarRule, { backgroundColor: color }]} />
          <View style={[styles.calendarDay, { backgroundColor: color }]} />
        </View>
      ) : kind === 'browse' ? (
        <View style={styles.search}>
          <View style={[styles.searchLens, { borderColor: color }]} />
          <View style={[styles.searchHandle, { backgroundColor: color }]} />
        </View>
      ) : (
        <View style={[styles.chart, { borderColor: color }]}>
          <View style={[styles.chartVertical, { backgroundColor: color }]} />
          <View style={[styles.chartHorizontal, { backgroundColor: color }]} />
        </View>
      )}
    </View>
  );
}

export default function RootLayout() {
  const { colors, isDark } = useTheme();
  const [fontsLoaded, fontError] = useFonts(headlineFonts);

  if (!fontsLoaded && !fontError) return null;

  return (
    <DailyBirthdayProvider>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Tabs
        backBehavior="initialRoute"
        screenOptions={{
          headerShown: false,
          tabBarHideOnKeyboard: true,
          tabBarActiveTintColor: colors.accent,
          tabBarInactiveTintColor: colors.muted,
          tabBarLabelStyle: { fontSize: 12, fontWeight: '400' },
          tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.line },
        }}
      >
        <Tabs.Screen name="(today)" options={{
          title: '오늘',
          tabBarIcon: ({ color }) => <TabIcon color={color} kind="calendar" />,
        }} />
        <Tabs.Screen name="browse" options={{
          title: '둘러보기',
          tabBarIcon: ({ color }) => <TabIcon color={color} kind="browse" />,
        }} />
        <Tabs.Screen name="my-saju" options={{
          title: '내 사주',
          tabBarIcon: ({ color }) => <TabIcon color={color} kind="chart" />,
        }} />
      </Tabs>
    </DailyBirthdayProvider>
  );
}

const styles = StyleSheet.create({
  icon: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  calendar: { width: 18, height: 17, borderWidth: 1.5, borderRadius: 3 },
  calendarRule: { height: 1.5, marginTop: 4 },
  calendarDay: { width: 3, height: 3, borderRadius: 1, marginTop: 3, marginLeft: 3 },
  search: { width: 19, height: 19 },
  searchLens: { width: 14, height: 14, borderWidth: 1.5, borderRadius: 7 },
  searchHandle: { position: 'absolute', width: 7, height: 1.5, right: 0, bottom: 3, transform: [{ rotate: '45deg' }] },
  chart: { width: 18, height: 18, borderWidth: 1.5, borderRadius: 3, justifyContent: 'center', alignItems: 'center' },
  chartVertical: { position: 'absolute', width: 1.5, height: '100%' },
  chartHorizontal: { width: '100%', height: 1.5 },
});
