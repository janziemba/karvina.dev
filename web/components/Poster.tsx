'use client';

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

type Props = {
  uri?: string;
  /** Drawn when there is no image or it fails to load (signed Facebook links expire after a few days). */
  fallback: ReactNode;
  /** Alternative text; empty when the surrounding element already names the event. */
  alt?: string;
  /**
   * With `minAspect` and `maxAspect` set, the frame takes the image's own width/height ratio, clamped to this range,
   * instead of a fixed size from the class name. `minAspectMd` replaces `minAspect` from the `md:` breakpoint up
   * (a portrait poster may stand taller beside the info card than above it on a phone).
   */
  minAspect?: number;
  minAspectMd?: number;
  maxAspect?: number;
  className?: string;
  'aria-hidden'?: boolean;
};

const clamp = (min: number, value: number, max: number) => Math.min(max, Math.max(min, value));

/**
 * The event image shown whole (`object-contain`, nothing cropped) over a blurred copy of itself, so portrait
 * posters and landscape film stills both fill the frame without empty bars.
 *
 * The frame's aspect ratio is set through CSS variables, so the `md:` breakpoint needs no window-width state
 * (which would differ between the server render and the first client render).
 */
export default function Poster({
  uri,
  fallback,
  alt = '',
  minAspect,
  minAspectMd,
  maxAspect,
  className = '',
  'aria-hidden': ariaHidden,
}: Props) {
  const [failedUri, setFailedUri] = useState<string>();
  const [measured, setMeasured] = useState<{ uri: string; ratio: number }>();
  const imgRef = useRef<HTMLImageElement>(null);
  const showImage = Boolean(uri) && failedUri !== uri;
  const adaptive = minAspect !== undefined && maxAspect !== undefined;
  const ratio = measured && measured.uri === uri ? measured.ratio : undefined;

  // The image may finish (or fail) loading before React hydrates, in which case onLoad/onError never fire.
  useEffect(() => {
    const img = imgRef.current;
    if (!img || !uri || !img.complete) return;
    if (img.naturalWidth > 0) setMeasured({ uri, ratio: img.naturalWidth / img.naturalHeight });
    else setFailedUri(uri);
  }, [uri]);

  const style =
    adaptive && minAspect !== undefined && maxAspect !== undefined
      ? ({
          '--ar': clamp(minAspect, ratio ?? 1, maxAspect),
          '--ar-md': clamp(minAspectMd ?? minAspect, ratio ?? 1, maxAspect),
        } as CSSProperties)
      : undefined;

  return (
    <div
      aria-hidden={ariaHidden}
      style={style}
      className={`relative flex shrink-0 items-center justify-center overflow-hidden bg-muted ${
        adaptive ? 'aspect-(--ar) md:aspect-(--ar-md)' : ''
      } ${className}`}
    >
      {showImage ? (
        <>
          {/* Scaled up so the blur's soft edges fall outside the frame. */}
          {/* eslint-disable-next-line @next/next/no-img-element -- arbitrary hosts, and signed links that expire */}
          <img
            src={uri}
            alt=""
            aria-hidden="true"
            className="absolute inset-0 h-full w-full scale-[1.6] object-cover opacity-85 blur-[12px]"
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            ref={imgRef}
            src={uri}
            alt={alt}
            className="absolute inset-0 h-full w-full object-contain"
            onLoad={(e) => {
              const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
              if (uri && w > 0 && h > 0) setMeasured({ uri, ratio: w / h });
            }}
            onError={() => setFailedUri(uri)}
          />
        </>
      ) : (
        fallback
      )}
    </div>
  );
}
