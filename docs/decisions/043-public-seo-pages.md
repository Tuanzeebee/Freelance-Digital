# ADR-043: Public SEO pages next to the SPA

- Status: Proposed
- Date: 2026-11-11

## Context

The web app is a SPA on `/`: every screen is `?v=` state, and `/` is the only indexable URL
(canonical `/`, PR #80). Google can only rank and show sitelinks (the indented links under the top
result) for distinct URLs with their own content and internal links. An external SEO audit listed
searches Prova does not rank for: "thuê freelancer việt nam", "nền tảng freelance uy tín việt nam",
"mua bán source code việt nam".

## Decision

- `app/[slug]/page.tsx` renders a fixed set of public pages from `lib/seo-pages.ts`
  (`dynamicParams = false`, SSG). They are server components with no client JS of their own.
  This is the exception to "only add an App Router route when a URL is really needed": search
  engines need it.
- Pages: `/thue-freelancer`, `/viec-freelance`, `/mua-ban-source-code`, `/thanh-toan-ky-quy`,
  `/cau-hoi-thuong-gap`, `/gioi-thieu`. Each has its own title, description, canonical, one `h1`,
  BreadcrumbList JSON-LD, and FAQPage JSON-LD when it has questions.
- The copy is Vietnamese only, because the target searches are Vietnamese. It must stay true to
  the product: beta, VietQR as the only real payment rail (ADR-011), testnet hashes. No invented
  user counts, fees or reviews.
- The landing footer links to every page with plain `<a href>`, and the sitemap lists them.
  The home page carries WebSite + Organization JSON-LD so results show the site name "Prova".
- The root title uses the template `%s | Prova`.

## Consequences

- Sitelinks are chosen by Google; this makes them possible, it does not guarantee them. They
  usually appear only for brand searches once the site has some authority.
- Adding a page = one entry in `SEO_PAGES`; `lib/seo-pages.test.ts` checks unique titles and
  descriptions, snippet lengths and sitemap coverage.
- Ranking for competitive keywords also needs off-site work (backlinks, Google Search Console,
  regular content), which is outside the code.
