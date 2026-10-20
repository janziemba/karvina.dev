/** WMO weather interpretation codes, as Open-Meteo returns them, in plain Czech. */
const LABELS: Record<number, string> = {
  0: 'Jasno',
  1: 'Převážně jasno',
  2: 'Polojasno',
  3: 'Zataženo',
  45: 'Mlha',
  48: 'Namrzající mlha',
  51: 'Slabé mrholení',
  53: 'Mrholení',
  55: 'Silné mrholení',
  56: 'Namrzající mrholení',
  57: 'Silné namrzající mrholení',
  61: 'Slabý déšť',
  63: 'Déšť',
  65: 'Silný déšť',
  66: 'Namrzající déšť',
  67: 'Silný namrzající déšť',
  71: 'Slabé sněžení',
  73: 'Sněžení',
  75: 'Silné sněžení',
  77: 'Sněhová zrna',
  80: 'Přeháňky',
  81: 'Silnější přeháňky',
  82: 'Prudké přeháňky',
  85: 'Sněhové přeháňky',
  86: 'Silné sněhové přeháňky',
  95: 'Bouřka',
  96: 'Bouřka s kroupami',
  99: 'Silná bouřka s kroupami',
};

export function weatherLabel(code: number): string {
  return LABELS[code] ?? 'Neznámé počasí';
}

/** Snow, snow grains and snow showers: the precipitation that is not rain. */
export function isSnowCode(code: number): boolean {
  return (code >= 71 && code <= 77) || code === 85 || code === 86;
}
