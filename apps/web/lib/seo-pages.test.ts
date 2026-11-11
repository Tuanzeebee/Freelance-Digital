import { describe, expect, it } from 'vitest';
import { SEO_PAGES } from './seo-pages';
import sitemap from '@/app/sitemap';

describe('SEO pages', () => {
  it('have unique slugs, titles and descriptions that fit search snippets', () => {
    for (const key of ['slug', 'title', 'description', 'label'] as const) {
      expect(new Set(SEO_PAGES.map((p) => p[key])).size).toBe(SEO_PAGES.length);
    }
    for (const p of SEO_PAGES) {
      expect(p.slug).toMatch(/^[a-z0-9-]+$/);
      expect(p.description.length).toBeLessThanOrEqual(170);
      expect(`${p.title} | Prova`.length).toBeLessThanOrEqual(70);
    }
  });

  it('are all listed in the sitemap', () => {
    const urls = sitemap().map((e) => new URL(e.url).pathname);
    for (const p of SEO_PAGES) expect(urls).toContain(`/${p.slug}`);
  });
});
