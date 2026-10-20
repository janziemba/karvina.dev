import { Text } from 'react-native';
import { Link } from 'expo-router';
import { BLUE } from '@/lib/theme';
import { EXTERNAL_LINK } from './NewsCard';

/** Inline link; the colour is a style because `Link asChild` does not pass a class name on to the text. */
function SourceLink({ href, children }: { href: string; children: string }) {
  return (
    <Link href={href as never} {...EXTERNAL_LINK} asChild>
      <Text accessibilityRole="link" style={{ color: BLUE, textDecorationLine: 'underline' }}>
        {children}
      </Text>
    </Link>
  );
}

/**
 * Where the numbers come from. Open-Meteo's licence (CC BY 4.0) asks for a link next to the data; ČHMÚ asks to be
 * named as the source of its warnings and radar.
 */
export default function WeatherAttribution() {
  return (
    <Text className="pb-4 text-center font-sans text-sm leading-5 text-ink-3">
      Počasí: <SourceLink href="https://open-meteo.com/">Open-Meteo.com</SourceLink> (CC BY 4.0), model DWD ICON. Kvalita
      ovzduší: <SourceLink href="https://open-meteo.com/en/docs/air-quality-api">Open-Meteo.com</SourceLink>, data
      Copernicus CAMS. Výstrahy a radar: <SourceLink href="https://www.chmi.cz/">ČHMÚ</SourceLink>. Údaje jsou
      orientační.
    </Text>
  );
}
