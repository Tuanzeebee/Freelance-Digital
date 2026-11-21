'use client';
// Outside ClientLayout: confirm the Credit cost of an AI run an MCP app asked for (ADR-060).
import dynamic from 'next/dynamic';

// It reads the session from the refresh cookie (browser only).
const AiConfirmView = dynamic(() => import('../../../components/connect/AiConfirmView'), { ssr: false });

export default function AiConfirmPage({ params }: { params: { id: string } }) {
  return <AiConfirmView id={params.id} />;
}
