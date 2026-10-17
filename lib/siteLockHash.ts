/**
 * The lock on the whole app. The visitor types a password, it is hashed here and compared with the hash that
 * `app.config.ts` made from `WEBSITE_PASSWORD` when the app was built.
 *
 * This only keeps the app out of sight; it is not access control. The expected hash ships in the public JS bundle,
 * so anyone who reads it can skip the check. A short password can also be recovered from that hash.
 */

/** Must equal the values in app.config.ts. */
export const LOCK_SALT = 'kamvkarvine-site-lock-v1';
export const LOCK_ITERATIONS = 200_000;

function hex(bytes: ArrayBuffer): string {
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** PBKDF2-SHA256 of the password, as hex. Needs Web Crypto, which every browser has on https and localhost. */
export async function lockHash(password: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error('Web Crypto is not available');
  const enc = new TextEncoder();
  const key = await subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await subtle.deriveBits(
    { name: 'PBKDF2', salt: enc.encode(LOCK_SALT), iterations: LOCK_ITERATIONS, hash: 'SHA-256' },
    key,
    256,
  );
  return hex(bits);
}

/** Whether `stored` (what this browser remembers) opens the lock built with `expected`. */
export function isUnlocked(stored: string | null | undefined, expected: string | undefined): boolean {
  return Boolean(expected) && stored === expected;
}
