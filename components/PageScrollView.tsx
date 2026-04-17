import { forwardRef, useEffect, useImperativeHandle, useRef, type ReactNode } from 'react';
import {
  Platform,
  ScrollView,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewProps,
} from 'react-native';

export type PageScrollRef = {
  scrollTo(opts: { y: number; animated?: boolean }): void;
};

type Props = {
  children: ReactNode;
  contentContainerClassName?: string;
  onScroll?: (e: NativeSyntheticEvent<NativeScrollEvent>) => void;
  scrollEventThrottle?: number;
  style?: ScrollViewProps['style'];
  /** Accessibility role for the content container on web (e.g. "main"). */
  role?: 'main' | 'region' | 'article' | 'none';
  /** DOM id on web / nativeID on native, used by skip-links etc. */
  nativeID?: string;
  /** Accessible label for landmark (e.g. when role="region"). */
  accessibilityLabel?: string;
};

/**
 * On native: regular ScrollView.
 * On web: renders a plain View and lets <body> handle the scroll so that
 * iOS Safari status-bar-tap-to-scroll-top works.
 *
 * RNW sets overflow:hidden on every View (including wrappers injected by
 * expo-router / react-navigation). A CSS override can't reliably reach them
 * all, so on mount we walk the DOM upward and flip each ancestor to
 * overflow:visible / height:auto. Cleanup restores the originals.
 */
export const PageScrollView = forwardRef<PageScrollRef, Props>(
  function PageScrollView(
    { children, contentContainerClassName, onScroll, scrollEventThrottle, style, role, nativeID, accessibilityLabel },
    ref,
  ) {
    const nativeRef = useRef<ScrollView>(null);
    const webRef = useRef<View>(null);

    useImperativeHandle(ref, () => ({
      scrollTo({ y, animated }) {
        if (Platform.OS === 'web') {
          window.scrollTo({ top: y, behavior: animated !== false ? 'smooth' : 'instant' });
        } else {
          nativeRef.current?.scrollTo({ y, animated });
        }
      },
    }));

    useEffect(() => {
      if (Platform.OS !== 'web') return;
      const node = webRef.current as unknown as HTMLElement | null;
      if (!node) return;

      const saved: { el: HTMLElement; overflow: string; height: string }[] = [];
      let el = node.parentElement;
      while (el && el !== document.documentElement) {
        saved.push({ el, overflow: el.style.overflow, height: el.style.height });
        if (el === document.body) {
          el.style.overflowY = 'auto';
          el.style.overflowX = 'hidden';
        } else {
          el.style.overflow = 'visible';
        }
        el.style.height = 'auto';
        el = el.parentElement;
      }

      return () => {
        for (const { el: e, overflow, height } of saved) {
          e.style.overflow = overflow;
          e.style.height = height;
        }
      };
    }, []);

    useEffect(() => {
      if (Platform.OS !== 'web' || !onScroll) return;

      let ticking = false;
      const throttleMs = scrollEventThrottle ?? 200;

      const handler = () => {
        if (ticking) return;
        ticking = true;
        setTimeout(() => {
          ticking = false;
          const { scrollHeight, clientHeight } = document.documentElement;
          onScroll({
            nativeEvent: {
              contentSize: { height: scrollHeight, width: 0 },
              layoutMeasurement: { height: clientHeight, width: 0 },
              contentOffset: { y: window.scrollY, x: 0 },
            },
          } as NativeSyntheticEvent<NativeScrollEvent>);
        }, throttleMs);
      };

      window.addEventListener('scroll', handler, { passive: true });
      return () => window.removeEventListener('scroll', handler);
    }, [onScroll, scrollEventThrottle]);

    if (Platform.OS === 'web') {
      return (
        <View
          ref={webRef}
          className={contentContainerClassName}
          nativeID={nativeID}
          {...(role ? { role } : {})}
          accessibilityLabel={accessibilityLabel}
        >
          {children}
        </View>
      );
    }

    return (
      <ScrollView
        ref={nativeRef}
        style={style}
        contentContainerClassName={contentContainerClassName}
        onScroll={onScroll}
        scrollEventThrottle={scrollEventThrottle}
        nativeID={nativeID}
        accessibilityLabel={accessibilityLabel}
      >
        {children}
      </ScrollView>
    );
  },
);
