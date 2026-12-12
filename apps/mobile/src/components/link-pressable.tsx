import type { ComponentProps } from 'react';
import { Pressable } from 'react-native';

type LinkPressableProps = ComponentProps<typeof Pressable> & {
  onClick?: ComponentProps<typeof Pressable>['onPress'];
};

export function LinkPressable({ onClick, onPress, ...props }: LinkPressableProps) {
  // Router links provide onClick on web, where Pressable owns the actual click handler.
  return <Pressable {...props} onPress={onClick ?? onPress} />;
}
