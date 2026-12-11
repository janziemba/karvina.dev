import type { ReactNode } from 'react';

function SourceLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="text-blue-600 underline">
      {children}
    </a>
  );
}

/**
 * Where the numbers come from. Open-Meteo's licence (CC BY 4.0) asks for a link next to the data; ČHMÚ asks to be
 * named as the source of its warnings and radar.
 */
export default function WeatherAttribution() {
  return (
    <p className="pb-4 text-center font-sans text-sm leading-5 text-ink-3">
      Počasí: <SourceLink href="https://open-meteo.com/">Open-Meteo.com</SourceLink> (CC BY 4.0), model DWD ICON. Kvalita
      ovzduší: <SourceLink href="https://open-meteo.com/en/docs/air-quality-api">Open-Meteo.com</SourceLink>, data
      Copernicus CAMS. Výstrahy a radar: <SourceLink href="https://www.chmi.cz/">ČHMÚ</SourceLink>. Údaje jsou orientační.
    </p>
  );
}
