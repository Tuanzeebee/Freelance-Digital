'use client';

// The account's linked wallets (ADR-029): link another MetaMask / OKX / Core wallet by signing a
// SIWE message bound to this account, and unlink one. Brands and the Privy embedded wallet come
// from useLinkedWalletBrands (ADR-028); the server decides what may be unlinked.
import React, { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAccount, useConnect, useSignMessage, useSwitchAccount, useSwitchChain } from 'wagmi';
import { CheckCircle2, Download, Loader2, Plus, Star, Trash2, X } from 'lucide-react';

import { ApiError, errorMessage } from '../../../lib/api';
import { linkWallet, unlinkWallet, useSession } from '../../../lib/session';
import { CHAIN } from '../../../lib/wagmi';
import { dropWalletParam, installedWalletProviders, LINK_WALLET_PARAM, pickWallets, urlWithWallet, walletFromUrl, type SupportedWallet } from '../../../lib/wallets';
import { rememberWalletBrand, type WalletKind } from '../../../lib/walletBrand';
import { useWalletDiscovery } from '../../../lib/walletDiscovery';
import WalletBrandIcon, { walletBrandNames } from '../shared/WalletBrandIcon';
import WalletInstallGuide from '../shared/WalletInstallGuide';

interface LinkedWalletsPanelProps {
  lang: 'VN' | 'EN';
  walletBrands?: Record<string, WalletKind>;
}

const WALLET_ERRORS: Record<string, [string, string]> = {
  WALLET_ALREADY_LINKED: [
    'Ví này đã liên kết với một tài khoản Prova khác. Hãy chọn địa chỉ khác trong ví rồi thử lại.',
    'This wallet is linked to another Prova account. Pick another address in your wallet and try again.',
  ],
  WALLET_LAST_CREDENTIAL: [
    'Đây là cách đăng nhập duy nhất của tài khoản. Hãy liên kết ví khác hoặc thêm phương thức đăng nhập trước khi gỡ.',
    'This is the only way to sign in to this account. Link another wallet or sign-in method before unlinking it.',
  ],
  WALLET_EMBEDDED_LOCKED: [
    'Ví nhúng Privy gắn với phương thức đăng nhập Google/GitHub/email nên không gỡ được.',
    'The Privy embedded wallet belongs to your Google/GitHub/email sign-in and cannot be unlinked.',
  ],
  SIWE_EXPIRED: ['Thông điệp ký đã hết hạn. Hãy thử liên kết lại.', 'The sign-in message expired. Please link again.'],
  SIWE_NONCE_INVALID: ['Thông điệp ký đã được dùng hoặc hết hạn. Hãy thử liên kết lại.', 'The message was already used or expired. Please link again.'],
  RATE_LIMITED: ['Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút.', 'Too many attempts, please try again in a few minutes.'],
};

const short = (address: string) => `${address.slice(0, 6)}…${address.slice(-4)}`;
const requestedWallet = () => walletFromUrl(LINK_WALLET_PARAM);

export default function LinkedWalletsPanel({ lang, walletBrands = {} }: LinkedWalletsPanelProps) {
  const vn = lang === 'VN';
  const tr = (a: string, b: string) => (vn ? a : b);
  const session = useSession();
  const qc = useQueryClient();
  useWalletDiscovery(installedWalletProviders);
  const { address, connector: activeConnector } = useAccount();
  const { connectAsync, connectors } = useConnect();
  const { switchAccountAsync } = useSwitchAccount();
  const { switchChainAsync } = useSwitchChain();
  const { signMessageAsync } = useSignMessage();

  // The wallet whose install page was opened (or requested by the URL after a reload).
  const [installing, setInstalling] = useState<SupportedWallet | undefined>(requestedWallet);
  const [adding, setAdding] = useState(() => !!installing);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const inFlight = useRef(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => dropWalletParam(LINK_WALLET_PARAM), []);

  if (!session) return null;
  const accountId = session.accountId;
  const info = session.walletInfo ?? {};
  const rows = session.wallets
    .map(addr => ({ address: addr, id: info[addr]?.id ?? '', type: info[addr]?.type, linkedAt: info[addr]?.linkedAt, primary: !!info[addr]?.primary }))
    .sort((a, b) => Number(b.primary) - Number(a.primary) || (a.linkedAt ?? '').localeCompare(b.linkedAt ?? ''));

  const describe = (e: unknown) => {
    const known = e instanceof ApiError ? WALLET_ERRORS[e.code] : undefined;
    return known ? known[vn ? 0 : 1] : errorMessage(e, lang);
  };

  async function run(key: string, fn: () => Promise<string>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(key);
    setError('');
    setNotice('');
    try {
      setNotice(await fn());
      await qc.invalidateQueries({ queryKey: ['profiles', 'overview', accountId] });
    } catch (e) {
      setError(describe(e));
    } finally {
      inFlight.current = false;
      setBusy(null);
    }
  }

  // The address the extension hands over is the one it has selected, on Fuji.
  async function connectedAddress(connector: (typeof connectors)[number]): Promise<`0x${string}`> {
    if (activeConnector?.id === connector.id && address) {
      await switchChainAsync({ connector, chainId: CHAIN.id });
      return address;
    }
    try {
      const res = await connectAsync({ connector, chainId: CHAIN.id });
      if (res.chainId !== CHAIN.id) await switchChainAsync({ connector, chainId: CHAIN.id });
      return res.accounts[0];
    } catch (e) {
      // Connected earlier but not the current connection: make it current.
      if ((e as Error).name !== 'ConnectorAlreadyConnectedError') throw e;
      const res = await switchAccountAsync({ connector });
      await switchChainAsync({ connector, chainId: CHAIN.id });
      return res.accounts[0];
    }
  }

  const link = (wallet: SupportedWallet, connector: (typeof connectors)[number]) => run(wallet.id, async () => {
    const account = await connectedAddress(connector);
    if (session.wallets.includes(account.toLowerCase())) {
      throw new Error(tr(
        `Ví ${short(account)} đã liên kết với tài khoản của bạn. Để thêm ví khác, hãy chọn địa chỉ khác trong ${wallet.name} rồi thử lại.`,
        `${short(account)} is already linked to your account. To add another, select a different address in ${wallet.name} and try again.`,
      ));
    }
    await linkWallet(account, CHAIN.id, (message) => signMessageAsync({ message, account, connector }), wallet.id);
    rememberWalletBrand(accountId, account, wallet.id);
    setAdding(false);
    setInstalling(undefined);
    return tr(`Đã liên kết ví ${short(account)}.`, `Linked wallet ${short(account)}.`);
  });

  const unlink = (row: (typeof rows)[number]) => run('unlink:' + row.id, async () => {
    await unlinkWallet(row.id, row.address);
    setConfirming(null);
    return tr(`Đã gỡ ví ${short(row.address)}.`, `Unlinked wallet ${short(row.address)}.`);
  });

  const choices = pickWallets(connectors);
  const rowCls = 'flex items-center gap-3 rounded-xl border border-border-primary p-3';
  const smallBtn = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';

  return <section aria-label={tr('Ví đã liên kết', 'Linked wallets')} className="space-y-3 p-4 bg-bg-card rounded-2xl border border-border-primary">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h3 className="text-sm font-extrabold text-text-primary">{tr('Ví đã liên kết với tài khoản', 'Wallets linked to your account')} <span className="text-text-muted font-bold">({rows.length})</span></h3>
      {!adding && <button onClick={() => { setAdding(true); setError(''); setNotice(''); }} disabled={!!busy}
        className={`${smallBtn} border-brand-cobalt/30 text-brand-cobalt hover:bg-brand-cobalt hover:text-white`}>
        <Plus className="w-3.5 h-3.5" />{tr('Liên kết ví mới', 'Link a new wallet')}
      </button>}
    </div>

    {notice && <p role="status" className="flex items-center gap-2 text-xs font-bold text-emerald-600 dark:text-emerald-400"><CheckCircle2 className="w-4 h-4 shrink-0" />{notice}</p>}
    {error && <p role="alert" className="text-xs font-bold text-rose-600">{error}</p>}

    {adding && <div className="space-y-2 p-3 rounded-xl bg-bg-secondary/60 border border-border-primary">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-extrabold text-text-primary">{tr('Chọn ví để liên kết', 'Choose a wallet to link')}</p>
        <button onClick={() => setAdding(false)} disabled={!!busy} aria-label={tr('Đóng', 'Close')} className="p-1 rounded-lg text-text-muted hover:bg-bg-card cursor-pointer disabled:opacity-50"><X className="w-4 h-4" /></button>
      </div>
      {choices.map(({ wallet, connector }) => connector
        ? <button key={wallet.id} onClick={() => link(wallet, connector)} disabled={!!busy} className={`${rowCls} w-full bg-bg-card hover:border-brand-cobalt text-left cursor-pointer disabled:opacity-50`}>
            <WalletBrandIcon brand={wallet.id} className="w-6 h-6" />
            <span className="flex-1 text-sm font-extrabold text-text-primary">{wallet.name}</span>
            {busy === wallet.id ? <Loader2 className="w-4 h-4 animate-spin text-brand-cobalt" /> : <span className="text-[10px] font-bold uppercase text-emerald-600">{tr('Đã cài', 'Detected')}</span>}
          </button>
        : <a key={wallet.id} href={wallet.installUrl} target="_blank" rel="noopener noreferrer" className={`${rowCls} bg-bg-card hover:border-brand-cobalt`}
            onClick={event => {
              // Installed meanwhile (discovery has not re-rendered yet): link instead of reopening the store.
              const fresh = pickWallets(connectors).find(choice => choice.wallet.id === wallet.id)?.connector;
              if (fresh) { event.preventDefault(); void link(wallet, fresh); return; }
              if (installing?.id === wallet.id) { event.preventDefault(); window.dispatchEvent(new Event('eip6963:requestProvider')); return; }
              setInstalling(wallet);
            }}>
            <WalletBrandIcon brand={wallet.id} className="w-6 h-6" />
            <span className="flex-1 text-sm font-extrabold text-text-primary">{wallet.name}</span>
            <span className="text-[10px] font-bold uppercase text-text-muted inline-flex items-center gap-1"><Download className="w-3.5 h-3.5" />{installing?.id === wallet.id ? tr('Đang chờ ví', 'Waiting for wallet') : tr('Cài đặt', 'Install')}</span>
          </a>)}
      {installing && !choices.find(choice => choice.wallet.id === installing.id)?.connector &&
        <WalletInstallGuide wallet={installing} reloadHref={urlWithWallet(LINK_WALLET_PARAM, installing)} lang={lang} />}
      <p className="text-[11px] text-text-muted leading-relaxed">{tr(
        'Ví sẽ liên kết địa chỉ đang được chọn trong tiện ích. Bạn chỉ ký một thông điệp chứng minh sở hữu ví: không tốn phí gas, không có giao dịch nào được gửi.',
        'The address currently selected in the extension is linked. You only sign a message proving you own it: no gas fee, no transaction is sent.',
      )}</p>
    </div>}

    {!rows.length && <p className="text-xs text-text-muted">{tr('Chưa có ví liên kết.', 'No linked wallets.')}</p>}
    <ul className="space-y-2">
      {rows.map(row => {
        const brand = walletBrands[row.address] ?? row.type;
        const embedded = brand === 'embedded';
        return <li key={row.address} className={`${rowCls} flex-wrap`}>
          <WalletBrandIcon brand={brand} />
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-2 text-xs font-bold mb-1">
              {brand ? walletBrandNames[brand] : tr('Ví Web3', 'Web3 wallet')}
              {row.primary && <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-brand-cobalt/10 text-brand-cobalt text-[10px]"><Star className="w-3 h-3" />{tr('Ví chính', 'Primary')}</span>}
            </p>
            <p className="font-mono text-sm break-all">{row.address}</p>
            {row.linkedAt && <p className="text-[10.5px] text-text-muted mt-0.5">{tr('Liên kết ngày', 'Linked on')} {new Date(row.linkedAt).toLocaleDateString(vn ? 'vi-VN' : 'en-US')}</p>}
            {embedded && <p className="text-[10.5px] text-text-muted mt-0.5">{tr('Ví nhúng của phương thức đăng nhập Privy, không gỡ được.', 'Embedded wallet of your Privy sign-in; it cannot be unlinked.')}</p>}
          </div>
          {!embedded && row.id && (confirming === row.id
            ? <div className="flex items-center gap-2 w-full sm:w-auto">
                <span className="text-[11px] text-text-muted">{row.primary ? tr('Gỡ ví chính? Ví liên kết sớm nhất còn lại sẽ thành ví chính.', 'Unlink the primary wallet? The oldest remaining wallet becomes primary.') : tr('Gỡ ví này?', 'Unlink this wallet?')}</span>
                <button onClick={() => setConfirming(null)} disabled={!!busy} className={`${smallBtn} border-border-primary text-text-muted hover:bg-bg-secondary`}>{tr('Huỷ', 'Cancel')}</button>
                <button onClick={() => unlink(row)} disabled={!!busy} className={`${smallBtn} border-rose-500/40 bg-rose-600 text-white hover:bg-rose-700`}>
                  {busy === 'unlink:' + row.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}{tr('Gỡ ví', 'Unlink')}
                </button>
              </div>
            : <button onClick={() => { setConfirming(row.id); setError(''); setNotice(''); }} disabled={!!busy} aria-label={`${tr('Gỡ ví', 'Unlink wallet')} ${row.address}`}
                className={`${smallBtn} border-border-primary text-rose-600 hover:bg-rose-500/10`}>
                <Trash2 className="w-3.5 h-3.5" />{tr('Gỡ', 'Unlink')}
              </button>)}
        </li>;
      })}
    </ul>
  </section>;
}
