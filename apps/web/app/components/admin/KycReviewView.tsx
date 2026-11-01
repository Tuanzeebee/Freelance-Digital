'use client';
// The reviewer queue (ADR-033): oldest submission first. Each image read is audited by the server,
// and the images disappear once a decision is made.
import React, { useCallback, useEffect, useId, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowLeft, Check, CircleHelp, Inbox, Loader2, RefreshCw, ShieldCheck, X } from 'lucide-react';
import { ApiError, errorMessage } from '../../../lib/api';
import { formatDay, formatDayTime } from '../../../lib/format';
import { KycQueueItem, KycRelatedAccount, KycReview, KycSide, kycImage, kycQueue, reviewKyc } from '../../../lib/kyc';
import { readDocument } from '../../../lib/kycOcr';
import { DocumentReading, nameMatch, numberFitsBirth, ReadSource } from '../../../lib/kycText';
import { useSession } from '../../../lib/session';
import DateField from '../shared/DateField';
import KycPhotoViewer from './KycPhotoViewer';

type Lang = 'VN' | 'EN';

const DOC_LABELS: Record<string, string> = { cccd: 'CCCD', cmnd: 'CMND', passport: 'Passport' };
const SIDE_LABELS: Record<KycSide, Record<Lang, string>> = {
  front: { VN: 'Mặt trước', EN: 'Front' },
  back: { VN: 'Mặt sau', EN: 'Back' },
  selfie: { VN: 'Ảnh chân dung', EN: 'Selfie' },
};
const SIDE_ORDER: KycSide[] = ['front', 'selfie', 'back'];
const SOURCE_LABELS: Record<ReadSource, Record<Lang, string>> = {
  qr: { VN: 'Từ mã QR', EN: 'From the QR' },
  mrz: { VN: 'Từ vùng MRZ', EN: 'From the MRZ' },
  text: { VN: 'Từ chữ in', EN: 'From the printed text' },
  rule: { VN: 'Theo ngày sinh', EN: 'From the birth date' },
};
const REJECT_CODES: { code: string; VN: string; EN: string }[] = [
  { code: 'blurry', VN: 'Ảnh mờ, không đọc được', EN: 'Blurry or unreadable' },
  { code: 'doc_expired', VN: 'Giấy tờ hết hạn', EN: 'Document expired' },
  { code: 'doc_invalid', VN: 'Giấy tờ không hợp lệ', EN: 'Invalid document' },
  { code: 'selfie_mismatch', VN: 'Chân dung không khớp giấy tờ', EN: 'Selfie does not match' },
  { code: 'suspected_fake', VN: 'Nghi ngờ giả mạo', EN: 'Suspected fake' },
  { code: 'doc_in_use', VN: 'Giấy tờ đã dùng cho tài khoản khác', EN: 'Document already used by another account' },
  { code: 'other', VN: 'Lý do khác', EN: 'Other reason' },
];
const FLAGS: Record<string, Record<Lang, string>> = {
  qr_unreadable: { VN: 'Máy chủ chưa đọc được mã QR, mở hồ sơ để đọc lại', EN: 'The server could not read the QR, open the submission to read it again' },
  qr_unknown_format: { VN: 'Có mã QR nhưng không đúng định dạng thẻ đã biết', EN: 'There is a QR, but not in a known ID card format' },
  qr_none_declared: { VN: 'Người dùng khai thẻ không có mã QR, hãy đối chiếu trên ảnh', EN: 'The user says this card has no QR, check the photos' },
  declared_mismatch: { VN: 'Thông tin khai báo khác với thẻ', EN: 'The declared details differ from the card' },
  doc_number_reused: { VN: 'Số giấy tờ này đã thuộc tài khoản khác', EN: 'This document number belongs to another account' },
  image_reused: { VN: 'Ảnh này đã được gửi từ tài khoản khác', EN: 'This photo was already sent from another account' },
  same_person: { VN: 'Trùng họ tên và ngày sinh với tài khoản đã xác minh', EN: 'Same name and birth date as a verified account' },
};
const RELATED: Record<KycRelatedAccount['flag'], Record<Lang, string>> = {
  doc_number_reused: { VN: 'đang giữ số giấy tờ này', EN: 'holds this document number' },
  same_person: { VN: 'trùng họ tên và ngày sinh, cũng có thể là người trùng tên', EN: 'same name and birth date, possibly a namesake' },
};
const REVIEW_ERRORS: Record<string, Record<Lang, string>> = {
  KYC_INVALID_NAME: { VN: 'Họ tên chưa hợp lệ.', EN: 'That name is not valid.' },
  KYC_INVALID_EXPIRY: { VN: 'Ngày hết hạn phải ở tương lai. Giấy tờ đã hết hạn thì hãy từ chối.', EN: 'The expiry must be in the future. Reject an expired document.' },
  KYC_INVALID_REASON: { VN: 'Hãy nhập lý do, tối đa 300 ký tự.', EN: 'Enter a reason, up to 300 characters.' },
  KYC_INVALID_DOC_NUMBER: { VN: 'Số giấy tờ chưa đúng định dạng.', EN: 'That document number is not valid.' },
  KYC_DOC_IN_USE: { VN: 'Số giấy tờ này đã thuộc tài khoản khác nên không thể duyệt. Hãy từ chối hồ sơ.', EN: 'This document belongs to another account, so it cannot be approved. Reject the submission.' },
  KYC_SELF_REVIEW: { VN: 'Bạn không thể tự duyệt hồ sơ của mình.', EN: 'You cannot review your own submission.' },
  KYC_ALREADY_REVIEWED: { VN: 'Hồ sơ này vừa được người khác xử lý.', EN: 'Someone else just reviewed this submission.' },
};

export default function KycReviewView({ lang }: { lang: Lang }) {
  const tr = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const qc = useQueryClient();
  const query = useQuery({ queryKey: ['admin', 'kyc'], queryFn: kycQueue, refetchInterval: 30000 });
  const [openId, setOpenId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const open = query.data?.find(i => i.submission_id === openId);
  const card = 'bg-bg-card border border-border-primary rounded-3xl';

  const finish = async (message: string) => {
    setOpenId(null);
    setNotice(message);
    await qc.invalidateQueries({ queryKey: ['admin', 'kyc'] });
  };

  if (open) return <ReviewForm key={open.submission_id} item={open} lang={lang} submittedAt={formatDayTime(open.submitted_at)} onBack={() => setOpenId(null)} onDone={finish} />;

  return <section aria-label={tr('Duyệt KYC', 'KYC review')} className="flex flex-col gap-4 text-left">
    <div>
      <h1 className="text-xl font-extrabold text-text-primary">{tr('Duyệt KYC', 'KYC review')}</h1>
      <p className="text-xs text-text-muted mt-1">{tr('Hồ sơ cũ nhất ở trên cùng. Mỗi lần xem ảnh đều được ghi log.', 'Oldest first. Every image view is logged.')}</p>
    </div>
    {notice && <p role="status" className="p-3 rounded-xl bg-emerald-500/10 text-xs font-bold text-emerald-700 dark:text-emerald-400">{notice}</p>}
    {query.isPending && <div role="status" aria-label={tr('Đang tải', 'Loading')} className={`${card} h-32 motion-safe:animate-pulse`} />}
    {query.isError && <div className={`${card} p-5`}>
      <p role="alert" className="text-sm text-text-muted mb-3">{errorMessage(query.error, lang)}</p>
      <button onClick={() => query.refetch()} className="inline-flex items-center gap-2 text-sm font-bold text-brand-cobalt cursor-pointer"><RefreshCw className="w-4 h-4" />{tr('Thử lại', 'Retry')}</button>
    </div>}
    {query.data?.length === 0 && <div className={`${card} p-10 flex flex-col items-center gap-3 text-center`}>
      <Inbox className="w-8 h-8 text-text-muted opacity-60" />
      <p className="text-sm text-text-muted">{tr('Không có hồ sơ nào đang chờ duyệt.', 'No submissions are waiting for review.')}</p>
    </div>}
    {!!query.data?.length && <ul className="space-y-2">
      {query.data.map(item => <li key={item.submission_id}>
        <button onClick={() => { setNotice(''); setOpenId(item.submission_id); }} className={`${card} w-full p-4 flex items-center gap-3 text-left cursor-pointer hover:border-brand-cobalt/40`}>
          {item.flags.length ? <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0" /> : <ShieldCheck className="w-5 h-5 text-brand-cobalt shrink-0" />}
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-extrabold text-text-primary truncate">{item.display_name || item.username || item.account_id}</span>
            <span className="block text-xs text-text-muted">{item.username && `@${item.username} · `}{formatDayTime(item.submitted_at)}</span>
            {!!item.flags.length && <span className="block text-xs font-bold text-amber-700 dark:text-amber-400">{item.flags.map(f => FLAGS[f]?.[lang] ?? f).join(' · ')}</span>}
          </span>
          <span className="px-2 py-1 rounded-lg bg-bg-secondary text-[11px] font-bold text-text-primary shrink-0">{DOC_LABELS[item.doc_type] ?? item.doc_type}</span>
        </button>
      </li>)}
    </ul>}
  </section>;
}

type Reading = { status: 'reading' | 'failed'; result?: undefined } | { status: 'done'; result: DocumentReading };

/** Reads the card once its photos have loaded. Leaving the submission stops the engine. */
function useDocumentReading(front: Blob | null | undefined, back: Blob | null | undefined, hasBack: boolean): Reading {
  const [reading, setReading] = useState<Reading>({ status: 'reading' });
  useEffect(() => {
    if (!front || (hasBack && back === undefined)) return;
    const abort = new AbortController();
    readDocument(front, back ?? undefined, abort.signal)
      .then(result => { if (!abort.signal.aborted) setReading({ status: 'done', result }); })
      .catch(() => { if (!abort.signal.aborted) setReading({ status: 'failed' }); });
    return () => abort.abort();
  }, [front, back, hasBack]);
  return front === null ? { status: 'failed' } : reading;
}

function ReviewForm({ item, lang, submittedAt, onBack, onDone }: { item: KycQueueItem; lang: Lang; submittedAt: string; onBack: () => void; onDone: (message: string) => Promise<void> }) {
  const tr = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const ids = useId();
  const self = useSession()?.accountId === item.account_id;
  const [loaded, setLoaded] = useState<Partial<Record<KycSide, Blob | null>>>({});
  const [urls, setUrls] = useState<Partial<Record<KycSide, string>>>({});
  const [viewing, setViewing] = useState<KycSide>();
  const photoLoaded = useCallback((side: KycSide, blob: Blob | null, url?: string) => {
    setLoaded(prev => ({ ...prev, [side]: blob }));
    setUrls(prev => ({ ...prev, [side]: url }));
  }, []);
  const reading = useDocumentReading(loaded.front, loaded.back, item.sides.includes('back'));
  const read = reading.result;
  // What was read only fills a field the reviewer has not touched. Printed names are not used: OCR loses accents.
  const [typedName, setName] = useState<string>();
  const [typedExpiry, setExpiry] = useState<string>();
  const [expiryValid, setExpiryValid] = useState(true);
  const [typedNumber, setDocNumber] = useState<string>();
  const name = typedName ?? item.review?.read_name ?? (read?.name?.source === 'qr' ? read.name.value : item.review?.declared_name) ?? '';
  const expiry = typedExpiry ?? (read?.expiryDoubtful ? undefined : read?.expiry?.value) ?? '';
  const docNumber = typedNumber ?? read?.number?.value ?? '';
  const [checked, setChecked] = useState({ face: false, document: false, code: false });
  const [rejectCode, setRejectCode] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const decide = async (review: KycReview, message: string) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await reviewKyc(item.submission_id, review);
      await onDone(message);
    } catch (e) {
      const known = e instanceof ApiError ? REVIEW_ERRORS[e.code] : undefined;
      setError(known ? known[lang] : errorMessage(e, lang));
      if (e instanceof ApiError && e.code === 'KYC_DOC_IN_USE') setRejectCode('doc_in_use');
      setBusy(false);
    }
  };
  const approve = (e: React.FormEvent) => {
    e.preventDefault();
    void decide({ approved: true, checks_confirmed: true, full_name: name.trim(), ...(expiry ? { doc_expires_on: expiry } : {}), ...(item.needs_doc_number ? { doc_number: docNumber.trim() } : {}), ...(read?.oldNumber ? { old_doc_number: read.oldNumber } : {}) }, tr('Đã duyệt hồ sơ.', 'Submission approved.'));
  };
  const reject = (e: React.FormEvent) => {
    e.preventDefault();
    void decide({ approved: false, reject_code: rejectCode, ...(reason.trim() ? { reason: reason.trim() } : {}) }, tr('Đã từ chối hồ sơ.', 'Submission rejected.'));
  };

  const card = 'bg-bg-card border border-border-primary rounded-2xl p-4 space-y-3';
  const allChecked = checked.face && checked.document && (checked.code || !item.challenge_code);
  const canApprove = !self && !busy && allChecked && expiryValid && name.trim().length >= 2 && (!item.needs_doc_number || docNumber.trim().length >= 6);
  const sides = [...item.sides].sort((a, b) => SIDE_ORDER.indexOf(a) - SIDE_ORDER.indexOf(b));
  const r = item.review;
  const pending = reading.status === 'reading';
  const good = (text: string): Verdict => ({ tone: 'good', text });
  const bad = (text: string): Verdict => ({ tone: 'bad', text });
  const verdict = (same: boolean | undefined) => (same === undefined ? undefined : same ? good(tr('Nhất quán', 'Consistent')) : bad(tr('Khác nhau', 'Different')));
  const nameVerdict = (): Verdict | undefined => {
    if (r?.read_name) return verdict(item.name_consistent);
    if (!r || !read?.name) return undefined;
    const match = nameMatch(r.declared_name, read.name.value);
    if (match === 'near' && read.name.source === 'text') return { tone: 'look', text: tr('Gần giống, hãy nhìn lại', 'Nearly the same, take a look') };
    return verdict(match === 'same');
  };
  const dobVerdict = r?.read_dob ? verdict(item.dob_consistent) : read?.dob && r ? verdict(read.dob.value === r.declared_dob) : undefined;
  // Machine reading of print can be a digit off, so it only asks for a look. A check digit or a QR is firm.
  const unlike = (source: ReadSource): Verdict => (source === 'text' || source === 'rule' ? { tone: 'look', text: tr('Khác giá trị đã khai, hãy nhìn lại', 'Differs from the declared value, take a look') } : bad(tr('Khác nhau', 'Different')));
  const numberVerdict = (): Verdict | undefined => {
    const declared = r?.declared_number;
    if (!declared) return undefined;
    if (read?.number) return read.number.value === declared ? good(tr('Nhất quán', 'Consistent')) : unlike(read.number.source);
    return r?.read_last4 ? verdict(r.read_last4 === declared.slice(-4)) : undefined;
  };
  const numberOffBirth = read?.number?.value.length === 12 && !!r && !numberFitsBirth(read.number.value, r.declared_dob);
  const expiryVerdict = (): Verdict | undefined => {
    if (read?.noExpiry) return r?.declared_expiry ? bad(tr('Khác nhau', 'Different')) : good(tr('Không thời hạn', 'Never expires'));
    if (!read?.expiry) return undefined;
    if (read.expiryDoubtful) return { tone: 'look', text: tr('Không khớp ngày sinh, hãy nhìn lại', 'Does not fit the birth date, take a look') };
    const same = r?.declared_expiry === read.expiry.value;
    const state = read.expiry.value < today()
      ? bad(tr('Đã hết hạn', 'Expired'))
      : r?.declared_no_expiry || (r?.declared_expiry && !same) ? unlike(read.expiry.source) : good(same ? tr('Nhất quán, còn hạn', 'Consistent, valid') : tr('Còn hạn', 'Valid'));
    if (!read.printedExpiry) return state;
    const printed = formatDay(read.printedExpiry);
    return { tone: state.tone === 'bad' ? 'bad' : 'look', text: `${state.text}. ${tr(`Chữ in đọc là ${printed}, hãy nhìn ảnh`, `The print reads ${printed}, check the photo`)}` };
  };
  // The server reads once, on submission. This browser's reader is stronger, so its result replaces that flag here.
  const flagText = (flag: string) => {
    if (flag !== 'qr_unreadable') return FLAGS[flag]?.[lang] ?? flag;
    if (pending) return tr('Máy chủ chưa đọc được mã QR, đang đọc lại trên trình duyệt', 'The server could not read the QR, reading it again in this browser');
    return read?.number?.source === 'qr'
      ? tr('Máy chủ không đọc được mã QR, nhưng trình duyệt đã đọc được. Số giấy tờ sẽ được kiểm tra trùng khi bấm duyệt.', 'The server could not read the QR, but this browser did. The number is checked for duplicates on approval.')
      : tr('Không đọc được mã QR trên thẻ', 'The QR on the card could not be read');
  };
  const last4 = r?.read_last4 ?? read?.number?.value.slice(-4);
  const readDob = r?.read_dob ?? read?.dob?.value;
  const filledHint = <p className="mt-1 text-[11px] text-text-muted">{tr('Đã điền từ ảnh, hãy đối chiếu với giấy tờ.', 'Filled in from the photo, check it against the document.')}</p>;
  const CHECKS: { key: keyof typeof checked; label: string }[] = [
    { key: 'face', label: tr('Khuôn mặt trong ảnh chân dung khớp với ảnh trên giấy tờ', 'The face in the selfie matches the photo on the document') },
    { key: 'document', label: tr('Giấy tờ cầm trong ảnh chân dung là giấy tờ này', 'The document held in the selfie is this document') },
    ...(item.challenge_code ? [{ key: 'code' as const, label: tr(`Mã trên tờ giấy đúng là ${item.challenge_code}`, `The code on the paper is exactly ${item.challenge_code}`) }] : []),
  ];
  const field = 'w-full px-3 py-2.5 rounded-xl bg-bg-secondary border border-border-primary text-sm text-text-primary outline-none focus:border-brand-cobalt';
  const label = 'block text-xs font-bold text-text-primary mb-1';

  return <section aria-label={tr('Xét duyệt hồ sơ', 'Review submission')} className="flex flex-col gap-4 text-left">
    <button onClick={onBack} className="self-start inline-flex items-center gap-1.5 text-xs font-bold text-text-muted hover:text-text-primary cursor-pointer"><ArrowLeft className="w-3.5 h-3.5" />{tr('Về hàng chờ', 'Back to queue')}</button>
    <div>
      <h2 className="text-lg font-extrabold text-text-primary">{item.display_name || item.username || item.account_id}</h2>
      <p className="text-xs text-text-muted">{DOC_LABELS[item.doc_type] ?? item.doc_type} · {submittedAt}</p>
    </div>
    {self && <p role="status" className="p-3 rounded-xl bg-amber-500/10 text-xs font-bold text-amber-700 dark:text-amber-400">{tr('Đây là hồ sơ của chính bạn nên bạn không thể duyệt.', 'This is your own submission, so you cannot review it.')}</p>}

    {!!item.flags.length && <ul role="status" className="p-3 rounded-xl bg-amber-500/10 text-xs font-bold text-amber-700 dark:text-amber-400 space-y-1">
      {item.flags.map(f => <li key={f} className="flex gap-2"><AlertTriangle className="w-4 h-4 shrink-0" />{flagText(f)}</li>)}
    </ul>}
    {!!item.related?.length && <div className="p-3 rounded-xl bg-bg-secondary text-xs text-text-primary space-y-1">
      <p className="font-bold">{tr('Tài khoản đã xác minh liên quan', 'Related verified accounts')}</p>
      <ul className="space-y-1">
        {item.related.map(a => <li key={a.account_id}>
          <span className="font-bold">{a.display_name || a.username || a.account_id}</span>{a.username && ` (@${a.username})`}: {RELATED[a.flag][lang]}
          <span className="block text-[11px] text-text-muted font-mono">{a.account_id}</span>
        </li>)}
      </ul>
    </div>}

    <div className="grid md:grid-cols-3 gap-3">
      {sides.map(side => <KycPhoto key={side} id={item.submission_id} side={side} lang={lang} onLoaded={photoLoaded} onOpen={setViewing} />)}
    </div>

    {r && <div className="overflow-x-auto">
      <table className="w-full text-xs text-text-primary bg-bg-card border border-border-primary rounded-2xl overflow-hidden">
        <caption className="sr-only">{tr('Đối chiếu thông tin', 'Data comparison')}</caption>
        <thead><tr className="text-left text-text-muted">
          <th scope="col" className="p-3 font-bold"></th>
          <th scope="col" className="p-3 font-bold">{tr('Người dùng khai', 'Declared')}</th>
          <th scope="col" className="p-3 font-bold">{tr('Đọc từ giấy tờ', 'Read from document')}</th>
          <th scope="col" className="p-3 font-bold">{tr('Thông tin nhất quán', 'Data consistent')}</th>
        </tr></thead>
        <tbody>
          <CompareRow label={tr('Họ tên', 'Name')} declared={r.declared_name} value={r.read_name ?? read?.name?.value} source={r.read_name ? 'qr' : read?.name?.source} verdict={nameVerdict()} pending={pending} lang={lang} />
          <CompareRow label={tr('Ngày sinh', 'Date of birth')} declared={formatDay(r.declared_dob)} value={readDob && formatDay(readDob)} source={r.read_dob ? 'qr' : read?.dob?.source} verdict={dobVerdict} pending={pending} lang={lang} />
          <CompareRow label={tr('Số giấy tờ', 'Document number')} declared={r.declared_number && `••••${r.declared_number.slice(-4)}`} value={last4 && `••••${last4}`} source={r.read_last4 ? 'qr' : read?.number?.source} verdict={numberVerdict()} pending={pending} lang={lang} />
          <CompareRow label={tr('Ngày hết hạn', 'Expiry date')} declared={r.declared_no_expiry ? tr('Không thời hạn', 'Never expires') : r.declared_expiry && formatDay(r.declared_expiry)} value={read?.noExpiry ? tr('Không thời hạn', 'Never expires') : read?.expiry && formatDay(read.expiry.value)} source={read?.expiry?.source} verdict={expiryVerdict()} pending={pending} lang={lang} />
        </tbody>
      </table>
      {numberOffBirth && <p role="status" className="mt-2 flex gap-2 text-xs font-bold text-amber-700 dark:text-amber-400"><AlertTriangle className="w-4 h-4 shrink-0" />{tr('Số giấy tờ không khớp năm sinh đã khai, hãy nhìn kỹ ảnh.', 'The document number does not fit the declared birth year, so look closely at the photo.')}</p>}
      {read?.oldNumber && <p className="mt-2 text-[11px] text-text-muted">{tr(`Mã QR ghi số CMND cũ ••••${read.oldNumber.slice(-4)}. Khi duyệt, số này cũng được giữ cho tài khoản này.`, `The QR lists an old CMND number ••••${read.oldNumber.slice(-4)}. On approval it is held for this account too.`)}</p>}
      {read?.printDiffers && <p role="status" className="mt-2 flex gap-2 text-xs font-bold text-amber-700 dark:text-amber-400"><AlertTriangle className="w-4 h-4 shrink-0" />{tr('Chữ in trên thẻ khác với mã QR. Máy có thể đọc nhầm, hãy nhìn kỹ ảnh.', 'The printed text differs from the QR. The machine may have misread it, so look closely at the photo.')}</p>}
      {reading.status === 'failed' && <p role="status" className="mt-2 text-xs font-bold text-text-muted">{tr('Không tự đọc được giấy tờ, hãy đối chiếu bằng mắt.', 'The document could not be read automatically, compare it by eye.')}</p>}
      <p className="mt-2 text-[11px] text-text-muted">{tr('Thông tin nhất quán chỉ cho biết dữ liệu khớp với giấy tờ, không chứng minh người gửi là chủ giấy tờ. Máy đọc có thể sai, hãy luôn tự đối chiếu với ảnh và khuôn mặt.', 'Consistent data only shows it agrees with the document, not that the sender is its holder. Machine reading can be wrong, so always check the photos and the face yourself.')}</p>
    </div>}

    <div className="grid md:grid-cols-2 gap-3">
      <form onSubmit={approve} className={card}>
        <h3 className="text-sm font-extrabold text-text-primary">{tr('Duyệt', 'Approve')}</h3>
        <fieldset className="space-y-2">
          <legend className={label}>{tr('Bắt buộc kiểm tra', 'Required checks')}</legend>
          {CHECKS.map(({ key, label: text }) => <label key={key} className="flex items-start gap-2 text-xs text-text-primary cursor-pointer">
            <input type="checkbox" checked={checked[key]} onChange={e => setChecked(prev => ({ ...prev, [key]: e.target.checked }))} className="mt-0.5 cursor-pointer" />
            <span>{text}</span>
          </label>)}
        </fieldset>
        <div>
          <label htmlFor={`${ids}-name`} className={label}>{tr('Họ tên trên giấy tờ', 'Name on the document')}</label>
          <input id={`${ids}-name`} value={name} onChange={e => setName(e.target.value)} maxLength={150} autoComplete="off" className={field} />
        </div>
        {item.needs_doc_number && <div>
          <label htmlFor={`${ids}-number`} className={label}>{tr('Số giấy tờ', 'Document number')}</label>
          <input id={`${ids}-number`} value={docNumber} onChange={e => setDocNumber(e.target.value)} maxLength={20} autoComplete="off" spellCheck={false} className={`${field} font-mono`} />
          {typedNumber === undefined && !!docNumber && filledHint}
          <p className="mt-1 text-[11px] text-text-muted">{tr('Chỉ dùng để phát hiện giấy tờ trùng, hệ thống không lưu số này.', 'Used only to detect duplicates, the number itself is not stored.')}</p>
        </div>}
        <div>
          <label htmlFor={`${ids}-expiry`} className={label}>{tr('Ngày hết hạn (bỏ trống nếu giấy tờ không có)', 'Expiry date (leave empty if none)')}</label>
          <DateField id={`${ids}-expiry`} value={expiry} onChange={(iso, valid) => { setExpiry(iso); setExpiryValid(valid); }} className={field} />
          {typedExpiry === undefined && !!expiry && (read?.printedExpiry ? <p className="mt-1 text-[11px] text-text-muted">{tr('Đã điền theo ngày sinh, hãy đối chiếu với giấy tờ.', 'Filled in from the birth date, check it against the document.')}</p> : filledHint)}
          {!expiryValid && <p className="mt-1 text-[11px] font-bold text-rose-600 dark:text-rose-400">{tr('Nhập đủ ngày theo dạng dd/MM/yyyy.', 'Enter a full date as dd/MM/yyyy.')}</p>}
        </div>
        <button type="submit" disabled={!canApprove} className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed">
          {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}{tr('Duyệt hồ sơ', 'Approve')}
        </button>
      </form>

      <form onSubmit={reject} className={card}>
        <h3 className="text-sm font-extrabold text-text-primary">{tr('Từ chối', 'Reject')}</h3>
        <div>
          <label htmlFor={`${ids}-code`} className={label}>{tr('Lý do', 'Reason')}</label>
          <select id={`${ids}-code`} value={rejectCode} onChange={e => setRejectCode(e.target.value)} className={field}>
            <option value="">{tr('Chọn lý do', 'Choose a reason')}</option>
            {REJECT_CODES.map(r => <option key={r.code} value={r.code}>{r[lang]}</option>)}
          </select>
        </div>
        {rejectCode && <div>
          <label htmlFor={`${ids}-note`} className={label}>{rejectCode === 'other' ? tr('Nhập lý do từ chối *', 'Enter the reason *') : tr('Ghi chú cho người dùng (không bắt buộc)', 'Note for the user (optional)')}</label>
          <textarea key={rejectCode === 'other' ? 'other' : 'note'} id={`${ids}-note`} value={reason} onChange={e => setReason(e.target.value)} maxLength={300} rows={2} autoFocus={rejectCode === 'other'} required={rejectCode === 'other'} className={field} />
        </div>}
        <button type="submit" disabled={self || busy || !rejectCode || (rejectCode === 'other' && !reason.trim())} className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed">
          {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <X className="w-3.5 h-3.5" />}{tr('Từ chối hồ sơ', 'Reject')}
        </button>
      </form>
    </div>
    {error && <p role="alert" className="text-xs font-bold text-rose-600 dark:text-rose-400">{error}</p>}
    {viewing && <KycPhotoViewer
      photos={sides.flatMap(side => { const url = urls[side]; return url ? [{ side, url, title: SIDE_LABELS[side][lang] }] : []; })}
      start={viewing}
      lang={lang}
      onClose={() => setViewing(undefined)}
    />}
  </section>;
}

interface Verdict {
  tone: 'good' | 'look' | 'bad';
  text: string;
}

const VERDICT_STYLES: Record<Verdict['tone'], { color: string; Icon: typeof Check }> = {
  good: { color: 'text-emerald-600 dark:text-emerald-400', Icon: Check },
  look: { color: 'text-amber-700 dark:text-amber-400', Icon: AlertTriangle },
  bad: { color: 'text-rose-600 dark:text-rose-400', Icon: X },
};

const today = () => new Date().toISOString().slice(0, 10);

function CompareRow({ label, declared, value, source, verdict, pending, lang }: { label: string; declared?: string; value?: string; source?: ReadSource; verdict?: Verdict; pending: boolean; lang: Lang }) {
  const tr = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const style = verdict && VERDICT_STYLES[verdict.tone];
  return <tr className="border-t border-border-primary">
    <th scope="row" className="p-3 text-left font-bold">{label}</th>
    <td className={`p-3 ${declared ? '' : 'text-text-muted'}`}>{declared ?? '—'}</td>
    <td className="p-3">
      {value
        ? <>{value}{source && <span className="block text-[11px] text-text-muted">{SOURCE_LABELS[source][lang]}</span>}</>
        : pending
          ? <span className="inline-flex items-center gap-1 text-text-muted"><Loader2 className="w-3.5 h-3.5 animate-spin" />{tr('Đang đọc', 'Reading')}</span>
          : <span className="text-text-muted">{tr('Không đọc được', 'Not readable')}</span>}
    </td>
    <td className="p-3">
      {verdict && style
        ? <span className={`inline-flex items-center gap-1 font-bold ${style.color}`}><style.Icon className="w-3.5 h-3.5" />{verdict.text}</span>
        : <span className="inline-flex items-center gap-1 text-text-muted"><CircleHelp className="w-3.5 h-3.5" />{tr('Chưa rõ', 'Unknown')}</span>}
    </td>
  </tr>;
}

function KycPhoto({ id, side, lang, onLoaded, onOpen }: { id: string; side: KycSide; lang: Lang; onLoaded: (side: KycSide, blob: Blob | null, url?: string) => void; onOpen: (side: KycSide) => void }) {
  const [url, setUrl] = useState<string>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let objectUrl: string | undefined;
    let live = true;
    kycImage(id, side).then(blob => {
      if (!live) return;
      objectUrl = URL.createObjectURL(blob);
      setUrl(objectUrl);
      onLoaded(side, blob, objectUrl);
    }).catch(() => {
      if (!live) return;
      setFailed(true);
      onLoaded(side, null);
    });
    return () => {
      live = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [id, side, onLoaded]);
  const title = SIDE_LABELS[side][lang];
  return <figure className="bg-bg-card border border-border-primary rounded-2xl overflow-hidden">
    <div className="aspect-[4/3] bg-bg-secondary flex items-center justify-center">
      {url ? <button type="button" onClick={() => onOpen(side)} aria-label={`${lang === 'VN' ? 'Phóng to ảnh' : 'Zoom in on'} ${title}`} className="w-full h-full cursor-zoom-in"><img src={url} alt={title} className="w-full h-full object-contain" /></button>
        : failed ? <p className="text-xs text-text-muted">{lang === 'VN' ? 'Không tải được ảnh' : 'Could not load the image'}</p>
        : <Loader2 className="w-5 h-5 text-text-muted animate-spin" />}
    </div>
    <figcaption className="p-2 text-xs font-bold text-text-primary">{title}</figcaption>
  </figure>;
}
