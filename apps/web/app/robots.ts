import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/site';

export default function robots(): MetadataRoute.Robots {
  return {
    // Only the landing is public content; the rest are per-user or per-link screens.
    rules: { userAgent: '*', allow: '/', disallow: ['/api/', '/media/', '/oauth/', '/verify', '/kyc-selfie', '/reports/'] },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
