import { pbkdf2Sync } from 'node:crypto';
import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Turns `WEBSITE_PASSWORD` into the hash the app's lock screen compares against (see lib/siteLock.ts, whose
 * parameters this must match; tests/siteLock.test.ts checks that). Only the hash goes into the bundle, never the
 * password itself. Without a password no hash is set and the app stays locked.
 */
const SALT = 'kamvkarvine-site-lock-v1';
const ITERATIONS = 200_000;

export default ({ config }: ConfigContext): ExpoConfig => {
  const password = process.env.WEBSITE_PASSWORD;
  return {
    ...(config as ExpoConfig),
    extra: {
      ...config.extra,
      siteLockHash: password ? pbkdf2Sync(password, SALT, ITERATIONS, 32, 'sha256').toString('hex') : undefined,
    },
  };
};
