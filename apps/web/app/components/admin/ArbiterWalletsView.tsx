'use client';

// Arbiter wallet registry (docs/escrow/01_DESIGN.md §6.3): a staff member signs
// an ArbiterRegistration with the wallet (proof they hold the key), a second
// admin approves it, and revoking keeps the row so old rulings still verify.
import React, { useState } from 'react';
import { useAccount } from 'wagmi';
import { KeyRound, RefreshCw, ShieldCheck, ShieldOff, Wallet } from 'lucide-react';

import { errorMessage } from '@/lib/api';
import { useArbiterWallets, useWalletActions, walletStateLabel, type ArbiterWallet } from '@/lib/disputes';
import { formatDayTime, shortAddress } from '@/lib/format';
import { isAdmin, useSession } from '@/lib/session';
import Dialog, { DIALOG_BTN } from '../project-ui/Dialog';
import { Button, Chip, CopyValue } from '../marketplace/ui';
import SandboxBanner from '../shared/SandboxBanner';

type Lang = 'VN' | 'EN';
const panel = 'bg-bg-card border border-border-primary rounded-2xl';

export default function ArbiterWalletsView({ lang }: { lang: Lang }) {
  const tr = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const session = useSession();
  const me = session?.accountId;
  const admin = isAdmin(session);
  const wallets = useArbiterWallets();
  const act = useWalletActions();
  const { address } = useAccount();
  const [revoke, setRevoke] = useState<ArbiterWallet | null>(null);
  const [notice, setNotice] = useState('');

  const mine = wallets.data?.find((w) => w.account_id === me && w.state !== 'revoked');
  const others = (wallets.data ?? []).filter((w) => w !== mine);
  const actionError = act.approve.error ?? act.revoke.error;

  return (
    <section aria-label={tr('Ví trọng tài', 'Arbiter wallets')} className="flex flex-col gap-4 text-left">
      <SandboxBanner lang={lang} />
      <div>
        <h1 className="text-xl font-extrabold text-text-primary">{tr('Ví trọng tài', 'Arbiter wallets')}</h1>
        <p className="text-xs text-text-muted mt-1 max-w-[70ch]">{tr('Chỉ ví đã được một admin khác duyệt mới ký được quyết định tranh chấp. Thu hồi không xoá: quyết định đã ký trước đó vẫn kiểm được.', 'Only a wallet another admin approved can sign dispute rulings. Revoking deletes nothing: rulings signed earlier still verify.')}</p>
      </div>
      {notice && <p role="status" className="p-3 rounded-xl bg-emerald-500/10 text-xs font-bold text-emerald-700 dark:text-emerald-400">{notice}</p>}

      {/* your wallet */}
      <div className={`${panel} p-5 grid gap-4 md:grid-cols-[auto_1fr_auto] md:items-center`}>
        <div className="w-11 h-11 rounded-2xl grid place-items-center bg-brand-badge text-brand-cobalt"><KeyRound className="w-5 h-5" aria-hidden /></div>
        <div className="min-w-0 space-y-1">
          <p className="text-sm font-extrabold text-text-primary">{tr('Ví của bạn', 'Your wallet')}</p>
          {wallets.isPending ? <div className="h-4 w-48 rounded bg-bg-secondary motion-safe:animate-pulse" /> : mine ? (
            <div className="flex flex-wrap items-center gap-2">
              <CopyValue lang={lang} value={mine.address} display={shortAddress(mine.address)} />
              <Chip tone={walletStateLabel(lang, mine.state).tone}>{walletStateLabel(lang, mine.state).text}</Chip>
              {mine.state === 'pending' && <span className="text-[12px] text-text-muted">{tr('Chờ một admin khác duyệt.', 'Waiting for another admin.')}</span>}
            </div>
          ) : (
            <p className="text-[13px] text-text-muted">
              {tr('Chưa đăng ký. Ví sẽ ký một thông điệp EIP-712 (không giao dịch, không phí) để chứng minh bạn giữ khoá.', 'Not registered. The wallet signs an EIP-712 message (no transaction, no fee) to prove you hold the key.')}
              {address && <> {tr('Ví đang kết nối:', 'Connected wallet:')} <span className="font-mono font-bold text-text-primary">{shortAddress(address)}</span></>}
            </p>
          )}
          {act.register.isError && <p role="alert" className="text-[12px] text-rose-600">{errorMessage(act.register.error, lang)}</p>}
        </div>
        {!wallets.isPending && !mine && (
          <Button size="sm" loading={act.register.isPending}
            onClick={() => act.register.mutate(undefined, { onSuccess: () => setNotice(tr('Đã gửi đăng ký. Nhờ một admin khác duyệt.', 'Registration sent. Ask another admin to approve it.')) })}>
            <Wallet className="w-3.5 h-3.5" />{tr('Ký và đăng ký ví', 'Sign and register')}
          </Button>
        )}
        {mine && mine.state !== 'revoked' && (
          <Button size="sm" variant="secondary" onClick={() => setRevoke(mine)}><ShieldOff className="w-3.5 h-3.5" />{tr('Thu hồi', 'Revoke')}</Button>
        )}
      </div>

      {/* registry */}
      <div className={`${panel} overflow-hidden`}>
        <div className="flex items-center justify-between gap-2 px-5 py-3 border-b border-border-primary">
          <h2 className="text-sm font-extrabold text-text-primary">{tr('Sổ ví', 'Registry')}</h2>
          <button type="button" onClick={() => wallets.refetch()} aria-label={tr('Tải lại', 'Reload')} className="p-1.5 rounded-lg text-text-muted hover:text-text-primary hover:bg-bg-secondary cursor-pointer">
            <RefreshCw className={`w-4 h-4 ${wallets.isFetching ? 'motion-safe:animate-spin' : ''}`} />
          </button>
        </div>
        {!!actionError && <p role="alert" className="px-5 pt-3 text-[12px] text-rose-600">{errorMessage(actionError, lang)}</p>}
        {wallets.isError && (
          <div role="alert" className="p-5 text-[13px] text-text-muted space-y-2">
            <p>{errorMessage(wallets.error, lang)}</p>
            <button type="button" onClick={() => wallets.refetch()} className="font-bold text-brand-cobalt cursor-pointer">{tr('Thử lại', 'Retry')}</button>
          </div>
        )}
        {wallets.isPending && <div className="p-5 space-y-2" aria-busy="true">{[0, 1].map((i) => <div key={i} className="h-10 rounded-xl bg-bg-secondary motion-safe:animate-pulse" />)}</div>}
        {wallets.data && others.length === 0 && <p className="p-5 text-[13px] text-text-muted">{tr('Chưa có ví nào khác trong sổ.', 'No other wallets in the registry yet.')}</p>}
        {others.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-[12px] text-text-primary">
              <caption className="sr-only">{tr('Ví trọng tài đã đăng ký', 'Registered arbiter wallets')}</caption>
              <thead>
                <tr className="text-left text-text-muted">
                  <th scope="col" className="px-5 py-2 font-bold">{tr('Địa chỉ', 'Address')}</th>
                  <th scope="col" className="px-3 py-2 font-bold">{tr('Tài khoản', 'Account')}</th>
                  <th scope="col" className="px-3 py-2 font-bold">{tr('Trạng thái', 'State')}</th>
                  <th scope="col" className="px-3 py-2 font-bold">{tr('Hiệu lực', 'Valid')}</th>
                  <th scope="col" className="px-5 py-2"><span className="sr-only">{tr('Thao tác', 'Actions')}</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-primary">
                {others.map((w) => {
                  const st = walletStateLabel(lang, w.state);
                  const own = w.account_id === me;
                  return (
                    <tr key={w.id}>
                      <td className="px-5 py-2.5"><CopyValue lang={lang} value={w.address} display={shortAddress(w.address)} /></td>
                      <td className="px-3 py-2.5 font-mono text-text-muted">{w.account_id.slice(0, 8)}{own && ` (${tr('bạn', 'you')})`}</td>
                      <td className="px-3 py-2.5"><Chip tone={st.tone}>{st.text}</Chip></td>
                      <td className="px-3 py-2.5 text-text-muted whitespace-nowrap">
                        {w.valid_from ? formatDayTime(w.valid_from) : tr(`đăng ký ${formatDayTime(w.registered_at)}`, `registered ${formatDayTime(w.registered_at)}`)}
                        {w.revoked_at && ` → ${formatDayTime(w.revoked_at)}`}
                      </td>
                      <td className="px-5 py-2.5 text-right whitespace-nowrap space-x-2">
                        {admin && w.state === 'pending' && !own && (
                          <Button size="sm" loading={act.approve.isPending && act.approve.variables === w.id}
                            onClick={() => act.approve.mutate(w.id, { onSuccess: () => setNotice(tr('Đã duyệt ví. Ví ký được từ bây giờ.', 'Wallet approved. It can sign from now on.')) })}>
                            <ShieldCheck className="w-3.5 h-3.5" />{tr('Duyệt', 'Approve')}
                          </Button>
                        )}
                        {admin && w.state !== 'revoked' && (
                          <Button size="sm" variant="ghost" onClick={() => setRevoke(w)}>{tr('Thu hồi', 'Revoke')}</Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {revoke && (
        <Dialog title={tr('Thu hồi ví trọng tài?', 'Revoke this arbiter wallet?')} onClose={() => setRevoke(null)}
          actions={<>
            <button type="button" className={DIALOG_BTN.cancel} onClick={() => setRevoke(null)}>{tr('Huỷ', 'Cancel')}</button>
            <button type="button" className={DIALOG_BTN.danger} disabled={act.revoke.isPending}
              onClick={() => act.revoke.mutate(revoke.id, { onSuccess: () => { setRevoke(null); setNotice(tr('Đã thu hồi ví.', 'Wallet revoked.')); } })}>
              {tr('Thu hồi', 'Revoke')}
            </button>
          </>}>
          <p className="text-sm text-text-muted">
            <span className="font-mono font-bold text-text-primary">{shortAddress(revoke.address)}</span>{' '}
            {tr('sẽ không ký được quyết định mới. Không hoàn tác được; muốn dùng lại phải đăng ký lại và được duyệt lại. Quyết định đã ký trước lúc này vẫn hợp lệ.', 'can no longer sign new rulings. This cannot be undone; to use it again, register and get approved again. Rulings signed before now stay valid.')}
          </p>
        </Dialog>
      )}
    </section>
  );
}
