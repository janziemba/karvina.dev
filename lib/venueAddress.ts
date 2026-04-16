const COORDS_LODICKY = '49.84827689090084,18.53596596695292';

function isLibrary(v: string): boolean {
  return /knihovn|RKKA|odd[eě]len[ií]/i.test(v);
}

const KNOWN_ADDRESSES: [test: (v: string) => boolean, address: string][] = [
  [v => v.includes('Kino Centrum'), 'tř. Těreškovové 2234/24, Karviná'],
  [v => v.includes('Hard Cafe'), 'tř. Těreškovové 2232, Karviná'],
  [v => v.includes('Kino Ex'), 'tř. Osvobození 1639, Karviná'],
  [v => /M[eě]DK|M[eě]stsk[yý]\s+d[uů]m\s+kultur/i.test(v), 'tř. Osvobození 1639, Karviná'],
  [v => /velk[yý]\s+s[aá]l|mal[yý]\s+s[aá]l/i.test(v), 'tř. Osvobození 1639, Karviná'],
  [v => /fotbalov[yý]\s+stadion/i.test(v), 'U Hřiště 1700/2, Karviná'],
  [v => /h[aá]zenk[aá][řr]sk[aá]\s+hala|hala\s+STARS/i.test(v), 'Cihelní 1652/51, Karviná'],
  [v => /[Dd]ružba/i.test(v), 'Fryštátská 181, Karviná'],
  [v => isLibrary(v) && v.includes('Fryštát'), 'Masarykovo náměstí 9/7, Karviná-Fryštát'],
  [v => isLibrary(v) && v.includes('Mizerov'), 'Centrum 2299/16, Karviná-Mizerov'],
  [v => isLibrary(v) && /Nov[eé]\s+M[eě]sto/i.test(v), 'tř. Osvobození 1639, Karviná'],
  [v => isLibrary(v), 'tř. Osvobození 1639, Karviná'],
  [v => /[Ll]odi[čc]ky|[Dd]oko[řr][aá]n/i.test(v), COORDS_LODICKY],
];

function withKarvina(query: string): string {
  if (/karvin/i.test(query)) return query;
  return `${query}, Karviná`;
}

export function venueMapsUrl(venue: string): string {
  for (const [test, addr] of KNOWN_ADDRESSES) {
    if (test(venue)) {
      if (addr === COORDS_LODICKY) {
        return `https://maps.google.com/?q=${COORDS_LODICKY}`;
      }
      return `https://maps.google.com/?q=${encodeURIComponent(withKarvina(addr))}`;
    }
  }
  return `https://maps.google.com/?q=${encodeURIComponent(withKarvina(venue))}`;
}
