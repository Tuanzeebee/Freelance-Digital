'use client';
// Public, outside ClientLayout, signed in or not:
// ?code=PRV-… checks a license (ADR-050); ?asset= checks an Asset's on-chain owner (ADR-063);
// ?order= / ?case= checks a history against the chain.
import dynamic from 'next/dynamic';

// Reads the query and localStorage, which only exist in the browser.
const VerifyView = dynamic(
  () => {
    const q = new URLSearchParams(window.location.search);
    if (q.has('code')) return import('../components/shared/LicenseVerifyView');
    if (q.has('asset')) return import('../components/shared/AssetVerifyView');
    return import('../components/shared/VerifyProofView');
  },
  { ssr: false },
);

export default function VerifyPage() {
  return <VerifyView />;
}
