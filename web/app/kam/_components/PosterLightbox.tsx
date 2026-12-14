'use client';

import { useRef, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import Poster from '@/app/_components/Poster';

/**
 * The poster as a button that opens it full screen in a native modal `<dialog>`: the browser traps focus inside it,
 * closes it on Esc and gives focus back to the button afterwards. Double-click (double-tap) zooms in and out; on a
 * touch screen the browser's own pinch zoom works too.
 */
export default function PosterLightbox({ uri, title, fallback }: { uri: string; title: string; fallback: ReactNode }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [zoomed, setZoomed] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setZoomed(false);
          dialogRef.current?.showModal();
        }}
        aria-label={`Zvětšit plakát události: ${title}`}
        aria-haspopup="dialog"
        className="block w-full shrink-0 text-left md:w-2/5"
      >
        <Poster
          uri={uri}
          fallback={fallback}
          alt={`Plakát události: ${title}`}
          minAspect={1}
          minAspectMd={3 / 4}
          maxAspect={16 / 9}
          className="w-full rounded-2xl border border-line"
        />
      </button>

      <dialog
        ref={dialogRef}
        aria-label={`Plakát události: ${title}`}
        className="m-0 h-dvh max-h-none w-dvw max-w-none bg-black/95 p-0 backdrop:bg-transparent open:block"
      >
        <button
          type="button"
          autoFocus
          onClick={() => dialogRef.current?.close()}
          aria-label="Zavřít plakát"
          className="fixed top-4 right-4 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-black/60"
        >
          <X size={22} color="#ffffff" aria-hidden="true" />
        </button>
        {/* Clicking the empty area around the image closes the dialog. */}
        <div
          className="flex h-full w-full overflow-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget) dialogRef.current?.close();
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={uri}
            alt={`Plakát události: ${title}`}
            onDoubleClick={() => setZoomed((z) => !z)}
            className={
              zoomed
                ? 'm-auto w-[250%] max-w-none cursor-zoom-out touch-manipulation'
                : 'm-auto max-h-full max-w-full cursor-zoom-in object-contain touch-manipulation'
            }
          />
        </div>
      </dialog>
    </>
  );
}
