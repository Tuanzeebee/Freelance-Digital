'use client';
// Live camera for the KYC selfie. No file picker: a saved photo cannot carry the one-time code.
// The camera works only on HTTPS and localhost. The picture is not mirrored, so the code stays readable.
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera, IdCard, Loader2, RotateCcw, Upload } from 'lucide-react';

type Lang = 'VN' | 'EN';
type Problem = 'denied' | 'none' | 'unsupported' | 'failed';

const PROBLEMS: Record<Problem, Record<Lang, string>> = {
  denied: { VN: 'Trình duyệt đang chặn camera. Hãy cho phép dùng camera trong cài đặt trang rồi thử lại.', EN: 'Your browser is blocking the camera. Allow it in the site settings and try again.' },
  none: { VN: 'Không tìm thấy camera trên thiết bị này.', EN: 'No camera was found on this device.' },
  unsupported: { VN: 'Trình duyệt này không mở được camera. Hãy dùng trình duyệt khác.', EN: 'This browser cannot open the camera. Please use another one.' },
  failed: { VN: 'Không mở được camera. Hãy đóng ứng dụng khác đang dùng camera rồi thử lại.', EN: 'Could not open the camera. Close other apps using it and try again.' },
};

// Long enough that the reminder gets read: most rejected selfies miss the ID or the code.
const REMINDER_SECONDS = 5;

function SelfieReminder({ lang, code, onClose }: { lang: Lang; code: string; onClose: () => void }) {
  const tr = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const [seconds, setSeconds] = useState(REMINDER_SECONDS);
  const confirm = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (seconds === 0) return confirm.current?.focus();
    const timer = setTimeout(() => setSeconds(s => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [seconds]);

  return createPortal(<div className="fixed inset-0 z-[120] bg-black/70 flex items-center justify-center p-4 text-left">
    <div role="alertdialog" aria-modal="true" aria-labelledby="kyc-selfie-reminder" className="w-full max-w-sm bg-bg-card border border-border-primary rounded-3xl p-5 space-y-3">
      <div className="flex items-center gap-3">
        <span className="w-10 h-10 rounded-xl bg-brand-cobalt/10 text-brand-cobalt flex items-center justify-center shrink-0"><IdCard className="w-5 h-5" /></span>
        <h2 id="kyc-selfie-reminder" className="text-base font-extrabold text-text-primary">{tr('Trước khi chụp ảnh', 'Before you take the photo')}</h2>
      </div>
      <ul className="list-disc pl-5 space-y-1.5 text-sm text-text-primary">
        <li>{tr('Cầm giấy tờ tùy thân thật của bạn, không dùng ảnh chụp hay màn hình.', 'Hold your real ID, not a photo or a screen.')}</li>
        <li>{tr(`Cầm tờ giấy có viết mã ${code}.`, `Hold the paper with the code ${code}.`)}</li>
        <li>{tr('Khuôn mặt, giấy tờ và mã đều phải rõ, không bị lóa hay che khuất.', 'Your face, the ID and the code must all be clear, with no glare and nothing covering them.')}</li>
      </ul>
      <button ref={confirm} type="button" onClick={onClose} disabled={seconds > 0} className="w-full inline-flex items-center justify-center px-4 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer bg-brand-cobalt hover:opacity-90 text-white disabled:opacity-50 disabled:cursor-not-allowed">
        {seconds > 0 ? tr(`Tôi đã hiểu (${seconds}s)`, `I understand (${seconds}s)`) : tr('Tôi đã hiểu', 'I understand')}
      </button>
    </div>
  </div>, document.body);
}

interface KycSelfieCameraProps {
  lang: Lang;
  code: string;
  /** Rejects with a user-readable message to keep the preview on screen. */
  onConfirm: (photo: Blob) => Promise<void>;
}

export default function KycSelfieCamera({ lang, code, onConfirm }: KycSelfieCameraProps) {
  const tr = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [live, setLive] = useState(false);
  const [reminding, setReminding] = useState(false);
  const [problem, setProblem] = useState<Problem>();
  const [photo, setPhoto] = useState<{ blob: Blob; url: string }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const stop = () => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    setLive(false);
  };
  useEffect(() => stop, []);
  useEffect(() => {
    if (live && video.current) {
      video.current.srcObject = stream.current;
      void video.current.play().catch(() => undefined);
    }
  }, [live]);
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url); }, [photo]);

  const open = async () => {
    setProblem(undefined);
    if (!navigator.mediaDevices?.getUserMedia) return setProblem('unsupported');
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 } }, audio: false });
      setLive(true);
      setReminding(true);
    } catch (e) {
      const name = (e as DOMException).name;
      setProblem(name === 'NotAllowedError' ? 'denied' : name === 'NotFoundError' ? 'none' : 'failed');
    }
  };

  const capture = () => {
    const v = video.current;
    if (!v?.videoWidth || reminding) return;
    const canvas = document.createElement('canvas');
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    canvas.getContext('2d')?.drawImage(v, 0, 0);
    canvas.toBlob((blob) => {
      if (!blob) return setProblem('failed');
      setPhoto({ blob, url: URL.createObjectURL(blob) });
      stop();
    }, 'image/jpeg', 0.9);
  };

  const confirm = async () => {
    if (!photo || busy) return;
    setBusy(true);
    setError('');
    try {
      await onConfirm(photo.blob);
    } catch (e) {
      setError(e instanceof Error ? e.message : tr('Không gửi được ảnh. Hãy thử lại.', 'Could not send the photo. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  const button = 'inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
  const primary = `${button} bg-brand-cobalt hover:opacity-90 text-white`;
  const secondary = `${button} border border-border-primary text-text-primary`;

  return <div className="space-y-3">
    <div className="p-4 rounded-2xl bg-bg-secondary border border-border-primary text-xs text-text-primary space-y-2">
      <p>{tr('Viết mã này lên một tờ giấy:', 'Write this code on a piece of paper:')}</p>
      <p className="text-2xl font-extrabold font-mono tracking-[0.2em] text-center text-brand-cobalt select-all">{code}</p>
      <p className="text-text-muted">{tr('Cầm tờ giấy và giấy tờ tùy thân cạnh khuôn mặt, nhìn thẳng vào camera. Mặt, thẻ và mã đều phải thấy rõ. Không đeo khẩu trang hay kính râm.', 'Hold the paper and your ID next to your face and look at the camera. Your face, the ID and the code must all be clear. No mask or sunglasses.')}</p>
    </div>

    <div className="aspect-[4/3] rounded-2xl overflow-hidden bg-black/90 flex items-center justify-center">
      {photo
        ? <img src={photo.url} alt={tr('Ảnh vừa chụp', 'The photo you took')} className="w-full h-full object-contain" />
        : live
          ? <video ref={video} playsInline muted aria-label={tr('Hình ảnh từ camera', 'Camera view')} className="w-full h-full object-contain" />
          : <Camera className="w-10 h-10 text-white/40" />}
    </div>

    {problem && <p role="alert" className="text-xs font-bold text-rose-600 dark:text-rose-400">{PROBLEMS[problem][lang]}</p>}
    {error && <p role="alert" className="text-xs font-bold text-rose-600 dark:text-rose-400">{error}</p>}

    <div className="flex flex-wrap gap-2">
      {!live && !photo && <button type="button" onClick={open} className={primary}><Camera className="w-4 h-4" />{tr('Mở camera', 'Open camera')}</button>}
      {live && <button type="button" onClick={capture} disabled={reminding} className={primary}><Camera className="w-4 h-4" />{tr('Chụp ảnh', 'Take photo')}</button>}
      {photo && <>
        <button type="button" onClick={() => { setPhoto(undefined); void open(); }} disabled={busy} className={secondary}><RotateCcw className="w-4 h-4" />{tr('Chụp lại', 'Retake')}</button>
        <button type="button" onClick={confirm} disabled={busy} className={primary}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}{tr('Dùng ảnh này', 'Use this photo')}</button>
      </>}
    </div>
    {reminding && <SelfieReminder lang={lang} code={code} onClose={() => setReminding(false)} />}
  </div>;
}
