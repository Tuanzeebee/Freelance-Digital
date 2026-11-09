import type { Metadata } from 'next';
import ClientLayout from './components/shared/ClientLayout';

// Every ?v= screen and the workspace domain serve this same HTML; point them all at the landing.
export const metadata: Metadata = { alternates: { canonical: '/' } };

export const dynamic = 'force-static';
export const revalidate = false;

export default function Home() {
  return <ClientLayout />;
}
