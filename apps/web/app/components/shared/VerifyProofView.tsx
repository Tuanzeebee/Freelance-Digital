'use client';

// Public proof check for an escrow order or a dispute case (01_DESIGN §10, P9):
// the browser fetches the public proof, re-hashes the chain, walks each Merkle
// path and reads the anchor tx from an RPC the visitor picks. Same checks as
// services/*/scripts/verify_proof.py.
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, ArrowLeft, CheckCircle2, CircleDashed, ExternalLink, Loader2, ShieldCheck, XCircle } from 'lucide-react';

import { API_BASE } from '@/lib/api';
import { shortAddress } from '@/lib/format';
import { verifyHref } from '@/lib/licenses';
import { httpRpc, verifyProof, type Proof, type Verdict } from '@/lib/verifyProof';

type Lang = 'VN' | 'EN';
const FUJI_RPC = 'https://api.avax-test.network/ext/bc/C/rpc';
const CASE_RE = /^(DSP|VIO)-\d{4}-\d{6,}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const field = 'w-full h-10 px-3 rounded-xl bg-bg-card border border-border-primary text-sm text-text-primary focus:outline-none focus:border-brand-cobalt focus:ring-4 focus:ring-brand-cobalt/10';

export default function VerifyProofView() {
  // Rendered only in the browser (next/dynamic, ssr: false), so reading these at mount is safe.
  const [lang] = useState<Lang>(() => (localStorage.getItem('lang') === 'EN' ? 'EN' : 'VN'));
  const tr = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const [initial] = useState(() => { const q = new URLSearchParams(window.location.search); return q.get('case') ?? q.get('order') ?? ''; });
  const [target, setTarget] = useState(initial);
  const [rpc, setRpc] = useState(process.env.NEXT_PUBLIC_FUJI_RPC || FUJI_RPC);
  const [anchor, setAnchor] = useState(process.env.NEXT_PUBLIC_ANCHOR_ADDRESS || '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [result, setResult] = useState<{ v: Verdict; subject: string } | null>(null);

  async function run(t = target) {
    const id = t.trim();
    setErr('');
    setResult(null);
    if (/^PRV-/i.test(id)) { window.location.assign(verifyHref(id)); return; } // a license ID (ADR-050)
    const path = CASE_RE.test(id) ? `/cases/${id}/proof` : UUID_RE.test(id) ? `/orders/${id}/proof` : '';
    if (!path) { setErr(tr('Nhập mã đơn (UUID) hoặc số case (DSP-…, VIO-…).', 'Enter an order id (UUID) or a case number (DSP-…, VIO-…).')); return; }
    setBusy(true);
    try {
      const res = await fetch(API_BASE + path, { headers: { 'X-Client-Type': 'web' } });
      const env = await res.json().catch(() => null);
      if (!res.ok || !env?.success) throw new Error(res.status === 404 ? tr('Không tìm thấy đơn hoặc case này.', 'No such order or case.') : env?.error?.message ?? `HTTP ${res.status}`);
      const proof = env.data as Proof;
      setResult({ v: await verifyProof(proof, httpRpc(rpc), anchor || undefined), subject: proof.case_no ?? proof.order_id ?? id });
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!initial) return;
    const id = setTimeout(() => void run(initial), 0); // a link with ?case= / ?order= checks at once
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, from the URL
  }, []);

  const v = result?.v;
  const okCount = v?.events.filter((e) => e.state === 'ok').length ?? 0;
  return (
    <main className="min-h-[100dvh] bg-bg-secondary text-left">
      <div className="max-w-3xl mx-auto px-4 py-10 md:py-16 space-y-6">
        <Link href="/" className="inline-flex items-center gap-1.5 text-xs font-bold text-text-muted hover:text-text-primary"><ArrowLeft className="w-3.5 h-3.5" aria-hidden />Prova</Link>
        <header className="space-y-2">
          <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight text-text-primary">{tr('Kiểm chứng lịch sử giao dịch', 'Verify a transaction history')}</h1>
          <p className="text-sm text-text-muted max-w-[62ch] leading-relaxed">{tr('Trình duyệt của bạn tự băm lại từng sự kiện, đi theo đường Merkle và đọc giao dịch neo trên chain qua RPC bạn chọn. Không cần tin Prova: chỉ cần dữ liệu khớp.', 'Your browser re-hashes every event, walks its Merkle path and reads the anchor transaction from the RPC you choose. No need to trust Prova: only the data has to match.')}</p>
        </header>

        <form className="bg-bg-card border border-border-primary rounded-2xl p-5 space-y-4" onSubmit={(e) => { e.preventDefault(); run(); }}>
          <label className="flex flex-col gap-1.5">
            <span className="text-[13px] font-semibold text-text-primary">{tr('Mã đơn hoặc số case', 'Order id or case number')}</span>
            <input value={target} onChange={(e) => setTarget(e.target.value)} placeholder="DSP-2026-000123" className={`${field} font-mono`} />
          </label>
          <details className="text-[13px]">
            <summary className="cursor-pointer font-semibold text-text-muted">{tr('RPC và địa chỉ neo', 'RPC and anchor address')}</summary>
            <div className="grid gap-3 md:grid-cols-2 pt-3">
              <label className="flex flex-col gap-1.5"><span className="text-[12px] font-semibold text-text-muted">RPC</span>
                <input value={rpc} onChange={(e) => setRpc(e.target.value)} className={`${field} font-mono text-[12px]`} /></label>
              <label className="flex flex-col gap-1.5"><span className="text-[12px] font-semibold text-text-muted">{tr('Địa chỉ neo công bố (nên điền)', 'Published anchor address (recommended)')}</span>
                <input value={anchor} onChange={(e) => setAnchor(e.target.value)} placeholder="0x…" className={`${field} font-mono text-[12px]`} /></label>
            </div>
          </details>
          <button type="submit" disabled={busy} className="h-10 px-5 rounded-xl bg-brand-cobalt text-white text-[13px] font-semibold inline-flex items-center gap-2 cursor-pointer hover:brightness-110 active:scale-[0.98] disabled:opacity-60">
            {busy ? <Loader2 className="w-4 h-4 motion-safe:animate-spin" aria-hidden /> : <ShieldCheck className="w-4 h-4" aria-hidden />}{tr('Kiểm chứng', 'Verify')}
          </button>
          {err && <p role="alert" className="text-[13px] text-rose-600 dark:text-rose-400">{err}</p>}
        </form>

        {v && (
          <section aria-live="polite" className="space-y-3">
            <div className={`flex items-start gap-3 p-4 rounded-2xl border ${v.verdict === 'verified' ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-800 dark:text-emerald-300' : v.verdict === 'pending' ? 'bg-amber-500/10 border-amber-500/25 text-amber-800 dark:text-amber-300' : 'bg-rose-500/10 border-rose-500/25 text-rose-800 dark:text-rose-300'}`}>
              {v.verdict === 'verified' ? <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden /> : v.verdict === 'pending' ? <CircleDashed className="w-5 h-5 shrink-0" aria-hidden /> : <XCircle className="w-5 h-5 shrink-0" aria-hidden />}
              <div className="text-sm">
                <p className="font-extrabold">
                  {v.verdict === 'verified' ? tr('Đã kiểm chứng', 'Verified') : v.verdict === 'pending' ? tr('Nguyên vẹn, còn sự kiện chưa neo', 'Intact, some events not anchored yet') : tr('Không khớp', 'Does not match')}
                </p>
                <p className="font-mono text-[12px] opacity-80 break-all">{result.subject} · {okCount}/{v.events.length} {tr('sự kiện đã neo', 'events anchored')}</p>
              </div>
            </div>
            <ol className="bg-bg-card border border-border-primary rounded-2xl divide-y divide-border-primary">
              {v.events.map((e) => (
                <li key={e.seq} className="p-3.5 flex items-start gap-3 text-[13px]">
                  {e.state === 'ok' ? <CheckCircle2 className="w-4 h-4 mt-0.5 text-emerald-600 shrink-0" aria-label={tr('khớp', 'ok')} /> : e.state === 'pending' ? <CircleDashed className="w-4 h-4 mt-0.5 text-amber-500 shrink-0" aria-label={tr('chờ neo', 'pending')} /> : <AlertTriangle className="w-4 h-4 mt-0.5 text-rose-600 shrink-0" aria-label={tr('lỗi', 'failed')} />}
                  <div className="min-w-0 flex-1">
                    <p className="text-text-primary"><span className="font-mono text-[11px] text-text-muted mr-1.5">#{e.seq}</span><span className="font-semibold">{e.label}</span></p>
                    {e.reason && <p className="text-[12px] text-rose-600 dark:text-rose-400">{e.reason}</p>}
                    {e.state === 'pending' && <p className="text-[12px] text-text-muted">{tr('Chưa được neo; thử lại sau lượt neo kế tiếp.', 'Not anchored yet; try again after the next anchoring round.')}</p>}
                  </div>
                  {e.tx && (e.explorer
                    ? <a href={e.explorer} target="_blank" rel="noreferrer" className="shrink-0 inline-flex items-center gap-1 font-mono text-[11px] text-brand-cobalt hover:underline">{shortAddress(e.tx)}<ExternalLink className="w-3 h-3" aria-hidden /></a>
                    : <span className="shrink-0 font-mono text-[11px] text-text-muted">{shortAddress(e.tx)}</span>)}
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>
    </main>
  );
}
