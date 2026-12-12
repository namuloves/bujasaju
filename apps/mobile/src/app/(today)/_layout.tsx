import { Stack } from 'expo-router';
import { useTheme } from '../../lib/theme';

export const unstable_settings = { anchor: 'index' };

export default function TodayLayout() {
  const { colors } = useTheme();
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }} />;
}
