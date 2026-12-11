/**
 * The site's password gate. It is enforced on the server by `proxy.ts`, before any page is rendered or served from the
 * cache, so nothing (HTML, data, link previews) is sent to someone without the cookie. That is the difference from the
 * Expo app's `SiteLock`, which only hid the screen in the browser.
 *
 * The cookie holds an HMAC of the password, never the password itself, so changing `WEBSITE_PASSWORD` signs everyone out.
 * Web Crypto is used (not `node:crypto`) because `proxy.ts` may run outside Node.
 */
export const GATE_COOKIE = 'kvk_gate';
export const LOGIN_PATH = '/prihlaseni';
export const GATE_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

/**
 * The site is open to everyone only when `SITE_ACCESS=public` is set. A missing or misspelled variable keeps it private
 * (the gate fails closed), and so does a missing `WEBSITE_PASSWORD`: then nobody gets in, as in the Expo app.
 */
export function siteIsPublic(): boolean {
  return process.env.SITE_ACCESS === 'public';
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
