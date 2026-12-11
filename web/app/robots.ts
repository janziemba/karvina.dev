import type { MetadataRoute } from 'next';
import { siteIsPublic } from '@/lib/siteGate';

/** Read when the site is built: switching `SITE_ACCESS` needs a new deployment. */
export default function robots(): MetadataRoute.Robots {
  return siteIsPublic() ? { rules: { userAgent: '*', allow: '/' } } : { rules: { userAgent: '*', disallow: '/' } };
}
