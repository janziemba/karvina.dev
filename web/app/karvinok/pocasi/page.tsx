import type { Metadata } from 'next';
import WeatherScreen from '@/app/karvinok/_components/WeatherScreen';

export const metadata: Metadata = {
  title: 'Počasí v Karviné – Kam v Karviné',
  description:
    'Počasí v Karviné: aktuální teplota, déšť v příštích dvou hodinách, předpověď po hodinách i na týden a kvalita ovzduší.',
};

export default function WeatherPage() {
  return <WeatherScreen />;
}
