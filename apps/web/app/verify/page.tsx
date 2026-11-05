'use client';
// Public, outside ClientLayout: anyone with an order id or a case number can
// check its history against the chain, signed in or not.
import dynamic from 'next/dynamic';

// Reads ?order= / ?case= and localStorage, which only exist in the browser.
const VerifyProofView = dynamic(() => import('../components/shared/VerifyProofView'), { ssr: false });

export default function VerifyPage() {
  return <VerifyProofView />;
}
