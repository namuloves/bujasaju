import { useColorScheme } from 'react-native';

const light = {
  background: '#FFFFFF',
  surface: '#FFFFFF',
  ink: '#171717',
  muted: '#5E6775',
  line: '#E5E7EB',
  accent: '#0C45A7',
  accentSoft: '#E8EEF8',
  onAccent: '#FFFFFF',
};

const dark: typeof light = {
  background: '#11151D',
  surface: '#191F2A',
  ink: '#F1F4F9',
  muted: '#B3BDCE',
  line: '#323B4C',
  accent: '#A3BBE3',
  accentSoft: '#203353',
  onAccent: '#051E4A',
};

export function useTheme() {
  const isDark = useColorScheme() === 'dark';
  return { colors: isDark ? dark : light, isDark };
}
