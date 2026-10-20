import type { ReactNode } from 'react';
import { Text, View } from 'react-native';

/** A heading above a block of the weather page; `note` is the small grey line on its right. */
export default function WeatherSection({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children: ReactNode;
}) {
  return (
    <View className="gap-3">
      <View className="flex-row items-baseline gap-2">
        <Text
          className="flex-1 font-sans-bold text-xl leading-7 text-ink"
          accessibilityRole="header"
          aria-level={2}
        >
          {title}
        </Text>
        {note ? <Text className="font-sans text-sm text-ink-3">{note}</Text> : null}
      </View>
      {children}
    </View>
  );
}
