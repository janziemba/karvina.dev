import type { MetadataRoute } from 'next';
import { LOGIN_PATH, PASSWORD_PATHS, gateIsOff } from '@/lib/siteGate';

/**
 * Everything may be crawled except the pages behind the password and the login. Read when the site is built: switching
 * `DISABLE_PASSWORD_GATE` needs a new deployment.
 */
export default function robots(): MetadataRoute.Robots {
  return gateIsOff()
    ? { rules: { userAgent: '*', allow: '/' } }
    : { rules: { userAgent: '*', allow: '/', disallow: [...PASSWORD_PATHS, LOGIN_PATH] } };
}
