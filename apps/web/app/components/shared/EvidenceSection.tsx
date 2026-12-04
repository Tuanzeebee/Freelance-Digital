'use client';

// The signed evidence receipts of one asset, checked in this browser (lib/evidenceVerify.ts), and the
// downloaded-bundle check against the latest signed integrity receipt (FileCheck).
import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, CircleDashed, CircleHelp, ExternalLink, Loader2, RefreshCw, XCircle } from 'lucide-react';

import { api } from '@/lib/api';
import { importKeys, latestClaims, verifyReceipts, type PublicReceipt, type ReceiptKey, type ReceiptReason, type ReceiptsVerdict } from '@/lib/evidenceVerify';
import { shortAddress } from '@/lib/format';
import { httpRpc } from '@/lib/verifyProof';

import FileCheck, { scriptCommand } from './FileCheck';

type Lang = 'VN' | 'EN';
const FUJI_RPC = 'https://api.avax-test.network/ext/bc/C/rpc';
const field = 'w-full h-10 px-3 rounded-xl bg-bg-card border border-border-primary text-sm text-text-primary focus:outline-none focus:border-brand-cobalt focus:ring-4 focus:ring-brand-cobalt/10';

const LEVEL: Record<string, [string, string]> = {
  L1_INTEGRITY: ['Tính nguyên vẹn của gói', 'Bundle integrity'],
  L2_CHECKS: ['Kết quả kiểm tra', 'Check results'],
  P1_RENDER: ['Bản xem trước', 'Preview render'],
};
const REASON: Record<ReceiptReason, [string, string]> = {
  chain_broken: ['Chuỗi biên nhận bị đứt: mã băm hoặc liên kết với biên nhận trước không khớp.', 'The receipt chain is broken: a hash or the link to the previous receipt does not match.'],
  bad_format: ['Không phải biên nhận Prova hợp lệ.', 'Not a valid Prova receipt.'],
  unknown_key: ['Ký bằng khoá Prova không công bố.', 'Signed with a key Prova does not publish.'],
  bad_signature: ['Chữ ký không khớp: nội dung đã bị sửa.', 'The signature does not match: the content was edited.'],
  wrong_subject: ['Biên nhận nói về tài sản khác.', 'The receipt is about another asset.'],
  proof_mismatch: ['Đường Merkle không dẫn tới gốc đã neo.', 'The Merkle path does not lead to the anchored root.'],
  anchor_tx: ['Giao dịch neo trên chain không khớp.', 'The anchor transaction on chain does not match.'],
  no_ed25519: ['Trình duyệt này không kiểm được chữ ký Ed25519.', 'This browser cannot check Ed25519 signatures.'],
};

export default function EvidenceSection({ lang, assetId }: { lang: Lang; assetId: string }) {
  const tr = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const [rpc, setRpc] = useState(process.env.NEXT_PUBLIC_FUJI_RPC || FUJI_RPC);
  const [anchor, setAnchor] = useState(process.env.NEXT_PUBLIC_ANCHOR_ADDRESS || '');
  const [busy, setBusy] = useState(true);
  const [err, setErr] = useState('');
  const [v, setV] = useState<ReceiptsVerdict | null>(null);

  async function run() {
    setBusy(true);
    setErr('');
    setV(null);
    try {
      const [{ keys }, { receipts }] = await Promise.all([api<{ keys: ReceiptKey[] }>('/assets/receipt-keys'), api<{ receipts: PublicReceipt[] }>(`/assets/${assetId}/receipts`)]);
      setV(await verifyReceipts(receipts, await importKeys(keys), assetId, httpRpc(rpc), anchor || undefined));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    const t = setTimeout(() => void run(), 0); // same pattern as VerifyProofView: no setState inside the effect body
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per asset; the button reruns with new settings
  }, [assetId]);

  const l1 = v ? latestClaims(v, 'L1_INTEGRITY') : undefined;
  const banner = v && v.verdict !== 'none' && {
    verified: ['bg-emerald-500/10 border-emerald-500/25 text-emerald-800 dark:text-emerald-300', CheckCircle2, tr('Biên nhận đã kiểm chứng', 'Receipts verified'), tr('Chữ ký, chuỗi và giao dịch neo đều khớp.', 'Signatures, chain and anchor transactions all match.')],
    pending: ['bg-amber-500/10 border-amber-500/25 text-amber-800 dark:text-amber-300', CircleDashed, tr('Chữ ký khớp, còn biên nhận chưa neo', 'Signatures match, some receipts not anchored yet'), tr('Thử lại sau lượt neo kế tiếp.', 'Try again after the next anchoring round.')],
    unsupported: ['bg-amber-500/10 border-amber-500/25 text-amber-800 dark:text-amber-300', CircleHelp, tr('Trình duyệt này không kiểm được chữ ký', 'This browser cannot check the signatures'), tr('Không có kết luận. Dùng trình duyệt mới hơn hoặc chạy lệnh dưới đây.', 'No verdict. Use a newer browser or run the command below.')],
    failed: ['bg-rose-500/10 border-rose-500/25 text-rose-800 dark:text-rose-300', XCircle, tr('Biên nhận không khớp', 'Receipts do not match'), tr('Xem lý do ở từng biên nhận.', 'See the reason on each receipt.')],
  }[v.verdict] as [string, React.ElementType, string, string];

  return (
    <section aria-labelledby="evidence-title" className="space-y-3">
      <div className="space-y-1">
        <h2 id="evidence-title" className="text-lg font-extrabold text-text-primary">{tr('Biên nhận kiểm tra', 'Check receipts')}</h2>
        <p className="text-[13px] text-text-muted max-w-[62ch] leading-relaxed">
          {tr('Mỗi lần Prova kiểm gói, kết quả được ký số và neo lên chain. Trình duyệt của bạn tự kiểm chữ ký với khoá Prova công bố, kiểm chuỗi biên nhận và đọc giao dịch neo qua RPC bạn chọn.',
            'Each time Prova checks the bundle, the result is signed and anchored on chain. Your browser checks each signature against Prova’s published keys, checks the receipt chain and reads the anchor transaction from the RPC you choose.')}
        </p>
      </div>

      <details className="text-[13px]">
        <summary className="cursor-pointer font-semibold text-text-muted">{tr('RPC và địa chỉ neo', 'RPC and anchor address')}</summary>
        <div className="grid gap-3 md:grid-cols-2 pt-3">
          <label className="flex flex-col gap-1.5"><span className="text-[12px] font-semibold text-text-muted">RPC</span>
            <input value={rpc} onChange={(e) => setRpc(e.target.value)} className={`${field} font-mono text-[12px]`} /></label>
          <label className="flex flex-col gap-1.5"><span className="text-[12px] font-semibold text-text-muted">{tr('Địa chỉ neo công bố (nên điền)', 'Published anchor address (recommended)')}</span>
            <input value={anchor} onChange={(e) => setAnchor(e.target.value)} placeholder="0x…" className={`${field} font-mono text-[12px]`} /></label>
        </div>
        <button type="button" onClick={() => void run()} disabled={busy} className="mt-3 h-9 px-4 rounded-xl border border-border-primary text-[13px] font-semibold text-text-primary inline-flex items-center gap-2 cursor-pointer hover:border-brand-cobalt disabled:opacity-60">
          <RefreshCw className="w-4 h-4" aria-hidden />{tr('Kiểm lại', 'Check again')}
        </button>
      </details>

      <div aria-live="polite" className="space-y-3">
        {busy && <p className="text-[13px] text-text-muted inline-flex items-center gap-2"><Loader2 className="w-4 h-4 motion-safe:animate-spin" aria-hidden />{tr('Đang kiểm biên nhận…', 'Checking receipts…')}</p>}
        {err && <p role="alert" className="text-[13px] text-rose-600 dark:text-rose-400">{tr('Không tải được biên nhận', 'Could not load the receipts')}: {err}</p>}
        {v?.verdict === 'none' && <p className="text-[13px] text-text-muted">{tr('Chưa có biên nhận ký số cho tài sản này.', 'No signed receipt exists for this asset yet.')}</p>}
        {banner && (
          <div className={`flex items-start gap-3 p-4 rounded-2xl border ${banner[0]}`} data-testid="evidence-verdict" data-verdict={v!.verdict}>
            {React.createElement(banner[1], { className: 'w-5 h-5 shrink-0', 'aria-hidden': true })}
            <div className="text-sm"><p className="font-extrabold">{banner[2]}</p><p className="text-[12px] opacity-80">{banner[3]}</p></div>
          </div>
        )}
        {v && v.receipts.length > 0 && (
          <ol className="bg-bg-card border border-border-primary rounded-2xl divide-y divide-border-primary">
            {v.receipts.map((r) => (
              <li key={r.id} id={`receipt-${r.id}`} className="p-3.5 flex items-start gap-3 text-[13px]" data-testid="evidence-receipt" data-state={r.state}>
                {r.state === 'ok' ? <CheckCircle2 className="w-4 h-4 mt-0.5 text-emerald-600 shrink-0" aria-label={tr('khớp', 'ok')} />
                  : r.state === 'pending' ? <CircleDashed className="w-4 h-4 mt-0.5 text-amber-500 shrink-0" aria-label={tr('chờ neo', 'pending')} />
                    : r.state === 'unsupported' ? <CircleHelp className="w-4 h-4 mt-0.5 text-amber-500 shrink-0" aria-label={tr('không kiểm được', 'cannot check')} />
                      : <AlertTriangle className="w-4 h-4 mt-0.5 text-rose-600 shrink-0" aria-label={tr('lỗi', 'failed')} />}
                <div className="min-w-0 flex-1">
                  <p className="text-text-primary"><span className="font-mono text-[11px] text-text-muted mr-1.5">#{r.seq}</span><span className="font-semibold">{LEVEL[r.level] ? tr(...LEVEL[r.level]) : r.level}</span></p>
                  {r.reason && r.state !== 'ok' && <p className={`text-[12px] ${r.state === 'bad' ? 'text-rose-600 dark:text-rose-400' : 'text-text-muted'}`}>{tr(...REASON[r.reason])}{r.detail ? ` ${r.detail}` : ''}</p>}
                  {r.state === 'pending' && <p className="text-[12px] text-text-muted">{tr('Chưa được neo; thử lại sau lượt neo kế tiếp.', 'Not anchored yet; try again after the next anchoring round.')}</p>}
                </div>
                {r.tx && (r.explorer
                  ? <a href={r.explorer} target="_blank" rel="noreferrer" className="shrink-0 inline-flex items-center gap-1 font-mono text-[11px] text-brand-cobalt hover:underline">{shortAddress(r.tx)}<ExternalLink className="w-3 h-3" aria-hidden /></a>
                  : <span className="shrink-0 font-mono text-[11px] text-text-muted">{shortAddress(r.tx)}</span>)}
              </li>
            ))}
          </ol>
        )}
        {(v?.verdict === 'unsupported' || v?.verdict === 'failed') && (
          <div className="space-y-1.5">
            <p className="text-[12px] text-text-muted">{tr('Kiểm độc lập bằng Node 20 trên máy của bạn:', 'Check independently with Node 20 on your computer:')}</p>
            <code className="block p-3 rounded-xl bg-bg-secondary font-mono text-[12px] text-text-primary break-all">{scriptCommand(assetId)}</code>
          </div>
        )}
      </div>

      {v && v.verdict !== 'none' && (
        <FileCheck lang={lang} assetId={assetId} expected={l1 ? { contentHash: l1.subject.content_hash, fileRoot: l1.subject.file_root } : undefined} />
      )}
    </section>
  );
}
