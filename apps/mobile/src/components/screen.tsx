import type { ReactNode } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../lib/theme';

export function Screen({ children, showsVerticalScrollIndicator }: { children: ReactNode; showsVerticalScrollIndicator?: boolean }) {
  const { top, left, right } = useSafeAreaInsets();
  const { colors } = useTheme();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentInsetAdjustmentBehavior="never"
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      automaticallyAdjustKeyboardInsets
      showsVerticalScrollIndicator={showsVerticalScrollIndicator}
      contentContainerStyle={{ paddingTop: top + 14, paddingLeft: left + 22, paddingRight: right + 22 }}
    >
      <View style={styles.content}>{children}</View>
    </ScrollView>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  return <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.line }, style]}>{children}</View>;
}

export function Headline({ children, level = 2, style }: {
  children: ReactNode;
  level?: 1 | 2 | 3;
  style?: StyleProp<Pick<TextStyle, 'flexShrink'>>;
}) {
  const { colors } = useTheme();
  const webHeadingLevel = Platform.OS === 'web' ? level : undefined;
  return (
    <Text accessibilityRole="header" aria-level={webHeadingLevel} style={[{ color: colors.ink }, style, styles.headline]}>
      {children}
    </Text>
  );
}

export function Body({ children, muted }: { children: ReactNode; muted?: boolean }) {
  const { colors } = useTheme();
  return <Text style={[styles.body, { color: muted ? colors.muted : colors.ink }]}>{children}</Text>;
}

export function Button({
  label,
  onPress,
  secondary = false,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  secondary?: boolean;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: secondary ? colors.surface : colors.accent,
          borderColor: secondary ? colors.line : colors.accent,
          opacity: disabled ? 0.55 : pressed ? 0.78 : 1,
        },
      ]}
    >
      <Text style={[styles.buttonText, { color: secondary ? colors.ink : colors.onAccent }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { alignSelf: 'center', maxWidth: 520, width: '100%', gap: 19, paddingBottom: 28 },
  card: { borderWidth: 1, borderRadius: 4, padding: 18, gap: 12 },
  headline: { fontFamily: 'Pretendard', fontSize: 20, fontWeight: '500' },
  body: { fontSize: 16, lineHeight: 25 },
  button: { minHeight: 48, borderRadius: 4, borderWidth: 1, paddingHorizontal: 16, paddingVertical: 12, justifyContent: 'center' },
  buttonText: { fontSize: 16, fontWeight: '400', textAlign: 'center' },
});
