'use client';

// Public ownership check for one Asset (ADR-063 D4): /verify?asset=<uuid>, signed in or not.
// The platform record comes from GET /assets/:id/ownership; the answer that counts is
// AssetRegistry.verifyOwnership() read by this browser from Avalanche Fuji (OwnershipCard).
import React, { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, SearchCheck } from 'lucide-react';

import { OwnershipCard } from '../marketplace/VerifyNFTOwnershipView';
import EvidenceSection from './EvidenceSection';

type Lang = 'VN' | 'EN';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const field = 'w-full h-10 px-3 rounded-xl bg-bg-card border border-border-primary text-sm text-text-primary focus:outline-none focus:border-brand-cobalt focus:ring-4 focus:ring-brand-cobalt/10';

export default function AssetVerifyView() {
  // Rendered only in the browser (next/dynamic, ssr: false), so reading these at mount is safe.
  const [lang] = useState<Lang>(() => (localStorage.getItem('lang') === 'EN' ? 'EN' : 'VN'));
  const tr = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const [draft, setDraft] = useState(() => new URLSearchParams(window.location.search).get('asset')?.trim() ?? '');
  const [id, setId] = useState(draft);
  const valid = UUID_RE.test(id);

  function check(e: React.FormEvent) {
    e.preventDefault();
    const next = draft.trim();
    setId(next);
    window.history.replaceState(null, '', `/verify?asset=${encodeURIComponent(next)}`);
  }

  return (
    <main className="min-h-[100dvh] bg-bg-secondary text-left">
      <div className="max-w-3xl mx-auto px-4 py-10 md:py-16 space-y-6">
        <Link href="/" className="inline-flex items-center gap-1.5 text-xs font-bold text-text-muted hover:text-text-primary"><ArrowLeft className="w-3.5 h-3.5" aria-hidden />Prova</Link>
        <header className="space-y-2">
          <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight text-text-primary">{tr('Đối chiếu bản ghi sở hữu tài sản', 'Check an asset’s ownership record')}</h1>
          <p className="text-sm text-text-muted max-w-[62ch] leading-relaxed">{tr('Trình duyệt của bạn tự đọc hợp đồng AssetRegistry trên Avalanche và so với bản ghi của Prova. Nếu hai bên lệch nhau, kết quả trên chain là đúng. Bên dưới, trình duyệt cũng kiểm biên nhận ký số của các lần kiểm gói và so được gói bạn đã tải về.', 'Your browser reads the AssetRegistry contract on Avalanche itself and compares it with Prova\'s record. If they differ, the chain is right. Below, it also checks the signed receipts of each bundle check and can compare a bundle you downloaded.')}</p>
          <p className="text-[12px] font-semibold text-text-muted">Avalanche Fuji · Testnet</p>
        </header>

        <form className="bg-bg-card border border-border-primary rounded-2xl p-5 space-y-2" onSubmit={check}>
          <label htmlFor="asset-id" className="text-[13px] font-semibold text-text-primary">{tr('Mã tài sản', 'Asset ID')}</label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input id="asset-id" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="2930e79a-c925-4db9-9e44-d8e7951bf181"
              aria-invalid={!!id && !valid} aria-describedby="asset-id-hint" className={`${field} font-mono`} />
            <button type="submit" disabled={!draft.trim()} className="h-10 px-5 shrink-0 rounded-xl bg-brand-cobalt text-white text-[13px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer hover:brightness-110 active:scale-[0.98] disabled:opacity-60">
              <SearchCheck className="w-4 h-4" aria-hidden />{tr('Kiểm chứng', 'Verify')}
            </button>
          </div>
          <p id="asset-id-hint" role={id && !valid ? 'alert' : undefined} className={`text-[12px] ${id && !valid ? 'text-rose-600 dark:text-rose-400 font-medium' : 'text-text-muted'}`}>
            {id && !valid ? tr('Mã tài sản phải là UUID hợp lệ.', 'The asset ID must be a valid UUID.') : tr('Mã UUID nằm ở trang chi tiết tài sản.', 'The UUID is on the asset details page.')}
          </p>
        </form>

        {valid && <OwnershipCard key={id} lang={lang} assetId={id} publicLink={false} />}
        {valid && <EvidenceSection key={`evidence-${id}`} lang={lang} assetId={id} />}
      </div>
    </main>
  );
}
