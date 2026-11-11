import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/site';
import { SEO_PAGES } from '@/lib/seo-pages';

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: SITE_URL, changeFrequency: 'weekly', priority: 1 },
    ...SEO_PAGES.map(({ slug }) => ({ url: `${SITE_URL}/${slug}`, changeFrequency: 'monthly' as const, priority: 0.8 })),
  ];
}
