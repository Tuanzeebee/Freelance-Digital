'use client';
// Outside ClientLayout: the OAuth consent step for MCP apps (ADR-060).
import dynamic from 'next/dynamic';

// It reads the request id from the URL and the session from the refresh cookie (browser only).
const ConnectAuthorizeView = dynamic(() => import('../../components/connect/ConnectAuthorizeView'), { ssr: false });

export default function ConnectAuthorizePage() {
  return <ConnectAuthorizeView />;
}
