import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { LogoSVG } from '../components/shared/LogoSVG';
import { SEO_PAGES, seoPage } from '@/lib/seo-pages';
import { SITE_URL } from '@/lib/site';

// Public SEO pages (ADR-043): static HTML, no client JS of their own.
export const dynamicParams = false;
export const generateStaticParams = () => SEO_PAGES.map(({ slug }) => ({ slug }));

export function generateMetadata({ params }: { params: { slug: string } }): Metadata {
  const page = seoPage(params.slug);
  if (!page) return {};
  const url = `/${page.slug}`;
  return {
    title: page.title,
    description: page.description,
    alternates: { canonical: url },
    openGraph: { type: 'website', siteName: 'Prova', locale: 'vi_VN', url, title: page.title, description: page.description },
  };
}

// JSON-LD is our own static content, but escape "<" so no string can close the script tag.
const jsonLd = (data: object) => JSON.stringify(data).replace(/</g, '\\u003c');

export default function SeoPage({ params }: { params: { slug: string } }) {
  const page = seoPage(params.slug);
  if (!page) notFound();

  const schema = [
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Prova', item: SITE_URL },
        { '@type': 'ListItem', position: 2, name: page.label, item: `${SITE_URL}/${page.slug}` },
      ],
    },
    ...(page.faqs?.length
      ? [{
          '@context': 'https://schema.org',
          '@type': 'FAQPage',
          mainEntity: page.faqs.map(({ q, a }) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
        }]
      : []),
  ];

  return (
    <div className="min-h-[100dvh] bg-bg-primary text-text-primary font-sans flex flex-col">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(schema) }} />

      <header className="border-b border-border-primary">
        <div className="max-w-[1100px] mx-auto px-6 py-4 flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2.5">
            <LogoSVG className="w-7 h-7" />
            <span className="text-xl font-extrabold tracking-tight">Prova</span>
          </Link>
          <div className="flex items-center gap-2">
            <Link href="/?v=login" className="px-4 py-2 rounded-xl text-sm font-bold hover:bg-bg-secondary">Đăng nhập</Link>
            <Link href={page.cta.href} className="px-4 py-2 rounded-xl text-sm font-bold bg-brand-cobalt text-white hover:bg-[#0042D0]">Bắt đầu</Link>
          </div>
        </div>
        <nav aria-label="Chủ đề" className="max-w-[1100px] mx-auto px-6 pb-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-text-muted">
          {SEO_PAGES.map((p) => (
            <Link key={p.slug} href={`/${p.slug}`} aria-current={p.slug === page.slug ? 'page' : undefined}
              className={p.slug === page.slug ? 'text-brand-cobalt font-bold' : 'hover:text-text-primary'}>
              {p.label}
            </Link>
          ))}
        </nav>
      </header>

      <main className="flex-1 max-w-[760px] w-full mx-auto px-6 py-12">
        <nav aria-label="Breadcrumb" className="text-xs text-text-muted mb-6">
          <Link href="/" className="hover:text-text-primary">Prova</Link> <span aria-hidden>›</span> {page.label}
        </nav>
        <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight leading-tight">{page.h1}</h1>
        <p className="mt-5 text-lg text-text-muted leading-relaxed">{page.intro}</p>

        {page.sections.map((s) => (
          <section key={s.heading} className="mt-10">
            <h2 className="text-xl font-extrabold tracking-tight">{s.heading}</h2>
            {s.body && <p className="mt-3 text-text-muted leading-relaxed">{s.body}</p>}
            {s.items && (
              <ul className="mt-3 space-y-2 list-disc pl-5 text-text-muted leading-relaxed">
                {s.items.map((it) => <li key={it}>{it}</li>)}
              </ul>
            )}
          </section>
        ))}

        {page.faqs && page.faqs.length > 0 && (
          <section className="mt-10">
            {page.sections.length > 0 && <h2 className="text-xl font-extrabold tracking-tight">Câu hỏi thường gặp</h2>}
            <dl className="mt-3 space-y-5">
              {page.faqs.map(({ q, a }) => (
                <div key={q}>
                  <dt className="font-bold">{q}</dt>
                  <dd className="mt-1 text-text-muted leading-relaxed">{a}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}

        <Link href={page.cta.href}
          className="mt-12 inline-flex px-6 py-3.5 rounded-2xl bg-brand-cobalt text-white font-bold text-sm shadow-md shadow-[#0052FF]/10 hover:bg-[#0042D0]">
          {page.cta.label}
        </Link>
      </main>

      <footer className="bg-[#0A2540] text-[#F0F4F8]/60 text-xs py-8">
        <div className="max-w-[1100px] mx-auto px-6 flex flex-wrap gap-x-6 gap-y-2 justify-between">
          <span>© {new Date().getFullYear()} Prova</span>
          <span>Nền tảng freelance & giao dịch tài sản số tại Việt Nam</span>
        </div>
      </footer>
    </div>
  );
}
