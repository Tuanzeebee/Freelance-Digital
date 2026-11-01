'use client';
// The selfie step on a phone, opened from the QR on a computer. It has no session: the one-time token
// sits in the URL fragment, which never reaches a server, and is removed from the address bar at once.
import React, { useEffect, useState } from 'react';
import { CheckCircle2, ShieldAlert } from 'lucide-react';
import { errorMessage } from '../../../lib/api';
import { kycHandoffState, KycChallengeState, uploadKycHandoffSelfie } from '../../../lib/kyc';
import KycSelfieCamera from '../shared/KycSelfieCamera';

type Lang = 'VN' | 'EN';

export default function KycHandoffView() {
  const [token] = useState(() => window.location.hash.slice(1));
  const [lang] = useState<Lang>(() => (navigator.language.toLowerCase().startsWith('vi') ? 'VN' : 'EN'));
  const [state, setState] = useState<KycChallengeState>();
  const [failed, setFailed] = useState(!token);
  const [done, setDone] = useState(false);
  const tr = (vn: string, en: string) => (lang === 'VN' ? vn : en);

  useEffect(() => {
    if (!token) return;
    window.history.replaceState(null, '', window.location.pathname);
    let live = true;
    kycHandoffState(token).then((s) => live && setState(s)).catch(() => live && setFailed(true));
    return () => { live = false; };
  }, [token]);

  const upload = async (photo: Blob) => {
    try {
      await uploadKycHandoffSelfie(token, photo);
      setDone(true);
    } catch (e) {
      throw new Error(errorMessage(e, lang));
    }
  };

  return <main className="min-h-screen p-4 bg-bg-primary text-text-primary text-left">
    <div className="max-w-md mx-auto space-y-4">
      <h1 className="text-lg font-extrabold">{tr('Chụp ảnh chân dung', 'Take your selfie')}</h1>
      {failed && <div role="alert" className="p-4 rounded-2xl border border-rose-500/30 bg-rose-500/5 text-sm flex gap-3">
        <ShieldAlert className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" />
        <p>{tr('Link này đã hết hạn hoặc đã được dùng. Hãy quay lại máy tính để tạo mã QR mới.', 'This link has expired or was already used. Go back to your computer for a new QR code.')}</p>
      </div>}
      {done && <div role="status" className="p-4 rounded-2xl border border-emerald-500/30 bg-emerald-500/5 text-sm flex gap-3">
        <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
        <p>{tr('Đã nhận ảnh. Hãy quay lại máy tính để gửi hồ sơ.', 'Photo received. Go back to your computer to submit.')}</p>
      </div>}
      {state && !done && !failed && <KycSelfieCamera lang={lang} code={state.code} onConfirm={upload} />}
    </div>
  </main>;
}
