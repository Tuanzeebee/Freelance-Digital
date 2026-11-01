'use client';
// Outside ClientLayout: a phone opening this link has no session and needs none.
import dynamic from 'next/dynamic';

// It reads the token from the URL fragment, which only exists in the browser.
const KycHandoffView = dynamic(() => import('../components/auth/KycHandoffView'), { ssr: false });

export default function KycSelfiePage() {
  return <KycHandoffView />;
}
