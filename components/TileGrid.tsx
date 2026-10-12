import { Children, useState, type ReactNode } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';

const GAP = 12;
/** Container width from which tiles sit two per row. */
const TWO_COLUMNS_FROM = 640;

/**
 * Event tiles in one column on narrow containers and two on wide ones. The column count follows the
 * measured container width (not the window), so it holds inside the centred `max-w-5xl` column.
 */
export default function TileGrid({ label, children }: { label: string; children: ReactNode }) {
  const [width, setWidth] = useState(0);
  const twoColumns = width >= TWO_COLUMNS_FROM;
  const itemWidth = twoColumns ? (width - GAP) / 2 : undefined;

  return (
    <View
      role="list"
      aria-label={label}
      accessibilityRole="list"
      accessibilityLabel={label}
      onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
      style={{ flexDirection: 'row', flexWrap: 'wrap', gap: GAP }}
    >
      {Children.map(children, (child) => (
        <View role="listitem" style={{ width: itemWidth ?? '100%' }}>
          {child}
        </View>
      ))}
    </View>
  );
}
