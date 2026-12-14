import { PROJECTS } from '../projects';

/**
 * The password gate. It covers only the pages listed as `passwordPaths` in the projects' `project.ts` (today: the news
 * page of Karviňok); the rest of the site is public. It is enforced on the server by `proxy.ts`, before the page is
 * rendered or served from the cache, so nothing (HTML, data, link previews) is sent to someone without the cookie.
 * That is the difference from the Expo app's `SiteLock`, which only hid the screen in the browser. It protects the
 * page, not the data behind it: the database is readable with the public key (see README).
 *
 * The cookie holds an HMAC of the password, never the password itself, so changing `WEBSITE_PASSWORD` signs everyone out.
 * Web Crypto is used (not `node:crypto`) because `proxy.ts` may run outside Node.
 */
export const GATE_COOKIE = 'kvk_gate';
export const LOGIN_PATH = '/prihlaseni';
export const GATE_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

/**
 * `DISABLE_PASSWORD_GATE=1` opens even the pages behind the password (for development without one). The name is
 * deliberately blunt: the site is public anyway, and a variable that merely said "public" would read like the way to
 * make it so (the older `SITE_ACCESS=public` does nothing now). A missing or misspelled variable keeps the pages closed,
 * and so does a missing `WEBSITE_PASSWORD`: then nobody gets in, as in the Expo app.
 */
export function gateIsOff(): boolean {
  return process.env.DISABLE_PASSWORD_GATE === '1';
}

/** The addresses behind the password, from the projects' manifests. */
export const PASSWORD_PATHS: string[] = PROJECTS.flatMap((p) => p.passwordPaths ?? []);

/**
 * Does this address need the password? The address is compared the way Next.js reads it, not the way it was typed:
 * percent-encoding decoded (repeatedly), `\` read as `/`, doubled slashes and `.`/`..` collapsed, case ignored. It is
 * compared as a beginning, so `/karvinok/zpravy.rsc` and the like are covered too. When in doubt it says yes: an address
 * that cannot be decoded needs the password.
 */
export function needsPassword(pathname: string): boolean {
  let path = pathname;
  for (let i = 0; i < 3; i++) {
    let decoded: string;
    try {
      decoded = decodeURIComponent(path);
    } catch {
      return true;
    }
    if (decoded === path) break;
    path = decoded;
  }
  const parts: string[] = [];
  for (const part of path.replaceAll('\\', '/').split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') parts.pop();
    else parts.push(part);
  }
  const normalized = '/' + parts.join('/').toLowerCase();
  return PASSWORD_PATHS.some((prefix) => normalized.startsWith(prefix.toLowerCase()));
}

export async function gateToken(password: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(password), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode('kamvkarvine-site-gate-v1'));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Compares two strings in time that does not depend on where they first differ. */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Where to go after logging in: a path on this site, never another host and never the login page itself. */
export function safeNext(value: string | null | undefined): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return '/';
  if (value === LOGIN_PATH || value.startsWith(`${LOGIN_PATH}?`) || value.startsWith(`${LOGIN_PATH}/`)) return '/';
  return value;
}
