import type { Metadata } from 'next';
import ClientLayout from './components/shared/ClientLayout';
import { SITE_URL } from '@/lib/site';

// Every ?v= screen and the workspace domain serve this same HTML; point them all at the landing.
export const metadata: Metadata = { alternates: { canonical: '/' } };

export const dynamic = 'force-static';
export const revalidate = false;

// Site name + logo for search results (ADR-043).
const schema = [
  { '@context': 'https://schema.org', '@type': 'WebSite', name: 'Prova', alternateName: 'Prova Space', url: SITE_URL, inLanguage: 'vi-VN' },
  { '@context': 'https://schema.org', '@type': 'Organization', name: 'Prova', url: SITE_URL, logo: `${SITE_URL}/prova-logo-cobalt.svg` },
];

export default function Home() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }} />
      <ClientLayout />
    </>
  );
}
