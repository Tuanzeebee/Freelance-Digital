import type { Metadata } from 'next';

import SandboxBankClient from './SandboxBankClient';

export const metadata: Metadata = {
  title: 'Sandbox Bank',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

// Public, outside ClientLayout: opened from a QR on any phone, with no session.
export default function SandboxTopupPage({ params }: { params: { id: string } }) {
  return <SandboxBankClient id={params.id} />;
}
