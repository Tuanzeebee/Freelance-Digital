'use client';

// Shown while a wallet extension is being installed (ADR-029), at sign-in and on the profile
// wallet tab. A page open before the install never sees the extension, so the way out is one
// same-tab reload to `reloadHref`, which brings the user back to the same chooser.
import React from 'react';
import { RefreshCw } from 'lucide-react';

import type { SupportedWallet } from '../../../lib/wallets';

interface WalletInstallGuideProps {
  wallet: SupportedWallet;
  /** This page with the wallet parameter (urlWithWallet). */
  reloadHref: string;
  lang: 'VN' | 'EN';
}

export default function WalletInstallGuide({ wallet, reloadHref, lang }: WalletInstallGuideProps) {
  const tr = (a: string, b: string) => (lang === 'VN' ? a : b);
  return <div role="status" className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950 text-xs space-y-2 text-text-primary">
    <p className="font-bold">{tr(`Đang chờ ${wallet.name}`, `Waiting for ${wallet.name}`)}</p>
    <ol className="list-decimal pl-5 space-y-1">
      <li>{tr(`Cài tiện ích ${wallet.name} ở tab vừa mở.`, `Install the ${wallet.name} extension in the tab that just opened.`)}</li>
      <li>{tr('Tạo ví mới hoặc nhập ví có sẵn, rồi mở khoá ví.', 'Create or import a wallet, then unlock it.')}</li>
      <li>{tr('Tải lại trang này để Prova nhận ví. Bạn sẽ quay về đúng bước này.', 'Reload this page so Prova can see the wallet. You come back to this step.')}</li>
    </ol>
    {/* A plain same-tab link: navigating to this URL is the reload. */}
    <a href={reloadHref} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border border-brand-cobalt/30 bg-brand-cobalt text-white hover:opacity-90">
      <RefreshCw className="w-3.5 h-3.5" />{tr('Tải lại trang để nhận ví', 'Reload to detect the wallet')}
    </a>
    <p className="text-text-muted">{tr(
      'Trình duyệt chỉ nạp tiện ích mới vào trang mở sau khi cài. Nếu ví tự xuất hiện ở danh sách trên thì không cần tải lại.',
      'Browsers inject a new extension only into pages opened after the install. If the wallet shows up in the list above, no reload is needed.',
    )}</p>
  </div>;
}
