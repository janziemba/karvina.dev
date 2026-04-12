const DEFAULT_UA = 'KamvKarvineAggregator/1.0 (+https://kamvkarvine.cz)';

export function toAsciiHeaderValue(s: string): string {
  let r = '';
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    if (code >= 0x20 && code <= 0x7e) {
      r += s[i];
    }
  }
  return r.trim();
}

function mergeInitIntoPlainHeaders(
  target: Record<string, string>,
  raw: HeadersInit,
): void {
  if (raw instanceof Headers) {
    raw.forEach((value, key) => {
      const sk = toAsciiHeaderValue(key);
      if (sk.length > 0) {
        target[sk.toLowerCase()] = toAsciiHeaderValue(value);
      }
    });
    return;
  }
  if (Array.isArray(raw)) {
    for (const pair of raw) {
      if (!pair || pair.length < 2) continue;
      const sk = toAsciiHeaderValue(String(pair[0]));
      if (sk.length > 0) {
        target[sk.toLowerCase()] = toAsciiHeaderValue(String(pair[1]));
      }
    }
    return;
  }
  if (typeof raw === 'object' && raw !== null) {
    for (const [k, v] of Object.entries(raw)) {
      if (v === undefined) continue;
      const sk = toAsciiHeaderValue(k);
      if (sk.length > 0) {
        target[sk.toLowerCase()] = toAsciiHeaderValue(String(v));
      }
    }
  }
}

function buildPlainFetchHeaders(init?: RequestInit): Record<string, string> {
  const headers: Record<string, string> = {};
  if (init?.headers) {
    mergeInitIntoPlainHeaders(headers, init.headers);
  }
  const uaKey = 'user-agent';
  if (headers[uaKey] && headers[uaKey].length > 0) {
    headers[uaKey] = toAsciiHeaderValue(headers[uaKey]);
  } else {
    headers[uaKey] = toAsciiHeaderValue(DEFAULT_UA);
  }
  return headers;
}

export function fetchWithTimeout(
  url: string,
  ms = 12000,
  init?: RequestInit,
): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  const headers = buildPlainFetchHeaders(init);
  return fetch(url, { signal: ctrl.signal, headers }).finally(() =>
    clearTimeout(timer),
  );
}

export async function fetchText(url: string, ms = 20000): Promise<string> {
  const res = await fetchWithTimeout(url, ms);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} ${url}`);
  }
  return res.text();
}
