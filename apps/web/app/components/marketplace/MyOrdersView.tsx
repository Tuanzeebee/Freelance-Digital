'use client';
// "Đơn hàng của tôi": the buyer's purchases and the seller's sales, straight
// from escrow-service (GET /me/orders). Paying, confirming and disputing live
// on the asset page's checkout panel — a row opens it.
import React, { useState } from 'react';
import Link from 'next/link';
import { BadgeCheck, ChevronDown, ChevronRight, FileText, MessageSquare, QrCode, Receipt, ShieldCheck, Wallet } from 'lucide-react';

import { useMyLicenses, type IssuedLicense } from '@/lib/assets';
import { formatAVAX, formatDate, formatVND } from '@/lib/format';
import { tierName, verifyHref } from '@/lib/licenses';
import { orderStatusLabel, useMyOrders } from '@/lib/orders';
import { useOpenChatAbout } from '../workspace/chat/useOpenChatAbout';
import SandboxBanner from '../shared/SandboxBanner';
import { LicenseCertificate } from './LicenseCertificate';
import OrderEscrowDetail from './OrderEscrowDetail';

import { Chip, CopyValue, EmptyState, ErrorBox, Lang, PageHeader, Segmented, Shimmer, card, heading, t } from './ui';

export default function MyOrdersView({ lang, onOpenAsset, onOpenCase }: {
  lang: Lang; onOpenAsset: (assetId: string) => void; onOpenCase?: (caseNo: string) => void;
}) {
  const [role, setRole] = useState<'buyer' | 'seller'>('buyer');
  const [open, setOpen] = useState<string>();
  const q = useMyOrders(role);
  const licenses = useMyLicenses(role);
  const [cert, setCert] = useState<IssuedLicense | null>(null);
  const chat = useOpenChatAbout();

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-16">
      <PageHeader
        kicker={t(lang, 'Giao dịch bảo chứng', 'Escrow')}
        title={t(lang, 'Đơn hàng của tôi', 'My orders')}
        subtitle={t(lang, 'Tiền được giữ trung gian đến khi người mua xác nhận hoặc hết hạn khiếu nại.', 'Funds are held in escrow until the buyer confirms or the claim window ends.')}
      />
      <SandboxBanner lang={lang} />
      <Segmented
        id="my-orders-role"
        ariaLabel={t(lang, 'Vai trò', 'Role')}
        value={role}
        onChange={setRole}
        options={[
          { value: 'buyer', label: t(lang, 'Đã mua', 'Purchases') },
          { value: 'seller', label: t(lang, 'Đã bán', 'Sales') },
        ]}
      />

      {chat.failed && <p role="alert" className="text-xs text-rose-600">{t(lang, 'Không mở được cuộc trò chuyện. Vui lòng thử lại.', 'Could not open the chat. Please try again.')}</p>}
      {q.isLoading ? (
        <div className="space-y-2">{[0, 1, 2].map((i) => <Shimmer key={i} className="h-16" />)}</div>
      ) : q.error ? (
        <ErrorBox lang={lang} error={q.error} onRetry={() => q.refetch()} />
      ) : !q.data?.length ? (
        <EmptyState
          icon={Receipt}
          title={role === 'buyer' ? t(lang, 'Chưa có đơn mua nào', 'No purchases yet') : t(lang, 'Chưa có đơn bán nào', 'No sales yet')}
          body={t(lang, 'Đơn hàng xuất hiện ở đây ngay khi được tạo.', 'Orders show up here as soon as they are created.')}
        />
      ) : (
        <ul className={`${card} divide-y divide-slate-100 dark:divide-white/[0.06] overflow-hidden`}>
          {q.data.map(({ order: o, asset_title }) => {
            const s = orderStatusLabel(lang, o.status);
            const Rail = o.payment_rail === 'FIAT_QR' ? QrCode : Wallet;
            return (
              <li key={o.order_id}>
                <div className="flex items-stretch">
                <button
                  type="button"
                  onClick={() => onOpenAsset(o.asset_id)}
                  className="flex-1 min-w-0 grid grid-cols-[auto_1fr_auto_auto] items-center gap-4 px-5 py-4 text-left hover:bg-slate-50 dark:hover:bg-white/[0.02] cursor-pointer"
                >
                  <Rail className="w-5 h-5 text-slate-400" strokeWidth={1.75} aria-label={o.payment_rail} />
                  <span className="min-w-0">
                    <span className={`block truncate text-[14px] font-semibold ${heading}`}>{asset_title || o.asset_id}</span>
                    <span className="block text-xs text-slate-500">
                      <span className="font-mono">{o.order_code}</span> · {formatDate(o.created_at, lang)}
                    </span>
                  </span>
                  <span className="text-right">
                    <span className={`block text-[13px] font-semibold tabular-nums ${heading}`}>
                      {o.currency === 'VND' ? formatVND(o.amount_vnd) : formatAVAX(o.amount_wei)}
                    </span>
                    <Chip tone={s.tone}>{s.text}</Chip>
                  </span>
                  <ChevronRight className="w-4 h-4 text-slate-300" strokeWidth={2} />
                </button>
                {/* the order is the chat topic: the other side knows which sale this is about (ADR-034) */}
                <button
                  type="button"
                  disabled={chat.opening}
                  onClick={() => chat.open({ kind: 'order', id: o.order_id })}
                  aria-label={role === 'buyer' ? t(lang, 'Nhắn người bán về đơn này', 'Message the seller about this order') : t(lang, 'Nhắn người mua về đơn này', 'Message the buyer about this order')}
                  title={role === 'buyer' ? t(lang, 'Nhắn người bán', 'Message seller') : t(lang, 'Nhắn người mua', 'Message buyer')}
                  className="px-4 border-l border-slate-100 dark:border-white/[0.06] text-slate-400 hover:text-[#0052FF] hover:bg-slate-50 dark:hover:bg-white/[0.02] cursor-pointer disabled:opacity-50"
                >
                  <MessageSquare className="w-4 h-4" strokeWidth={2} />
                </button>
                <button
                  type="button"
                  aria-expanded={open === o.order_id}
                  onClick={() => setOpen(open === o.order_id ? undefined : o.order_id)}
                  aria-label={t(lang, 'Chi tiết bảo chứng', 'Escrow details')}
                  title={t(lang, 'Chi tiết bảo chứng', 'Escrow details')}
                  className="px-4 border-l border-slate-100 dark:border-white/[0.06] text-slate-400 hover:text-[#0052FF] hover:bg-slate-50 dark:hover:bg-white/[0.02] cursor-pointer inline-flex items-center gap-1"
                >
                  <ShieldCheck className="w-4 h-4" strokeWidth={2} />
                  <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open === o.order_id ? 'rotate-180' : ''}`} strokeWidth={2} />
                </button>
                </div>
                <LicenseStrip lang={lang} license={licenses.data?.find((l) => l.order_id === o.order_id)} onCertificate={setCert} />
                {open === o.order_id && <OrderEscrowDetail lang={lang} orderId={o.order_id} role={role} onOpenCase={onOpenCase} />}
              </li>
            );
          })}
        </ul>
      )}
      {cert && <LicenseCertificate lang={lang} license={cert} onClose={() => setCert(null)} />}
    </div>
  );
}

/** The license an order granted (ADR-050): code, public check, printable certificate. */
function LicenseStrip({ lang, license: l, onCertificate }: { lang: Lang; license?: IssuedLicense; onCertificate: (l: IssuedLicense) => void }) {
  if (!l) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 pb-3 -mt-1 text-xs">
      <span className={`inline-flex items-center gap-1.5 font-semibold ${l.revoked_at ? 'text-slate-400 line-through' : 'text-emerald-700 dark:text-emerald-400'}`}>
        <BadgeCheck className="w-3.5 h-3.5" aria-hidden /> {tierName(lang, l.tier)}
        {l.project_name && <span className="font-normal text-slate-500 no-underline">· {l.project_name}</span>}
      </span>
      <CopyValue lang={lang} value={l.code} />
      <Link href={verifyHref(l.code)} target="_blank" className="font-semibold text-brand-cobalt hover:underline">{t(lang, 'Trang xác minh', 'Verify page')}</Link>
      <button type="button" onClick={() => onCertificate(l)} className="inline-flex items-center gap-1 font-semibold text-brand-cobalt hover:underline cursor-pointer">
        <FileText className="w-3.5 h-3.5" aria-hidden /> {t(lang, 'Chứng nhận', 'Certificate')}
      </button>
    </div>
  );
}
