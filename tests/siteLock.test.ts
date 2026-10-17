import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import appConfig from '../app.config';
import { isUnlocked, lockHash } from '../lib/siteLockHash';
import { saveEnv } from './helpers';

const hashFromConfig = (password: string | undefined) => {
  const restore = saveEnv(['WEBSITE_PASSWORD']);
  try {
    if (password === undefined) delete process.env.WEBSITE_PASSWORD;
    else process.env.WEBSITE_PASSWORD = password;
    return appConfig({ config: { name: 'x', slug: 'x', extra: { keep: 1 } }, projectRoot: '.', staticConfigPath: null, packageJsonPath: null, hasTwaConfig: false } as never).extra?.siteLockHash;
  } finally {
    restore();
  }
};

describe('site lock', () => {
  it('the hash the app computes in the browser equals the one app.config.ts builds in', async () => {
    for (const pw of ['tajne-heslo', 'ěščř žluťoučký kůň', 'x']) {
      assert.equal(await lockHash(pw), hashFromConfig(pw), pw);
    }
  });

  it('is a 256-bit hex value that differs for different passwords and never contains the password', async () => {
    const a = await lockHash('tajne-heslo');
    assert.match(a, /^[0-9a-f]{64}$/);
    assert.notEqual(a, await lockHash('tajne-hesl'));
    assert.ok(!a.includes('tajne'));
  });

  it('sets no hash without a password, and keeps the other extra values', () => {
    assert.equal(hashFromConfig(undefined), undefined);
    assert.equal(hashFromConfig(''), undefined);
    const cfg = appConfig({ config: { name: 'x', slug: 'x', extra: { keep: 1 } } } as never);
    assert.equal((cfg.extra as { keep: number }).keep, 1);
  });

  it('opens only when what the browser remembers equals the built-in hash, and never when none was built in', () => {
    assert.equal(isUnlocked('abc', 'abc'), true);
    assert.equal(isUnlocked('abd', 'abc'), false);
    assert.equal(isUnlocked(null, 'abc'), false);
    assert.equal(isUnlocked('', ''), false);
    assert.equal(isUnlocked(undefined, undefined), false);
    assert.equal(isUnlocked('abc', undefined), false);
  });
});
