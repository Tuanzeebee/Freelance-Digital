'use client';
// The KYC steps. Photos are checked on the device before anything leaves it, and the selfie comes last
// because it is the first thing uploaded: consent has to be given before that (ADR-033).
import React, { useEffect, useId, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowLeft, ArrowRight, BookUser, Camera, Check, CreditCard, IdCard, Laptop, Loader2, Lock, Smartphone, Upload } from 'lucide-react';
import { ApiError, errorMessage } from '../../../lib/api';
import { cleanDocNumber, documentSides, KycChallenge, kycChallengeState, KycDocSide, KycDocType, prepareKycImage, startKycChallenge, submitKyc, uploadKycSelfie, validDocNumber } from '../../../lib/kyc';
import { checkPhoto, PhotoCheck, sameName } from '../../../lib/kycImage';
import { expiryFitsBirth, numberFitsBirth } from '../../../lib/kycText';
import DateField from '../shared/DateField';
import KycSelfieCamera from '../shared/KycSelfieCamera';

type Lang = 'VN' | 'EN';
type Text = Record<Lang, string>;

const DOCS: { id: KycDocType; label: Text; hint: Text; Icon: typeof IdCard }[] = [
  { id: 'cccd', label: { VN: 'Căn cước / CCCD', EN: 'Citizen ID (CCCD)' }, hint: { VN: 'Khuyên dùng, hệ thống đọc được mã QR trên thẻ', EN: 'Recommended, the QR on the card can be read' }, Icon: IdCard },
  { id: 'cmnd', label: { VN: 'CMND', EN: 'ID card (CMND)' }, hint: { VN: 'Chứng minh nhân dân còn hạn', EN: 'A valid national ID card' }, Icon: CreditCard },
  { id: 'passport', label: { VN: 'Hộ chiếu', EN: 'Passport' }, hint: { VN: 'Dùng cho người nước ngoài hoặc nếu không có CCCD', EN: 'For foreign nationals, or if you have no CCCD' }, Icon: BookUser },
];
const NUMBER_HINTS: Record<KycDocType, Text> = {
  cccd: { VN: 'Số CCCD gồm đúng 12 chữ số.', EN: 'A CCCD number has exactly 12 digits.' },
  cmnd: { VN: 'Số CMND gồm 9 hoặc 12 chữ số.', EN: 'A CMND number has 9 or 12 digits.' },
  passport: { VN: 'Số hộ chiếu gồm 6 đến 12 chữ cái hoặc chữ số.', EN: 'A passport number has 6 to 12 letters or digits.' },
};
const SIDES: Record<KycDocSide, { label: Text; tip: Text }> = {
  front: { label: { VN: 'Mặt trước', EN: 'Front side' }, tip: { VN: 'Đủ 4 góc, đọc rõ chữ, không lóa sáng', EN: 'All 4 corners visible, readable, no glare' } },
  back: { label: { VN: 'Mặt sau', EN: 'Back side' }, tip: { VN: 'Đủ 4 góc, đọc rõ chữ, không lóa sáng', EN: 'All 4 corners visible, readable, no glare' } },
};
const PHOTO_PROBLEMS: Record<NonNullable<PhotoCheck['problem']>, Text> = {
  unreadable: { VN: 'Không mở được ảnh này. Hãy dùng ảnh JPG, PNG hoặc WebP.', EN: 'This photo cannot be opened. Use JPG, PNG or WebP.' },
  too_small: { VN: 'Ảnh quá nhỏ để đọc được chữ. Hãy chụp gần hơn.', EN: 'The photo is too small to read. Take it closer.' },
  too_dark: { VN: 'Ảnh quá tối. Hãy chụp ở nơi đủ sáng.', EN: 'The photo is too dark. Take it in better light.' },
  too_bright: { VN: 'Ảnh quá sáng hoặc bị lóa. Hãy tránh đèn chiếu thẳng.', EN: 'The photo is too bright. Avoid direct light.' },
};
const SUBMIT_ERRORS: Record<string, Text> = {
  KYC_ALREADY_PENDING: { VN: 'Hồ sơ của bạn đang được duyệt.', EN: 'Your submission is already under review.' },
  KYC_ALREADY_APPROVED: { VN: 'Danh tính của bạn đã được xác minh.', EN: 'Your identity is already verified.' },
  KYC_RATE_LIMITED: { VN: 'Bạn đã gửi quá nhiều lần trong 24 giờ. Hãy thử lại sau.', EN: 'You have submitted too often in 24 hours. Try again later.' },
  KYC_COOLDOWN: { VN: 'Hồ sơ bị từ chối nhiều lần nên tạm thời chưa gửi lại được.', EN: 'After several rejections you cannot submit again for now.' },
  KYC_CHALLENGE_LIMIT: { VN: 'Bạn đã thử quá nhiều lần hôm nay. Hãy thử lại vào ngày mai.', EN: 'Too many attempts today. Try again tomorrow.' },
  KYC_INVALID_DECLARED_NUMBER: { VN: 'Số giấy tờ chưa đúng định dạng. Hãy quay lại sửa.', EN: 'That document number is not valid. Go back and fix it.' },
  KYC_INVALID_DECLARED_EXPIRY: { VN: 'Giấy tờ đã hết hạn hoặc ngày hết hạn chưa đúng. Hãy quay lại kiểm tra.', EN: 'The document has expired or the expiry date is not valid. Go back and check it.' },
  KYC_CONSENT_REQUIRED: { VN: 'Nội dung đồng ý vừa được cập nhật. Hãy tải lại trang rồi thử lại.', EN: 'The consent text has changed. Reload the page and try again.' },
  KYC_CHALLENGE_INVALID: { VN: 'Mã chụp ảnh đã hết hạn. Hãy chụp lại với mã mới.', EN: 'The selfie code has expired. Take the selfie again with a new code.' },
  IMAGE_INVALID: { VN: 'Có ảnh không đọc được. Hãy dùng ảnh JPG, PNG hoặc WebP.', EN: 'A photo could not be read. Use JPG, PNG or WebP.' },
};
const STEPS: Text[] = [
  { VN: 'Chọn giấy tờ', EN: 'Document' },
  { VN: 'Thông tin', EN: 'Details' },
  { VN: 'Ảnh giấy tờ', EN: 'Photos' },
  { VN: 'Chân dung', EN: 'Selfie' },
];

const message = (e: unknown, lang: Lang) => {
  const known = e instanceof ApiError ? SUBMIT_ERRORS[e.code] : undefined;
  return known ? known[lang] : errorMessage(e, lang);
};

export default function KycWizard({ lang }: { lang: Lang }) {
  const tr = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const qc = useQueryClient();
  const ids = useId();
  const [step, setStep] = useState(0);
  const [doc, setDoc] = useState<KycDocType>('cccd');
  const [name, setName] = useState('');
  const [dob, setDob] = useState('');
  const [number, setNumber] = useState('');
  const [expiry, setExpiry] = useState('');
  const [noExpiry, setNoExpiry] = useState(false);
  const [files, setFiles] = useState<Partial<Record<KycDocSide, File>>>({});
  const [checks, setChecks] = useState<Partial<Record<KycDocSide, PhotoCheck>>>({});
  // Checks finish after the state they started from: this is always the newest.
  const latest = useRef<{ files: typeof files; checks: typeof checks }>({ files: {}, checks: {} });
  const [noQr, setNoQr] = useState(false);
  const [consent, setConsent] = useState(false);
  const [challenge, setChallenge] = useState<KycChallenge>();
  const [useWebcam, setUseWebcam] = useState(false);
  const [captured, setCaptured] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const sides = documentSides(doc);
  const allChecked = sides.every(s => checks[s]);
  const blocked = sides.some(s => checks[s]?.problem);
  const card = checks.front?.card ?? checks.back?.card;
  const wantsQr = doc === 'cccd';
  const qrMissing = wantsQr && allChecked && !blocked && !card;
  // A QR that decoded is not a bad photo: retaking it would give the same content.
  const foreignQr = qrMissing && sides.some(s => checks[s]?.foreignQr);
  const declaredNoQr = qrMissing && !foreignQr && noQr;
  // A QR that was not read says little about the photo: a person checks it, so this never holds the user back.
  const photosOk = allChecked && !blocked;
  const nameOk = name.trim().replace(/\s+/g, ' ').length >= 2;
  const today = new Date().toISOString().slice(0, 10);
  const docNumber = cleanDocNumber(number);
  const numberOk = validDocNumber(doc, number);
  const expired = !noExpiry && !!expiry && expiry <= today;
  const detailsOk = nameOk && !!dob && dob < today && numberOk && (noExpiry || (!!expiry && !expired));
  // Reminders only: a rare card may not follow these rules, and a person looks at every submission.
  const numberOffBirth = numberOk && doc !== 'passport' && docNumber.length === 12 && !!dob && !numberFitsBirth(docNumber, dob);
  const expiryOffBirth = doc === 'cccd' && !noExpiry && !!expiry && !expired && !!dob && !expiryFitsBirth(expiry, dob);
  const mismatch = card && (!sameName(card.name, name) || card.dob !== dob || card.number !== docNumber);

  const pick = async (side: KycDocSide, file: File) => {
    const picked = { ...latest.current.files, [side]: file };
    const pending = { ...latest.current.checks };
    delete pending[side];
    latest.current = { files: picked, checks: pending };
    setFiles(picked);
    setChecks(pending);

    const result = await checkPhoto(file, wantsQr);
    if (latest.current.files[side] !== file) return; // replaced while it was being checked
    const checked = { ...latest.current.checks, [side]: result };
    latest.current = { ...latest.current, checks: checked };
    setChecks(checked);
  };

  const chooseDoc = (id: KycDocType) => {
    latest.current = { files: {}, checks: {} };
    setDoc(id);
    setFiles({});
    setChecks({});
    setNoQr(false);
  };

  const start = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      setChallenge(await startKycChallenge());
      setCaptured(false);
    } catch (e) {
      setError(message(e, lang));
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    if (busy || !challenge) return;
    setBusy(true);
    setError('');
    try {
      const prepared: Partial<Record<KycDocSide, Blob>> = {};
      for (const side of sides) prepared[side] = await prepareKycImage(files[side] as File);
      await submitKyc(doc, { name: name.trim(), dob, number: docNumber, expiry: noExpiry ? undefined : expiry, noExpiry, noQr: declaredNoQr }, challenge.challenge_id, prepared);
      await qc.invalidateQueries({ queryKey: ['profiles'] });
    } catch (e) {
      if (e instanceof ApiError && e.code === 'KYC_CHALLENGE_INVALID') {
        setChallenge(undefined);
        setCaptured(false);
      }
      setError(e instanceof ApiError ? message(e, lang) : tr('Không đọc được ảnh. Hãy chụp lại rồi thử lại.', 'A photo could not be read. Take it again and retry.'));
    } finally {
      setBusy(false);
    }
  };

  const secondary = 'inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-border-primary text-xs font-bold text-text-primary cursor-pointer disabled:opacity-50';
  const primary = 'inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-brand-cobalt hover:opacity-90 text-white text-xs font-extrabold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
  const field = 'w-full px-3 py-2.5 rounded-xl bg-bg-secondary border border-border-primary text-sm text-text-primary outline-none focus:border-brand-cobalt';

  return <div className="space-y-5">
    <ol className="flex items-center gap-2" aria-label={tr('Các bước xác minh', 'Verification steps')}>
      {STEPS.map((label, i) => <li key={label.EN} aria-current={i === step ? 'step' : undefined} className="flex-1 flex items-center gap-2 min-w-0">
        <span className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-extrabold shrink-0 ${i < step ? 'bg-emerald-500 text-white' : i === step ? 'bg-brand-cobalt text-white' : 'bg-bg-secondary text-text-muted'}`}>{i < step ? <Check className="w-3.5 h-3.5" /> : i + 1}</span>
        <span className={`text-xs font-bold truncate ${i === step ? 'text-text-primary' : 'text-text-muted'}`}>{label[lang]}</span>
      </li>)}
    </ol>

    {step === 0 && <div className="grid sm:grid-cols-3 gap-3" role="radiogroup" aria-label={tr('Loại giấy tờ', 'Document type')}>
      {DOCS.map(({ id, label, hint, Icon }) => <button key={id} role="radio" aria-checked={doc === id} onClick={() => chooseDoc(id)}
        className={`p-4 rounded-2xl border text-left cursor-pointer transition-colors ${doc === id ? 'border-brand-cobalt bg-brand-cobalt/5' : 'border-border-primary hover:border-brand-cobalt/30'}`}>
        <Icon className="w-5 h-5 text-brand-cobalt mb-2" />
        <p className="text-sm font-extrabold text-text-primary">{label[lang]}</p>
        <p className="text-[11px] text-text-muted mt-1">{hint[lang]}</p>
      </button>)}
    </div>}

    {step === 1 && <div className="space-y-4">
      <p className="p-3 rounded-xl bg-blue-500/5 border border-blue-500/20 text-xs text-text-primary">
        {tr('Nhập đúng họ tên, ngày sinh, số giấy tờ và ngày hết hạn như trên giấy tờ. Thông tin này không hiển thị công khai và không đổi tên trên hồ sơ của bạn. Nếu sai khác với giấy tờ, hồ sơ sẽ bị từ chối.', 'Enter your name, date of birth, document number and expiry date exactly as on the document. This is never public and does not change your profile name. If it differs from the document, your submission will be rejected.')}
      </p>
      <div className="grid sm:grid-cols-2 gap-3">
        <div>
          <label htmlFor={`${ids}-name`} className="block text-xs font-bold text-text-primary mb-1">{tr('Họ tên trên giấy tờ', 'Name on the document')}</label>
          <input id={`${ids}-name`} value={name} onChange={e => setName(e.target.value)} maxLength={150} autoComplete="name" className={field} />
        </div>
        <div>
          <label htmlFor={`${ids}-dob`} className="block text-xs font-bold text-text-primary mb-1">{tr('Ngày sinh', 'Date of birth')}</label>
          <DateField id={`${ids}-dob`} value={dob} onChange={setDob} className={field} />
        </div>
        <div>
          <label htmlFor={`${ids}-number`} className="block text-xs font-bold text-text-primary mb-1">{tr('Số giấy tờ', 'Document number')}</label>
          <input id={`${ids}-number`} value={number} onChange={e => setNumber(e.target.value)} maxLength={20} autoComplete="off" inputMode={doc === 'passport' ? 'text' : 'numeric'} className={field} />
          {!!number && !numberOk && <p role="alert" className="mt-1 text-[11px] font-bold text-rose-600 dark:text-rose-400">{NUMBER_HINTS[doc][lang]}</p>}
          {numberOffBirth && <p role="status" className="mt-1 text-[11px] font-bold text-amber-700 dark:text-amber-400">{tr('Số này không khớp năm sinh bạn nhập. Hãy kiểm tra lại.', 'This number does not fit the birth year you entered. Check it again.')}</p>}
        </div>
        <div>
          {!noExpiry && <>
            <label htmlFor={`${ids}-expiry`} className="block text-xs font-bold text-text-primary mb-1">{tr('Ngày hết hạn', 'Expiry date')}</label>
            <DateField id={`${ids}-expiry`} value={expiry} onChange={setExpiry} className={field} />
          </>}
          {expired && <p role="alert" className="mt-1 text-[11px] font-bold text-rose-600 dark:text-rose-400">{tr('Giấy tờ này đã hết hạn. Hãy dùng giấy tờ còn hạn.', 'This document has expired. Use one that is still valid.')}</p>}
          {expiryOffBirth && <p role="status" className="mt-1 text-[11px] font-bold text-amber-700 dark:text-amber-400">{tr('Ngày hết hạn thường là sinh nhật của bạn ở tuổi 14, 25, 40 hoặc 60. Hãy kiểm tra lại.', 'The expiry is normally your birthday at age 14, 25, 40 or 60. Check it again.')}</p>}
          <label className="mt-2 flex items-center gap-2 text-xs font-bold text-text-primary cursor-pointer">
            <input type="checkbox" checked={noExpiry} onChange={e => setNoExpiry(e.target.checked)} className="cursor-pointer" />
            <span>{tr('Giấy tờ không có thời hạn', 'This document never expires')}</span>
          </label>
        </div>
      </div>
    </div>}

    {step === 2 && <div className="space-y-3">
      <div className={`grid gap-3 ${sides.length === 2 ? 'sm:grid-cols-2' : 'max-w-xs'}`}>
        {sides.map(side => <PhotoSlot key={side} side={side} lang={lang} file={files[side]} check={checks[side]} onPick={file => void pick(side, file)} />)}
      </div>
      {qrMissing && <p role="alert" className="p-3 rounded-xl border border-amber-500/30 bg-amber-500/5 text-xs font-bold text-amber-700 dark:text-amber-400 flex gap-2">
        <AlertTriangle className="w-4 h-4 shrink-0" />
        {foreignQr
          ? tr('Đã đọc được mã QR nhưng nội dung không giống QR trên thẻ. Hãy kiểm tra lại ảnh. Nếu đúng là thẻ của bạn, bạn vẫn có thể tiếp tục, người duyệt sẽ xem kỹ hồ sơ này.', 'A QR was read, but it does not look like the one on an ID card. Check your photos. If this is your card you may continue, a reviewer will check this submission closely.')
          : declaredNoQr
            ? tr('Người duyệt sẽ xem kỹ hồ sơ này và có thể mất thêm thời gian.', 'A reviewer will check this submission closely and it may take longer.')
            : tr('Hệ thống chưa tự đọc được mã QR trên ảnh này. Bạn có thể chụp lại gần hơn, hoặc cứ tiếp tục, người duyệt sẽ kiểm tra trực tiếp.', 'The QR could not be read automatically from these photos. You can retake them closer, or just continue and a reviewer will check them directly.')}
      </p>}
      {qrMissing && !foreignQr && <label className="flex items-start gap-2.5 text-xs font-bold text-text-primary cursor-pointer">
        <input type="checkbox" checked={noQr} onChange={e => setNoQr(e.target.checked)} className="mt-0.5 cursor-pointer" />
        <span>{tr('Thẻ của tôi không có mã QR (CCCD mã vạch đời cũ)', 'My card has no QR (an older barcode card)')}</span>
      </label>}
      {mismatch && <p role="alert" className="p-3 rounded-xl border border-amber-500/30 bg-amber-500/5 text-xs font-bold text-amber-700 dark:text-amber-400 flex gap-2">
        <AlertTriangle className="w-4 h-4 shrink-0" />
        {tr('Họ tên, ngày sinh hoặc số giấy tờ bạn nhập không khớp với thẻ. Hãy quay lại sửa, nếu không hồ sơ sẽ bị từ chối.', 'The name, date of birth or document number you entered does not match the card. Go back and fix it, or your submission will be rejected.')}
      </p>}
    </div>}

    {step === 3 && <div className="space-y-4">
      {!challenge && <>
        <div className="p-4 rounded-2xl bg-bg-secondary border border-border-primary text-xs text-text-primary space-y-2">
          <p className="font-extrabold flex items-center gap-1.5"><Lock className="w-3.5 h-3.5" />{tr('Cách chúng tôi xử lý giấy tờ của bạn', 'How we handle your documents')}</p>
          <ul className="list-disc pl-4 space-y-1 text-text-muted">
            <li>{tr('Mục đích: xác minh danh tính để phòng chống gian lận và cho phép rút tiền.', 'Purpose: verifying your identity to prevent fraud and allow withdrawals.')}</li>
            <li>{tr('Ảnh được mã hóa và chỉ người duyệt được cấp quyền mới xem được. Mỗi lần xem đều được ghi lại.', 'Photos are encrypted and only authorized reviewers can see them. Every view is logged.')}</li>
            <li>{tr('Ảnh bị xóa ngay sau khi có kết quả duyệt, hoặc sau 30 ngày nếu chưa được duyệt.', 'Photos are deleted as soon as there is a review result, or after 30 days without one.')}</li>
            <li>{tr('Sau khi duyệt, chúng tôi chỉ giữ họ tên, ngày hết hạn giấy tờ, mã băm của số giấy tờ và của ảnh.', 'After review we keep only your name, the document expiry date, and hashes of the document number and photos.')}</li>
          </ul>
        </div>
        <label className="flex items-start gap-2.5 text-xs font-bold text-text-primary cursor-pointer">
          <input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} className="mt-0.5 cursor-pointer" />
          <span>{tr('Tôi đồng ý cho Prova xử lý giấy tờ và ảnh chân dung của tôi cho mục đích trên, và xác nhận đây là giấy tờ của chính tôi.', 'I agree that Prova may process my document and selfie for this purpose, and I confirm this document is my own.')}</span>
        </label>
        <button onClick={start} disabled={!consent || busy} className={primary}>{busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5" />}{tr('Bắt đầu chụp chân dung', 'Start the selfie')}</button>
      </>}

      {challenge && !captured && (useWebcam || isPhone()
        ? <div className="space-y-3">
            <KycSelfieCamera lang={lang} code={challenge.code} onConfirm={async photo => {
              try {
                await uploadKycSelfie(challenge.challenge_id, photo);
                setCaptured(true);
              } catch (e) {
                throw new Error(message(e, lang));
              }
            }} />
            {!isPhone() && <button onClick={() => setUseWebcam(false)} className="text-xs font-bold text-brand-cobalt cursor-pointer inline-flex items-center gap-1.5"><Smartphone className="w-3.5 h-3.5" />{tr('Chụp bằng điện thoại', 'Use my phone instead')}</button>}
          </div>
        : <PhoneHandoff lang={lang} challenge={challenge} onCaptured={() => setCaptured(true)} onExpired={() => { setChallenge(undefined); setError(SUBMIT_ERRORS.KYC_CHALLENGE_INVALID[lang]); }} onWebcam={() => setUseWebcam(true)} />)}

      {captured && <p role="status" className="p-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5 text-xs font-bold text-emerald-700 dark:text-emerald-400 flex gap-2"><Check className="w-4 h-4 shrink-0" />{tr('Đã có ảnh chân dung. Bạn có thể gửi hồ sơ.', 'Your selfie is ready. You can submit.')}</p>}
    </div>}

    {error && <p role="alert" className="text-xs font-bold text-rose-600 dark:text-rose-400">{error}</p>}

    <div className="flex justify-between gap-2">
      {step > 0 ? <button onClick={() => { setStep(step - 1); setError(''); }} disabled={busy} className={secondary}><ArrowLeft className="w-3.5 h-3.5" />{tr('Quay lại', 'Back')}</button> : <span />}
      {step < 3
        ? <button onClick={() => setStep(step + 1)} disabled={(step === 1 && !detailsOk) || (step === 2 && !photosOk)} className={primary}>{tr('Tiếp tục', 'Continue')}<ArrowRight className="w-3.5 h-3.5" /></button>
        : captured && <button onClick={submit} disabled={busy} className={primary}>{busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}{tr('Gửi xác minh', 'Submit for verification')}</button>}
    </div>
  </div>;
}

/** A coarse pointer means a phone or tablet, whose own camera is the better choice. */
const isPhone = () => typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;

function PhoneHandoff({ lang, challenge, onCaptured, onExpired, onWebcam }: { lang: Lang; challenge: KycChallenge; onCaptured: () => void; onExpired: () => void; onWebcam: () => void }) {
  const tr = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const state = useQuery({
    queryKey: ['profiles', 'kyc', 'challenge', challenge.challenge_id],
    queryFn: () => kycChallengeState(challenge.challenge_id),
    refetchInterval: 2000,
  });
  const captured = !!state.data?.captured;
  useEffect(() => { if (captured) onCaptured(); }, [captured, onCaptured]);
  useEffect(() => {
    const timer = setTimeout(onExpired, new Date(challenge.expires_at).getTime() - Date.now());
    return () => clearTimeout(timer);
  }, [challenge.expires_at, onExpired]);

  return <div className="grid sm:grid-cols-[auto_1fr] gap-4 items-center p-4 rounded-2xl bg-bg-secondary border border-border-primary">
    <img src={`data:image/png;base64,${challenge.qr_png_base64}`} alt={tr('Mã QR mở bước chụp ảnh trên điện thoại', 'QR code that opens the selfie step on your phone')} className="w-44 h-44 rounded-xl bg-white p-2 mx-auto" />
    <div className="text-xs text-text-primary space-y-2">
      <p className="font-extrabold flex items-center gap-1.5"><Smartphone className="w-4 h-4 text-brand-cobalt" />{tr('Quét mã này bằng điện thoại', 'Scan this code with your phone')}</p>
      <p className="text-text-muted">{tr('Camera điện thoại cho ảnh rõ hơn. Link chỉ dùng được một lần, hết hạn sau 15 phút và không đăng nhập vào tài khoản. Chụp xong, trang này tự cập nhật.', 'Phone cameras give clearer photos. The link works once, expires in 15 minutes and does not sign in to your account. This page updates itself when you are done.')}</p>
      <p className="text-text-muted">{tr('Mã cần viết lên giấy:', 'Code to write on paper:')} <span className="font-mono font-extrabold text-text-primary tracking-widest">{challenge.code}</span></p>
      <button onClick={onWebcam} className="font-bold text-brand-cobalt cursor-pointer inline-flex items-center gap-1.5"><Laptop className="w-3.5 h-3.5" />{tr('Dùng webcam của máy này', 'Use this computer\'s webcam')}</button>
    </div>
  </div>;
}

function PhotoSlot({ side, lang, file, check, onPick }: { side: KycDocSide; lang: Lang; file?: File; check?: PhotoCheck; onPick: (file: File) => void }) {
  const id = useId();
  const [preview, setPreview] = useState<string>();
  useEffect(() => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setPreview(reader.result as string);
    reader.readAsDataURL(file);
    return () => reader.abort();
  }, [file]);
  const { label, tip } = SIDES[side];
  const problem = check?.problem;
  const good = !!check && !problem;
  return <div>
    <label htmlFor={id} className={`group relative block rounded-2xl border border-dashed overflow-hidden cursor-pointer transition-colors ${problem ? 'border-rose-500/50' : good ? 'border-emerald-500/50' : 'border-border-primary hover:border-brand-cobalt/40'}`}>
      <input id={id} type="file" accept="image/jpeg,image/png,image/webp" aria-label={label[lang]} className="sr-only"
        onChange={e => { const picked = e.target.files?.[0]; if (picked) onPick(picked); e.target.value = ''; }} />
      <div className="aspect-[4/3] bg-bg-secondary flex items-center justify-center">
        {file && preview
          ? <img src={preview} alt="" className="w-full h-full object-cover" />
          : <IdCard className="w-9 h-9 text-text-muted opacity-60" />}
      </div>
      <div className="p-3">
        <p className="text-xs font-extrabold text-text-primary flex items-center gap-1.5">
          {file && !check ? <Loader2 className="w-3.5 h-3.5 animate-spin text-text-muted" /> : good ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Upload className="w-3.5 h-3.5 text-text-muted" />}{label[lang]}
        </p>
        <p className="text-[11px] text-text-muted mt-1">{tip[lang]}</p>
      </div>
    </label>
    {problem && <p role="alert" className="mt-1.5 text-[11px] font-bold text-rose-600 dark:text-rose-400">{PHOTO_PROBLEMS[problem][lang]}</p>}
    {good && check?.blurry && <p className="mt-1.5 text-[11px] font-bold text-amber-700 dark:text-amber-400">{lang === 'VN' ? 'Ảnh có vẻ hơi mờ. Nếu chữ khó đọc, hãy chụp lại.' : 'This photo looks a little blurry. Retake it if the text is hard to read.'}</p>}
  </div>;
}
