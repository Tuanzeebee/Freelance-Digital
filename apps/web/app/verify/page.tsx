'use client';
// Public, outside ClientLayout, signed in or not:
// ?code=PRV-… checks a license (ADR-050); ?order= / ?case= checks a history against the chain.
import dynamic from 'next/dynamic';

// Reads the query and localStorage, which only exist in the browser.
const VerifyView = dynamic(
  () => (new URLSearchParams(window.location.search).has('code')
    ? import('../components/shared/LicenseVerifyView')
    : import('../components/shared/VerifyProofView')),
  { ssr: false },
);

export default function VerifyPage() {
  return <VerifyView />;
}
