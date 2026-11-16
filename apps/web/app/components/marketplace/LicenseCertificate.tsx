'use client';
// Printable license certificate (ADR-050 D5, D7). Asset-service only knows
// account ids, so the parties' names come from the viewer's own session; the
// other side is named by account id. Printing hides the rest of the page.
import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Printer, X } from 'lucide-react';

import type { IssuedLicense } from '@/lib/assets';
import { formatDate } from '@/lib/format';
import { slotLabel, termsClauses, tierName, verifyHref } from '@/lib/licenses';
import { useSession } from '@/lib/session';

import { t, type Lang } from './ui';

const PRINT_CSS = `@media print {
  body > *:not(.prova-cert) { display: none !important; }
  .prova-cert { position: static !important; background: #fff !important; padding: 0 !important; overflow: visible !important; }
  .prova-cert .no-print { display: none !important; }
  .prova-cert article { box-shadow: none !important; border: 0 !important; }
}`;

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[150px_1fr] gap-3 py-1.5 border-b border-slate-100 text-[13px]">
      <dt className="text-slate-500">{k}</dt>
      <dd className="text-[#0A2540] break-words">{v}</dd>
    </div>
  );
}

export function LicenseCertificate({ lang, license: l, onClose }: { lang: Lang; license: IssuedLicense; onClose: () => void }) {
  const session = useSession();
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);

  const me = session ? `${session.displayName}${session.email ? ` <${session.email}>` : ''}` : '';
  const party = (id: string) => (session?.accountId === id && me ? `${me} · ${id}` : `${t(lang, 'Tài khoản Prova', 'Prova account')} ${id}`);
  const priorOnProva = Object.entries(l.prior_on_prova ?? {}).filter(([, n]) => n > 0);
  const url = typeof window !== 'undefined' ? window.location.origin + verifyHref(l.code) : verifyHref(l.code);

  return createPortal(
    <div className="prova-cert fixed inset-0 z-[120] bg-slate-900/60 overflow-y-auto p-4 sm:p-8" role="dialog" aria-modal="true" aria-label={t(lang, 'Chứng nhận giấy phép', 'License certificate')}>
      <style>{PRINT_CSS}</style>
      <div className="no-print max-w-3xl mx-auto flex justify-end gap-2 mb-3">
        <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-brand-cobalt text-white text-sm font-semibold cursor-pointer">
          <Printer className="w-4 h-4" aria-hidden /> {t(lang, 'In / Lưu PDF', 'Print / Save PDF')}
        </button>
        <button type="button" onClick={onClose} aria-label={t(lang, 'Đóng', 'Close')} className="w-10 h-10 grid place-items-center rounded-xl bg-white text-slate-700 cursor-pointer">
          <X className="w-4 h-4" aria-hidden />
        </button>
      </div>
      <article className="max-w-3xl mx-auto bg-white text-[#0A2540] rounded-2xl shadow-xl p-8 sm:p-10 space-y-6">
        <header className="flex items-start justify-between gap-4 border-b-2 border-[#0A2540] pb-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-brand-cobalt">Prova</p>
            <h1 className="text-2xl font-extrabold mt-1">{t(lang, 'Chứng nhận giấy phép sử dụng', 'License certificate')}</h1>
            <p className="text-sm text-slate-500 mt-1">
              {tierName(lang, l.tier)}{l.exclusive ? ` · ${slotLabel(lang, 1)}` : l.slots ? ` · ${l.slots} ${t(lang, 'suất', 'slots')}` : ''}
            </p>
          </div>
          <div className="text-right">
            <p className="text-[11px] text-slate-500">{t(lang, 'Mã giấy phép', 'License ID')}</p>
            <p className="font-mono text-lg font-bold">{l.code}</p>
            {l.revoked_at && <p className="text-xs font-bold text-rose-600">{t(lang, 'ĐÃ THU HỒI', 'REVOKED')} {formatDate(l.revoked_at, lang)}</p>}
          </div>
        </header>

        <dl>
          <Row k={t(lang, 'Bên cấp phép', 'Licensor')} v={party(l.seller_id)} />
          <Row k={t(lang, 'Bên nhận phép', 'Licensee')} v={party(l.buyer_id)} />
          <Row k={t(lang, 'Tài sản', 'Asset')} v={`${l.asset_title} · v${l.asset_version}`} />
          {l.content_hash && <Row k={t(lang, 'Mã băm nội dung', 'Content hash')} v={<span className="font-mono text-[11px]">{l.content_hash}</span>} />}
          {l.project_name && <Row k={t(lang, 'Dự án', 'Project')} v={l.project_name} />}
          <Row k={t(lang, 'Ngày cấp', 'Issued')} v={formatDate(l.issued_at, lang)} />
          <Row k={t(lang, 'Đơn hàng', 'Order')} v={<span className="font-mono text-[11px]">{l.order_id}</span>} />
          <Row k={t(lang, 'Điều khoản', 'Terms')} v={`${t(lang, 'Phiên bản', 'Version')} ${l.terms_version ?? '—'}${l.terms_accepted_at ? ` · ${t(lang, 'chấp nhận', 'accepted')} ${formatDate(l.terms_accepted_at, lang)}` : ''}`} />
          {l.attribution_required && <Row k={t(lang, 'Ghi nguồn', 'Attribution')} v={`${l.asset_title} — ${t(lang, 'cấp phép qua Prova', 'licensed via Prova')} (${l.code})`} />}
          {l.onchain_asset_id && <Row k={t(lang, 'Bản ghi on-chain', 'On-chain record')} v={<span className="font-mono text-[11px]">#{l.onchain_asset_id}{l.tx_hash ? ` · ${l.tx_hash}` : ''}</span>} />}
        </dl>

        {l.exclusive && (
          <section className="rounded-xl border border-amber-400/50 bg-amber-50 p-4 text-[13px] leading-relaxed space-y-1">
            <p className="font-bold">{t(lang, 'Độc quyền kể từ ngày cấp', 'Exclusive from the issue date')}</p>
            <p>{t(lang, 'Giấy phép độc quyền không áp dụng ngược cho giấy phép đã cấp trước ngày cấp.', 'It does not affect licenses granted before the issue date.')}</p>
            <p>
              {t(lang, 'Đã cấp trước trên Prova: ', 'Granted before on Prova: ')}
              {priorOnProva.length ? priorOnProva.map(([tier, n]) => `${n} ${tierName(lang, tier as IssuedLicense['tier'])}`).join(', ') : t(lang, 'không có', 'none')}
            </p>
            <p>
              {t(lang, 'Người bán khai báo ngoài Prova: ', 'Seller’s declaration outside Prova: ')}
              {l.prior_declared === 'some' ? l.prior_note : l.prior_declared === 'none' ? t(lang, 'chưa từng cấp', 'none granted') : t(lang, 'không có khai báo', 'not declared')}
            </p>
          </section>
        )}

        <section>
          <h2 className="text-sm font-bold mb-2">{t(lang, 'Điều khoản', 'Terms')}</h2>
          <ol className="list-decimal pl-5 space-y-2 text-[12px] leading-relaxed text-slate-700">
            {termsClauses(lang, l.tier).map((c) => <li key={c.title}><strong>{c.title}. </strong>{c.body}</li>)}
          </ol>
        </section>

        <footer className="border-t border-slate-200 pt-4 text-[11px] leading-relaxed text-slate-500 space-y-1">
          <p>{t(lang, 'Xác minh tại', 'Verify at')} <span className="font-mono text-[#0A2540]">{url}</span></p>
          <p>{t(lang,
            'Bản ghi NFT/blockchain chỉ là bằng chứng kỹ thuật về giao dịch, không xác lập hay chứng nhận quyền tác giả. Prova là sàn trung gian, không phải một bên của giấy phép.',
            'The NFT/on-chain record is technical evidence of the sale; it neither creates nor certifies authorship. Prova is the marketplace, not a party to the license.')}</p>
        </footer>
      </article>
    </div>,
    document.body,
  );
}
