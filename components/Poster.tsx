import { useEffect, useState } from 'react';
import { Image, StyleSheet, View, type ViewProps } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';
import { INK_3 } from '@/lib/theme';

type Props = ViewProps & {
  uri?: string;
  /** Drawn when there is no image or it fails to load (signed Facebook links expire after a few days). */
  fallbackIcon: LucideIcon;
  fallbackIconSize?: number;
  /** Alternative text; empty when the surrounding element already names the event. */
  alt?: string;
  /**
   * With both set, the frame takes the image's own width/height ratio, clamped to this range, instead of
   * a fixed size from the class name.
   */
  minAspect?: number;
  maxAspect?: number;
};

/**
 * The event image shown whole (`contain`, nothing cropped) over a blurred copy of itself, so portrait
 * posters and landscape film stills both fill the frame without empty bars.
 */
export default function Poster({
  uri,
  fallbackIcon: Icon,
  fallbackIconSize = 28,
  alt = '',
  minAspect,
  maxAspect,
  className = '',
  style,
  ...rest
}: Props) {
  const [failedUri, setFailedUri] = useState<string>();
  const [ratio, setRatio] = useState<number>();
  const showImage = Boolean(uri) && failedUri !== uri;
  const adaptive = minAspect !== undefined && maxAspect !== undefined;

  useEffect(() => {
    setRatio(undefined);
    if (!adaptive || !uri) return;
    let live = true;
    Image.getSize(
      uri,
      (w, h) => {
        if (live && w > 0 && h > 0) setRatio(w / h);
      },
      () => {},
    );
    return () => {
      live = false;
    };
  }, [adaptive, uri]);

  const aspectRatio = adaptive ? Math.min(maxAspect, Math.max(minAspect, ratio ?? 1)) : undefined;

  return (
    <View
      className={`items-center justify-center overflow-hidden bg-muted ${className}`}
      style={[aspectRatio ? { aspectRatio } : null, style]}
      {...rest}
    >
      {showImage ? (
        <>
          <Image
            source={{ uri }}
            blurRadius={12}
            resizeMode="cover"
            style={styles.backdrop}
            alt=""
            accessibilityIgnoresInvertColors
            {...({ 'aria-hidden': true } as object)}
          />
          <Image
            source={{ uri }}
            resizeMode="contain"
            style={StyleSheet.absoluteFill}
            alt={alt}
            accessibilityLabel={alt || undefined}
            accessibilityIgnoresInvertColors
            onError={() => setFailedUri(uri)}
          />
        </>
      ) : (
        <Icon size={fallbackIconSize} color={INK_3} {...({ 'aria-hidden': true } as object)} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  // Scaled up so the blur's soft edges fall outside the frame.
  backdrop: { ...StyleSheet.absoluteFillObject, opacity: 0.85, transform: [{ scale: 1.6 }] },
});
