import type { ReactNode } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Calendar, ExternalLink, Film, Languages, MapPin, ShieldCheck, Star, Ticket } from 'lucide-react';
import { categoryLabel, categoryIcon } from '@lib/eventCategory';
import { audienceLabel, audienceIcon } from '@lib/targetAudience';
import { venueMapsUrl } from '@lib/venueAddress';
import { INK_3 } from '@lib/theme';
import { decodeSlug, externalDomain, getEvent, getRelatedEvents, summarize } from '@/app/karvinok/_lib/eventPage';
import { PATHS } from '@/app/karvinok/_lib/paths';
import AddToCalendarButton from '@/app/karvinok/_components/AddToCalendarButton';
import BackLink from '@/app/karvinok/_components/BackLink';
import Badge from '@/app/karvinok/_components/Badge';
import EventCard from '@/app/karvinok/_components/EventCard';
import InfoRow from '@/app/karvinok/_components/InfoRow';
import PosterLightbox from '@/app/karvinok/_components/PosterLightbox';
import TileGrid from '@/app/karvinok/_components/TileGrid';

type Props = { params: Promise<{ slug: string }> };

// The scraper refreshes the data once a day: rendered pages are reused for five minutes, then rebuilt on demand.
// `revalidate` alone does nothing on a dynamic route: it takes `generateStaticParams` (here an empty list, so
// nothing is rendered at build time and each page is rendered and cached on its first request).
export const revalidate = 300;
export async function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const event = await getEvent(decodeSlug((await params).slug));
  if (!event) return { title: 'Událost nenalezena – Kam v Karviné' };
  const { metaDescription, pageTitle } = summarize(event);
  const images = event.imageUrl ? [event.imageUrl] : undefined;
  return {
    title: pageTitle,
    description: metaDescription,
    openGraph: {
      title: pageTitle,
      description: metaDescription,
      type: 'article',
      locale: 'cs_CZ',
      siteName: 'Kam v Karviné',
      images,
    },
    twitter: { card: 'summary_large_image', title: pageTitle, description: metaDescription, images },
  };
}

export default async function EventPage({ params }: Props) {
  const event = await getEvent(decodeSlug((await params).slug));
  if (!event) notFound();

  const {
    category: cat,
    targetAudience: aud,
    title,
    description,
    imageUrl,
    price,
    sourceLabel,
    url,
    csfdRating,
    csfdUrl,
    iDivadloRating,
    iDivadloUrl,
    movieFormat,
    movieLanguage,
    movieAccessibility,
  } = event;
  const { venue, when } = summarize(event);
  const isKino = cat === 'kino';
  const externalHost = externalDomain(url);
  const relatedEvents = await getRelatedEvents(event);

  const rows: ReactNode[] = [];
  if (venue) {
    rows.push(
      <InfoRow
        key="venue"
        icon={MapPin}
        label="Místo"
        value={venue}
        href={venueMapsUrl(venue)}
        linkLabel={`Otevřít ${venue} v Mapách (nové okno)`}
      />,
    );
  }
  rows.push(<InfoRow key="when" icon={Calendar} label="Datum" value={when} />);
  if (price) rows.push(<InfoRow key="price" icon={Ticket} label="Vstupné" value={price} valueClassName="text-green-700" />);
  if (isKino && movieFormat) rows.push(<InfoRow key="format" icon={Film} label="Formát" value={movieFormat} />);
  if (isKino && movieLanguage) rows.push(<InfoRow key="language" icon={Languages} label="Znění" value={movieLanguage} />);
  if (isKino && movieAccessibility) {
    rows.push(<InfoRow key="access" icon={ShieldCheck} label="Přístupnost" value={movieAccessibility} />);
  }
  if (csfdRating) {
    rows.push(
      <InfoRow
        key="csfd"
        icon={Star}
        label="ČSFD"
        value={`${csfdRating} %`}
        href={csfdUrl}
        linkLabel={`ČSFD hodnocení ${csfdRating} procent, otevřít ČSFD (nové okno)`}
      />,
    );
  }
  if (iDivadloRating) {
    rows.push(
      <InfoRow
        key="idivadlo"
        icon={Star}
        label="i-divadlo"
        value={`${iDivadloRating} %`}
        href={iDivadloUrl}
        linkLabel={`i-divadlo hodnocení ${iDivadloRating} procent, otevřít i-divadlo (nové okno)`}
      />,
    );
  }

  const CategoryIcon = categoryIcon(cat);
  const AudienceIcon = audienceIcon(aud);

  return (
    <main id="obsah" className="w-full pb-20">
      <div className="w-full border-b border-line bg-surface">
        <div className="mx-auto w-full max-w-5xl px-2 py-1.5">
          <BackLink />
        </div>
      </div>

      <div className="mx-auto w-full max-w-5xl px-4 pt-5">
        <div className="flex flex-wrap gap-x-1.5">
          <Link
            href={`${PATHS.home}?kategorie=${cat}`}
            replace
            aria-label={`Filtrovat akce v kategorii ${categoryLabel(cat)}`}
            className="flex min-h-11 items-center"
          >
            <Badge icon={CategoryIcon} label={categoryLabel(cat)} />
          </Link>
          {aud !== 'dospeli' && (
            <Link
              href={`${PATHS.home}?cilovka=${aud}`}
              replace
              aria-label={`Filtrovat akce pro cílovou skupinu ${audienceLabel(aud)}`}
              className="flex min-h-11 items-center"
            >
              <Badge icon={AudienceIcon} label={audienceLabel(aud)} tone="green" />
            </Link>
          )}
        </div>

        <h1 className="mt-1 font-sans-bold text-[28px] leading-8.5 tracking-tight text-ink">{title}</h1>

        <p className="mt-1.5 font-sans text-sm text-ink-3">Zdroj: {sourceLabel}</p>

        <div className="mt-6 flex flex-col gap-5 md:flex-row md:items-start">
          {imageUrl ? (
            <PosterLightbox
              uri={imageUrl}
              title={title}
              fallback={<CategoryIcon size={48} color={INK_3} aria-hidden="true" />}
            />
          ) : null}

          <div className="flex min-w-0 flex-col gap-5 md:flex-1">
            <div className="overflow-hidden rounded-2xl border border-line bg-surface">
              {rows.map((row, i) => (
                <div key={i} className={i > 0 ? 'border-t border-line' : ''}>
                  {row}
                </div>
              ))}
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Otevřít stránku pořadatele${externalHost ? ` ${externalHost}` : ''} (nové okno)`}
                className="flex min-h-12 items-center justify-center gap-2 rounded-xl border border-blue-600 bg-linear-to-b from-blue-500 to-blue-600 px-5 active:opacity-90"
              >
                <ExternalLink size={18} color="#ffffff" aria-hidden="true" />
                <span className="font-sans-semibold text-base text-white">Na stránky pořadatele</span>
              </a>
              <AddToCalendarButton event={event} venue={venue} />
            </div>
          </div>
        </div>

        {description ? (
          <section className="mt-8 max-w-2xl">
            <h2 className="mb-2 font-sans-bold text-lg text-ink">Popis</h2>
            <p className="font-sans text-base leading-relaxed wrap-break-word whitespace-pre-wrap text-ink-2">
              {description}
            </p>
          </section>
        ) : null}

        {relatedEvents.length > 0 ? (
          <section className="mt-10" aria-label="Další termíny této události">
            <h2 className="mb-3 font-sans-bold text-xl text-ink">Další termíny</h2>
            <TileGrid label="Další termíny">
              {relatedEvents.map((e) => (
                <EventCard key={e.id} event={e} showDate replace />
              ))}
            </TileGrid>
          </section>
        ) : null}
      </div>
    </main>
  );
}
