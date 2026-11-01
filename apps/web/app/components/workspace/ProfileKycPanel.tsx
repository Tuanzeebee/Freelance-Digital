'use client';
// Identity verification (ADR-033): the state of the account's submission, or the steps to make one.
import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { BadgeCheck, Clock, Lock, RefreshCw, ShieldAlert, ShieldCheck } from 'lucide-react';
import { errorMessage } from '../../../lib/api';
import { formatDay, formatDayTime } from '../../../lib/format';
import { ownKyc } from '../../../lib/kyc';
import { useSession } from '../../../lib/session';
import KycWizard from './KycWizard';

type Lang = 'VN' | 'EN';
type Text = Record<Lang, string>;

const REJECTIONS: Record<string, Text> = {
  blurry: { VN: 'Ảnh bị mờ hoặc không đọc được.', EN: 'A photo is blurry or unreadable.' },
  doc_expired: { VN: 'Giấy tờ đã hết hạn.', EN: 'The document has expired.' },
  doc_invalid: { VN: 'Giấy tờ không hợp lệ hoặc không đúng loại đã chọn.', EN: 'The document is invalid or not the type you chose.' },
  selfie_mismatch: { VN: 'Ảnh chân dung không khớp với giấy tờ.', EN: 'The selfie does not match the document.' },
  suspected_fake: { VN: 'Không thể xác thực giấy tờ này.', EN: 'This document could not be verified.' },
  doc_in_use: { VN: 'Giấy tờ này đã được dùng để xác minh một tài khoản khác, và mỗi người chỉ xác minh một tài khoản. Nếu đây là nhầm lẫn, hãy gửi lại bằng giấy tờ của chính bạn hoặc liên hệ hỗ trợ.', EN: 'This document already verified another account, and each person verifies one account only. If this is a mistake, send your own document or contact support.' },
  expired: { VN: 'Hồ sơ chưa được duyệt kịp nên ảnh đã bị xóa. Đây không phải lỗi của bạn.', EN: 'Nobody reviewed your submission in time, so the photos were deleted. This is not your fault.' },
};
export default function ProfileKycPanel({ lang }: { lang: Lang }) {
  const tr = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const account = useSession()?.accountId;
  const query = useQuery({ queryKey: ['profiles', 'kyc', account], queryFn: ownKyc, enabled: !!account, refetchInterval: 30000 });
  const sub = query.data;
  const card = 'bg-bg-card border border-border-primary rounded-3xl';
  const dateOf = (iso: string) => formatDayTime(iso).slice(0, 10);

  const header = <div className="flex items-center gap-3">
    <span className="w-10 h-10 rounded-xl bg-brand-cobalt/10 text-brand-cobalt flex items-center justify-center shrink-0"><ShieldCheck className="w-5 h-5" /></span>
    <div>
      <h2 className="text-base font-extrabold text-text-primary">{tr('Xác minh danh tính (KYC)', 'Identity verification (KYC)')}</h2>
      <p className="text-xs text-text-muted">{tr('Cần thiết để rút tiền về tài khoản ngân hàng.', 'Required to withdraw money to your bank account.')}</p>
    </div>
  </div>;

  if (query.isPending) return <section className={`${card} p-6 space-y-4`}>{header}<div role="status" aria-label={tr('Đang tải', 'Loading')} className="h-24 rounded-2xl bg-bg-secondary motion-safe:animate-pulse" /></section>;
  if (query.isError) return <section className={`${card} p-6 space-y-4`}>{header}
    <p role="alert" className="text-sm text-text-muted">{errorMessage(query.error, lang)}</p>
    <button onClick={() => query.refetch()} className="inline-flex items-center gap-2 text-sm font-bold text-brand-cobalt cursor-pointer"><RefreshCw className="w-4 h-4" />{tr('Thử lại', 'Retry')}</button>
  </section>;

  const expired = !!sub?.doc_expires_on && new Date(sub.doc_expires_on) < new Date();

  if (sub?.status === 'approved' && !expired) {
    return <section className={`${card} p-6 space-y-4`}>{header}
      <div className="p-5 rounded-2xl border bg-emerald-500/5 border-emerald-500/30 flex gap-4">
        <span className="w-11 h-11 rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0"><BadgeCheck className="w-6 h-6" /></span>
        <div className="min-w-0 text-sm text-text-primary">
          <p className="font-extrabold">{tr('Đã xác minh danh tính', 'Identity verified')}</p>
          {sub.verified_name && <p className="text-xs text-text-muted mt-1">{tr('Họ tên', 'Name')}: <span className="font-bold text-text-primary">{sub.verified_name}</span></p>}
          {sub.doc_expires_on && <p className="text-xs text-text-muted mt-0.5">{tr('Giấy tờ hết hạn', 'Document expires')}: {formatDay(sub.doc_expires_on)}</p>}
          <p className="text-xs text-text-muted mt-2 flex items-center gap-1.5"><Lock className="w-3 h-3 shrink-0" />{tr('Ảnh giấy tờ đã được xóa sau khi duyệt.', 'Your document photos were deleted after review.')}</p>
        </div>
      </div>
    </section>;
  }

  if (sub && sub.status !== 'rejected' && sub.status !== 'approved') {
    return <section className={`${card} p-6 space-y-4`}>{header}
      <div className="p-5 rounded-2xl border bg-blue-500/5 border-blue-500/30 flex gap-4">
        <span className="w-11 h-11 rounded-2xl bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0"><Clock className="w-6 h-6" /></span>
        <div className="text-sm text-text-primary">
          <p className="font-extrabold">{tr('Đang chờ duyệt', 'Under review')}</p>
          <p className="text-xs text-text-muted mt-1">{tr(`Bạn đã gửi hồ sơ ngày ${dateOf(sub.submitted_at)}. Trang này sẽ tự cập nhật khi có kết quả.`, `You submitted on ${dateOf(sub.submitted_at)}. This page updates itself when there is a result.`)}</p>
        </div>
      </div>
    </section>;
  }

  return <section className={`${card} p-6 space-y-5`}>{header}
    {sub?.status === 'rejected' && <div role="status" className="p-4 rounded-2xl border bg-rose-500/5 border-rose-500/30 flex gap-3">
      <ShieldAlert className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" />
      <div className="text-xs text-text-primary space-y-1">
        <p className="font-extrabold">{tr('Hồ sơ chưa được duyệt. Hãy gửi lại.', 'Your submission was not approved. Please try again.')}</p>
        {sub.reject_code && REJECTIONS[sub.reject_code] && <p>{REJECTIONS[sub.reject_code][lang]}</p>}
        {sub.reject_reason && <p>{sub.reject_reason}</p>}
        {sub.cooldown_until && <p className="font-bold">{tr(`Hồ sơ bị từ chối nhiều lần nên bạn có thể gửi lại từ ngày ${dateOf(sub.cooldown_until)}.`, `After several rejections you can submit again from ${dateOf(sub.cooldown_until)}.`)}</p>}
      </div>
    </div>}
    {expired && <p role="status" className="p-4 rounded-2xl border bg-amber-500/5 border-amber-500/30 text-xs font-bold text-amber-700 dark:text-amber-400">{tr('Giấy tờ đã xác minh của bạn đã hết hạn. Hãy xác minh lại bằng giấy tờ mới.', 'Your verified document has expired. Verify again with a new one.')}</p>}
    {!sub?.cooldown_until && <KycWizard lang={lang} />}
  </section>;
}
