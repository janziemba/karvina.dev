import type { LucideIcon } from 'lucide-react';
import { ExternalLink } from 'lucide-react';
import { BLUE, INK_3 } from '@lib/theme';

type InfoRowProps = {
  icon: LucideIcon;
  label: string;
  value: string;
  /** Extra classes for the value, e.g. the green admission price. */
  valueClassName?: string;
  /** Makes the whole row a link to an external page (maps, ČSFD, i-divadlo). */
  href?: string;
  linkLabel?: string;
};

/** One labelled fact in the info card: icon, small label, value. */
export default function InfoRow({ icon: Icon, label, value, valueClassName = '', href, linkLabel }: InfoRowProps) {
  const content = (
    <>
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-muted" aria-hidden="true">
        <Icon size={18} color={INK_3} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-sans text-[13px] leading-4 text-ink-3">{label}</span>
        <span
          className={`mt-0.5 block font-sans-medium text-base ${href ? 'text-blue-600 underline' : 'text-ink'} ${valueClassName}`}
        >
          {value}
        </span>
      </span>
      {href ? <ExternalLink size={16} color={BLUE} aria-hidden="true" /> : null}
    </>
  );
  const rowClass = 'flex min-h-16 items-center gap-3 px-4 py-3';

  if (!href) {
    return (
      <div className={rowClass} role="group">
        {content}
      </div>
    );
  }
  // A real link now (the Expo version used a pressable that called window.open), so middle-click, copy-link and
  // "open in new tab" work.
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={linkLabel}
      className={`${rowClass} hover:bg-blue-50 active:bg-blue-50`}
    >
      {content}
    </a>
  );
}
