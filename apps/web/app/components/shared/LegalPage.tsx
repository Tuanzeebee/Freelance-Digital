import type { Metadata } from 'next';
import { LogoSVG } from './LogoSVG';
import { LEGAL_VERSION, legalInfo, legalPage, legalReady, type LegalPageContent } from '@/lib/legal';

export function legalMetadata(slug: LegalPageContent['slug']): Metadata {
  const page = legalPage(slug);
  return {
    title: `${page.title} | Prova`,
    description: page.description,
    alternates: { canonical: `/${slug}` },
  };
}

// Static and link-free on purpose: this page also opens from the Play build.
export function LegalPage({ slug }: { slug: LegalPageContent['slug'] }) {
  const page = legalPage(slug);
  const info = legalInfo();
  return (
    <div className="min-h-[100dvh] bg-bg-primary text-text-primary font-sans">
      <header className="border-b border-border-primary">
        <div className="max-w-[720px] mx-auto px-6 py-4 flex items-center gap-2.5">
          <LogoSVG className="w-7 h-7" />
          <span className="text-xl font-extrabold tracking-tight">Prova</span>
        </div>
      </header>
      <main className="max-w-[720px] mx-auto px-6 py-10">
        <h1 className="text-3xl font-extrabold tracking-tight">{page.title}</h1>
        <p className="mt-2 text-sm text-text-secondary">Phiên bản {LEGAL_VERSION}</p>
        <p className="mt-5 leading-7 text-text-secondary">{page.description}</p>
        {page.sections.map((section) => (
          <section key={section.heading} className="mt-9">
            <h2 className="text-lg font-bold">{section.heading}</h2>
            {section.body?.map((text) => (
              <p key={text} className="mt-2 leading-7">{text}</p>
            ))}
            {section.items && (
              <ul className="mt-2 list-disc pl-5 space-y-1.5 leading-7">
                {section.items.map((item) => <li key={item}>{item}</li>)}
              </ul>
            )}
          </section>
        ))}
        <section className="mt-9 border-t border-border-primary pt-6">
          <h2 className="text-lg font-bold">Liên hệ</h2>
          {legalReady(info) ? (
            <address className="mt-2 not-italic leading-7">
              {info.entity}<br />
              {info.address}<br />
              {info.email}
            </address>
          ) : (
            <p className="mt-2 leading-7">Thông tin bên vận hành đang được cập nhật.</p>
          )}
        </section>
      </main>
    </div>
  );
}
