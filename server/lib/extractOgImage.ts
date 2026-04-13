export function extractOgImageFromHtml(html: string): string | undefined {
  const m1 = html.match(/property=["']og:image["']\s+content=["']([^"']+)["']/i);
  if (m1) {
    return m1[1];
  }
  const m2 = html.match(
    /content=["']([^"']+)["'][^>]*property=["']og:image["']/i,
  );
  if (m2) {
    return m2[1];
  }
  return undefined;
}

export function extractMetaDescriptionFromHtml(html: string): string | undefined {
  const patterns = [
    /property=["']og:description["']\s+content=["']([^"']+)["']/i,
    /content=["']([^"']+)["'][^>]*property=["']og:description["']/i,
    /name=["']description["']\s+content=["']([^"']+)["']/i,
    /content=["']([^"']+)["'][^>]*name=["']description["']/i,
  ];
  for (const re of patterns) {
    const m = html.match(re);
    if (m && m[1].trim()) {
      return m[1].replace(/\s+/g, ' ').trim().slice(0, 2000);
    }
  }
  return undefined;
}
