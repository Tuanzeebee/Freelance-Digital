import type { Metadata } from 'next';
import { Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';
import Providers from './providers';
import { SITE_URL } from '@/lib/site';

// Nguồn font duy nhất của app (self-host qua next/font, không load CDN trong CSS).
// Toàn app dùng Plus Jakarta Sans (heading + body, hỗ trợ Vietnamese, max 800
// → chỉ dùng tới font-extrabold, KHÔNG dùng font-extrabold để tránh faux-bold).
// JetBrains Mono cho code/mono, hỗ trợ Vietnamese.
const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['vietnamese', 'latin', 'latin-ext'],
  variable: '--font-body',
  weight: ['300', '400', '500', '600', '700', '800'],
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['vietnamese', 'latin', 'latin-ext'],
  variable: '--font-jetbrains-mono',
  weight: ['400', '500', '600', '700'],
  display: 'swap',
  // Mono only shows on hashes and codes inside the workspace, never above the fold: don't compete with the hero.
  preload: false,
});

const title = 'Prova – Thuê freelancer Việt Nam & mua bán tài sản số';
const description =
  'Nền tảng freelance Việt Nam: đăng job miễn phí, AI ghép freelancer lập trình, thiết kế, marketing; tiền ký quỹ qua VietQR đến khi nghiệm thu; mua bán source code có bằng chứng sở hữu trên blockchain.';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  // SEO pages (app/[slug]) set their own title; the template adds the brand.
  title: { default: title, template: '%s | Prova' },
  description,
  applicationName: 'Prova',
  openGraph: { type: 'website', siteName: 'Prova', locale: 'vi_VN', url: '/', title, description },
  twitter: { card: 'summary', title, description },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="vi"
      suppressHydrationWarning
      className={`${plusJakartaSans.variable} ${jetbrainsMono.variable}`}
    >
      <head>
        <meta name="referrer" content="no-referrer" />
      </head>
      <body>
        {/* Set .dark trên <html> trước first paint để tránh FOUC.
            Mirror logic với ClientLayout: saved === 'dark' thì dark,
            ngược lại giữ light (mặc định hiện tại của app). */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem('theme');if(t==='dark'){document.documentElement.classList.add('dark');}}catch(e){}})();`,
          }}
        />
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}

