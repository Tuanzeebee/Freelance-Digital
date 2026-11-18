'use client';
import dynamic from 'next/dynamic';

// The view reads the URL fragment and localStorage, which only exist in the browser.
const SandboxBankView = dynamic(() => import('./SandboxBankView'), { ssr: false });

export default function SandboxBankClient({ id }: { id: string }) {
  return <SandboxBankView id={id} />;
}
