import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'FDASmart - Decentralized Freelance Digital Assets',
  description: 'Smart Contract, AI Matching and NFT Ownership platform for decentralized freelance digital assets.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="vi">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&family=Plus+Jakarta+Sans:wght@700;800&family=Space+Grotesk:wght@500;700&family=JetBrains+Mono:wght@500;700&display=swap" rel="stylesheet" />
        <meta name="referrer" content="no-referrer" />
      </head>
      <body>
        {children}
      </body>
    </html>
  );
}
