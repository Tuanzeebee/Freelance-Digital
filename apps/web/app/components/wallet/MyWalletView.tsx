"use client";

import React, { useState, useEffect } from 'react';
import { 
  Wallet, 
  CheckCircle, 
  ArrowUpRight, 
  ArrowDownLeft, 
  ArrowRightLeft,
  ShieldCheck,
  Building,
  RefreshCw,
  X,
  CheckCircle2
} from 'lucide-react';
import DepositFunds from './DepositFunds';
import { LiveWalletCard, PrivyWalletCard } from './LiveWalletCard';
import { PRIVY_ENABLED } from '@/lib/privy';
import TransactionHistory, { TransactionRecord } from './TransactionHistory';
import CryptoConverter from './CryptoConverter';
import SecuritySettings from './SecuritySettings';

interface MyWalletViewProps {
  lang: 'VN' | 'EN';
  theme?: 'light' | 'dark';
}

interface AssetItem {
  id: string;
  name: string;
  symbol: string;
  iconBg: string;
  iconText: string;
  iconColor: string;
  balance: number;
  priceUSD: number;
  networks: string[];
  isHot?: boolean;
}

// Privy hooks only exist under PRIVY_ENABLED; the embedded wallet card is the sole user of them here.
const WalletCard = PRIVY_ENABLED ? PrivyWalletCard : LiveWalletCard;

export default function MyWalletView({ lang = 'VN', theme = 'light' }: MyWalletViewProps) {
  const isVN = lang === 'VN';

  // State: Assets and Balances
  const [assets, setAssets] = useState<AssetItem[]>([
    {
      id: 'usdc',
      name: 'USD Coin',
      symbol: 'USDC',
      iconBg: 'bg-emerald-500/10 dark:bg-emerald-500/20',
      iconText: '$',
      iconColor: 'text-emerald-600 dark:text-emerald-400',
      balance: 1245.50,
      priceUSD: 1.00,
      networks: ['Arbitrum One', 'Base', 'Ethereum (ERC20)', 'Polygon', 'Avalanche C-Chain'],
      isHot: true
    },
    {
      id: 'eth',
      name: 'Ethereum',
      symbol: 'ETH',
      iconBg: 'bg-blue-500/10 dark:bg-blue-500/20',
      iconText: 'Ξ',
      iconColor: 'text-[#0052FF] dark:text-[#3B82F6]',
      balance: 0.0789,
      priceUSD: 3105.25,
      networks: ['Arbitrum One', 'Base', 'Ethereum Mainnet', 'Optimism'],
      isHot: true
    },
    {
      id: 'prova',
      name: 'PROVA Governance Token',
      symbol: 'PROVA',
      iconBg: 'bg-indigo-500/10 dark:bg-indigo-500/20',
      iconText: 'P',
      iconColor: 'text-indigo-600 dark:text-indigo-400',
      balance: 3250.00,
      priceUSD: 0.297,
      networks: ['Arbitrum One', 'Polygon PoS', 'BNB Chain'],
      isHot: true
    },
    {
      id: 'usdt',
      name: 'Tether USD',
      symbol: 'USDT',
      iconBg: 'bg-teal-500/10 dark:bg-teal-500/20',
      iconText: '₮',
      iconColor: 'text-teal-600 dark:text-teal-400',
      balance: 500.00,
      priceUSD: 1.00,
      networks: ['Arbitrum One', 'BNB Smart Chain', 'Polygon', 'Tron (TRC20)']
    },
    {
      id: 'avax',
      name: 'Avalanche',
      symbol: 'AVAX',
      iconBg: 'bg-rose-500/10 dark:bg-rose-500/20',
      iconText: 'A',
      iconColor: 'text-rose-600 dark:text-rose-400',
      balance: 12.50,
      priceUSD: 28.40,
      networks: ['Avalanche C-Chain']
    }
  ]);

  // Transaction history
  const [transactions, setTransactions] = useState<TransactionRecord[]>([
    {
      id: 'tx-101',
      type: 'deposit',
      asset: 'USDC',
      amount: 500.00,
      usdValue: 500.00,
      networkOrMethod: 'VietQR Banking (Techcombank)',
      status: 'completed',
      txHash: '0x8f2a...c4b1',
      timestamp: '23/09/2026 14:20',
      destinationOrSource: 'VietQR / Napas 24/7'
    },
    {
      id: 'tx-102',
      type: 'escrow_release',
      asset: 'USDC',
      amount: 450.00,
      usdValue: 450.00,
      networkOrMethod: 'Smart Contract Escrow (L2)',
      status: 'completed',
      txHash: '0x3e11...99a2',
      timestamp: '22/09/2026 18:45',
      destinationOrSource: 'Contract #MS-8812 Release'
    },
    {
      id: 'tx-103',
      type: 'withdraw',
      asset: 'USDC',
      amount: 200.00,
      usdValue: 200.00,
      networkOrMethod: 'Arbitrum One',
      status: 'completed',
      txHash: '0x71C8...38A9',
      timestamp: '20/09/2026 09:12',
      destinationOrSource: '0x71C8A942E...b8F2c38A9'
    },
    {
      id: 'tx-104',
      type: 'deposit',
      asset: 'ETH',
      amount: 0.05,
      usdValue: 155.26,
      networkOrMethod: 'Base L2',
      status: 'completed',
      txHash: '0x1b44...ee29',
      timestamp: '18/09/2026 16:30',
      destinationOrSource: 'MetaMask External Wallet'
    }
  ]);

  // UI States
  const [showBalances, setShowBalances] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('prova_wallet_balance_visible');
      return saved !== null ? JSON.parse(saved) : true;
    } catch {
      return true;
    }
  });

  useEffect(() => {
    const handleSync = (e: Event) => {
      if (e instanceof CustomEvent && typeof e.detail === 'boolean') {
        setShowBalances(e.detail);
      }
    };
    window.addEventListener('prova_balance_visibility_change', handleSync);
    return () => window.removeEventListener('prova_balance_visibility_change', handleSync);
  }, []);

  const [toastMessage, setToastMessage] = useState<{ text: string; type: 'success' | 'info' | 'error' } | null>(null);

  // Modals
  const [isDepositModalOpen, setIsDepositModalOpen] = useState(false);
  const [isWithdrawModalOpen, setIsWithdrawModalOpen] = useState(false);
  const [isTransferModalOpen, setIsTransferModalOpen] = useState(false);

  // Deposit Form State
  const [depositAsset, setDepositAsset] = useState<string>('USDC');
  const [depositNetwork, setDepositNetwork] = useState<string>('Arbitrum One');

  // Withdraw Form State
  const [withdrawMethod, setWithdrawMethod] = useState<'crypto' | 'bank'>('crypto');
  const [withdrawAsset, setWithdrawAsset] = useState<string>('USDC');
  const [withdrawNetwork, setWithdrawNetwork] = useState<string>('Arbitrum One');
  const [withdrawAddress, setWithdrawAddress] = useState<string>('');
  const [withdrawAmount, setWithdrawAmount] = useState<string>('');
  const [withdrawBankName, setWithdrawBankName] = useState<string>('Vietcombank');
  const [withdrawBankAccount, setWithdrawBankAccount] = useState<string>('');
  const [withdrawBankHolder, setWithdrawBankHolder] = useState<string>('');
  const [isProcessingWithdraw, setIsProcessingWithdraw] = useState(false);

  // Transfer Form State
  const [transferRecipient, setTransferRecipient] = useState<string>('');
  const [transferAsset, setTransferAsset] = useState<string>('USDC');
  const [transferAmount, setTransferAmount] = useState<string>('');
  const [isProcessingTransfer, setIsProcessingTransfer] = useState(false);

  // Helper Toast
  const triggerToast = (text: string, type: 'success' | 'info' | 'error' = 'success') => {
    setToastMessage({ text, type });
    setTimeout(() => setToastMessage(null), 4000);
  };

  // Calculations
  const totalAssetsUSD = assets.reduce((sum, a) => sum + (a.balance * a.priceUSD), 0);
  const ethRate = 3105.25;

  // Wallet address for deposit
  const currentDepositAddress = "0x71C8A942E16124578a1c8930c2c2f10b8F2c38A9";

  // Quick Open Handlers with Asset Prefilled
  const handleOpenDeposit = (selectedSymbol?: string) => {
    if (selectedSymbol) {
      setDepositAsset(selectedSymbol);
      const matched = assets.find(a => a.symbol === selectedSymbol);
      if (matched && matched.networks.length > 0) {
        setDepositNetwork(matched.networks[0]);
      }
    }
    setIsDepositModalOpen(true);
  };

  const handleOpenWithdraw = (selectedSymbol?: string) => {
    if (selectedSymbol) {
      setWithdrawAsset(selectedSymbol);
      const matched = assets.find(a => a.symbol === selectedSymbol);
      if (matched && matched.networks.length > 0) {
        setWithdrawNetwork(matched.networks[0]);
      }
    }
    setWithdrawAmount('');
    setIsWithdrawModalOpen(true);
  };

  // Execution: Submit Deposit
  const handleExecuteDeposit = (amountNumber: number, sourceName: string) => {
    setTimeout(() => {
      
      // Update balance
      setAssets(prev => prev.map(a => {
        if (a.symbol === depositAsset) {
          return { ...a, balance: a.balance + amountNumber };
        }
        return a;
      }));

      // Add to tx history
      const txHashStr = '0x' + Math.random().toString(16).substring(2, 10) + '...' + Math.random().toString(16).substring(2, 6);
      const newTx: TransactionRecord = {
        id: `tx-${Date.now()}`,
        type: 'deposit',
        asset: depositAsset,
        amount: amountNumber,
        usdValue: amountNumber * (assets.find(a => a.symbol === depositAsset)?.priceUSD || 1),
        networkOrMethod: sourceName,
        status: 'completed',
        txHash: txHashStr,
        timestamp: new Date().toLocaleString(isVN ? 'vi-VN' : 'en-US'),
        destinationOrSource: sourceName
      };

      setTransactions(prev => [newTx, ...prev]);
      setIsDepositModalOpen(false);

      // Trigger push notification to Notification Center
      window.dispatchEvent(new CustomEvent('prova_wallet_notification_push', {
        detail: {
          type: 'deposit_confirmed',
          title: isVN ? `Nạp +${amountNumber} ${depositAsset} thành công` : `Deposit +${amountNumber} ${depositAsset} Confirmed`,
          message: isVN 
            ? `Tài khoản ví của bạn đã được ghi nhận +${amountNumber} ${depositAsset} qua ${sourceName}.` 
            : `Your wallet balance has been credited with +${amountNumber} ${depositAsset} via ${sourceName}.`,
          asset: depositAsset,
          amount: amountNumber,
          usdValue: amountNumber * (assets.find(a => a.symbol === depositAsset)?.priceUSD || 1),
          network: sourceName,
          txHash: txHashStr
        }
      }));

      triggerToast(
        isVN 
          ? `Nạp thành công +${amountNumber} ${depositAsset}! Số dư đã được cập nhật.` 
          : `Successfully deposited +${amountNumber} ${depositAsset}! Balance updated.`,
        'success'
      );
    }, 1200);
  };

  // Execution: Submit Withdraw
  const handleExecuteWithdraw = (e: React.FormEvent) => {
    e.preventDefault();
    const amountNum = parseFloat(withdrawAmount);
    const targetAsset = assets.find(a => a.symbol === withdrawAsset);

    if (!amountNum || amountNum <= 0) {
      triggerToast(isVN ? 'Vui lòng nhập số lượng hợp lệ' : 'Please enter a valid amount', 'error');
      return;
    }

    if (!targetAsset || amountNum > targetAsset.balance) {
      triggerToast(isVN ? 'Số dư không đủ để thực hiện rút' : 'Insufficient balance', 'error');
      return;
    }

    if (withdrawMethod === 'crypto' && !withdrawAddress.trim()) {
      triggerToast(isVN ? 'Vui lòng nhập địa chỉ ví nhận' : 'Please enter destination address', 'error');
      return;
    }

    if (withdrawMethod === 'bank' && (!withdrawBankAccount.trim() || !withdrawBankHolder.trim())) {
      triggerToast(isVN ? 'Vui lòng nhập đầy đủ thông tin tài khoản ngân hàng' : 'Please enter bank details', 'error');
      return;
    }

    setIsProcessingWithdraw(true);
    setTimeout(() => {
      setIsProcessingWithdraw(false);

      // Deduct balance
      setAssets(prev => prev.map(a => {
        if (a.symbol === withdrawAsset) {
          return { ...a, balance: Math.max(0, a.balance - amountNum) };
        }
        return a;
      }));

      const networkText = withdrawMethod === 'crypto' ? withdrawNetwork : `${withdrawBankName} (${withdrawBankAccount})`;
      const txHashStr = '0x' + Math.random().toString(16).substring(2, 10) + '...' + Math.random().toString(16).substring(2, 6);

      // Add tx
      const newTx: TransactionRecord = {
        id: `tx-${Date.now()}`,
        type: 'withdraw',
        asset: withdrawAsset,
        amount: amountNum,
        usdValue: amountNum * (targetAsset?.priceUSD || 1),
        networkOrMethod: networkText,
        status: 'completed',
        txHash: txHashStr,
        timestamp: new Date().toLocaleString(isVN ? 'vi-VN' : 'en-US'),
        destinationOrSource: withdrawMethod === 'crypto' ? `${withdrawAddress.slice(0, 6)}...${withdrawAddress.slice(-4)}` : `${withdrawBankHolder} - ${withdrawBankName}`
      };

      setTransactions(prev => [newTx, ...prev]);
      setIsWithdrawModalOpen(false);

      // Trigger push notification to Notification Center
      window.dispatchEvent(new CustomEvent('prova_wallet_notification_push', {
        detail: {
          type: 'withdraw_completed',
          title: isVN ? `Rút -${amountNum} ${withdrawAsset} hoàn tất` : `Withdrawal -${amountNum} ${withdrawAsset} Completed`,
          message: isVN 
            ? `Lệnh rút ${amountNum} ${withdrawAsset} qua ${networkText} đã được hoàn tất On-Chain.` 
            : `Withdrawal of ${amountNum} ${withdrawAsset} via ${networkText} has been completed on-chain.`,
          asset: withdrawAsset,
          amount: amountNum,
          usdValue: amountNum * (targetAsset?.priceUSD || 1),
          network: networkText,
          txHash: txHashStr
        }
      }));

      triggerToast(
        isVN 
          ? `Lệnh rút ${amountNum} ${withdrawAsset} đã được xử lý thành công qua Smart Contract!` 
          : `Withdrawal of ${amountNum} ${withdrawAsset} processed successfully!`,
        'success'
      );
    }, 1400);
  };

  // Execution: Submit Internal Transfer
  const handleExecuteTransfer = (e: React.FormEvent) => {
    e.preventDefault();
    const amountNum = parseFloat(transferAmount);
    const targetAsset = assets.find(a => a.symbol === transferAsset);

    if (!amountNum || amountNum <= 0) {
      triggerToast(isVN ? 'Vui lòng nhập số tiền hợp lệ' : 'Please enter a valid amount', 'error');
      return;
    }

    if (!targetAsset || amountNum > targetAsset.balance) {
      triggerToast(isVN ? 'Số dư không đủ' : 'Insufficient balance', 'error');
      return;
    }

    if (!transferRecipient.trim()) {
      triggerToast(isVN ? 'Vui lòng nhập người nhận (Username / Email / Ví)' : 'Please enter recipient', 'error');
      return;
    }

    setIsProcessingTransfer(true);
    setTimeout(() => {
      setIsProcessingTransfer(false);

      setAssets(prev => prev.map(a => {
        if (a.symbol === transferAsset) {
          return { ...a, balance: a.balance - amountNum };
        }
        return a;
      }));

      const txHashStr = '0x' + Math.random().toString(16).substring(2, 10) + '...' + Math.random().toString(16).substring(2, 6);
      const newTx: TransactionRecord = {
        id: `tx-${Date.now()}`,
        type: 'transfer',
        asset: transferAsset,
        amount: amountNum,
        usdValue: amountNum * (targetAsset?.priceUSD || 1),
        networkOrMethod: 'Prova Internal Instant Transfer',
        status: 'completed',
        txHash: txHashStr,
        timestamp: new Date().toLocaleString(isVN ? 'vi-VN' : 'en-US'),
        destinationOrSource: transferRecipient
      };

      setTransactions(prev => [newTx, ...prev]);
      setIsTransferModalOpen(false);

      window.dispatchEvent(new CustomEvent('prova_wallet_notification_push', {
        detail: {
          type: 'deposit_confirmed',
          title: isVN ? `Chuyển P2P thành công` : `P2P Transfer Sent`,
          message: isVN 
            ? `Đã gửi ${amountNum} ${transferAsset} đến ${transferRecipient} (Phí 0 đồng).` 
            : `Sent ${amountNum} ${transferAsset} to ${transferRecipient} (Zero fee).`,
          asset: transferAsset,
          amount: amountNum,
          usdValue: amountNum * (targetAsset?.priceUSD || 1),
          network: 'Prova Instant P2P',
          txHash: txHashStr
        }
      }));

      triggerToast(
        isVN 
          ? `Đã chuyển ${amountNum} ${transferAsset} đến ${transferRecipient} (Phí 0 đồng)!` 
          : `Transferred ${amountNum} ${transferAsset} to ${transferRecipient} (Zero Fee)!`,
        'success'
      );
    }, 1000);
  };

  return (
    <div className="space-y-7 text-left">
      
      {/* ── TOAST ALERT NOTIFICATION ────────────────────────────────────────── */}
      {toastMessage && (
        <div className="fixed top-20 right-6 z-50 p-4 rounded-2xl bg-emerald-600 text-white shadow-xl shadow-emerald-600/30 flex items-center gap-3 border border-emerald-400/30 max-w-md animate-in slide-in-from-top-4 duration-300">
          <div className="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-4 h-4 text-white" />
          </div>
          <div className="flex-1 text-xs font-bold leading-relaxed">
            {toastMessage.text}
          </div>
          <button onClick={() => setToastMessage(null)} className="p-1 hover:bg-white/20 rounded-lg cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ── HEADER ROW ──────────────────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border-primary/60 pb-5">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white font-heading flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-2xl bg-brand-cobalt/10 text-brand-cobalt flex items-center justify-center">
                <Wallet className="w-5 h-5" />
              </div>
              <span>{isVN ? 'Ví của tôi' : 'My Wallet'}</span>
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
              {isVN ? 'Bảo mật On-Chain' : 'On-Chain Secured'}
            </span>
          </div>
          <p className="text-xs text-text-muted font-bold mt-1.5 max-w-xl">
            {isVN 
              ? 'Quản lý tài sản số, nạp rút tiền an toàn qua hợp đồng thông minh Layer-2 và chuyển đổi VietQR tiện lợi.' 
              : 'Manage digital assets, deposit & withdraw securely via Layer-2 smart contracts and instant bank gateway.'}
          </p>
        </div>

        {/* ── ACTION BUTTONS: NẠP / RÚT / CHUYỂN ────────────────────────────── */}
        <div className="flex items-center gap-2.5 self-start sm:self-auto flex-wrap">
          {/* NÚT NẠP TIỀN */}
          <button 
            id="btn-wallet-deposit"
            onClick={() => handleOpenDeposit()}
            className="flex items-center gap-2 px-4 sm:px-5 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow-md shadow-emerald-600/25 transition-all active:scale-95 cursor-pointer group"
          >
            <ArrowDownLeft className="w-4 h-4 group-hover:translate-y-0.5 group-hover:-translate-x-0.5 transition-transform" />
            <span>{isVN ? 'Nạp tiền (Deposit)' : 'Deposit'}</span>
          </button>

          {/* NÚT RÚT TIỀN */}
          <button 
            id="btn-wallet-withdraw"
            onClick={() => handleOpenWithdraw()}
            className="flex items-center gap-2 px-4 sm:px-5 py-2.5 rounded-2xl bg-white dark:bg-[#161F2E] hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-xs font-extrabold shadow-sm hover:shadow-md transition-all active:scale-95 cursor-pointer group"
          >
            <ArrowUpRight className="w-4 h-4 text-rose-500 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 transition-transform" />
            <span>{isVN ? 'Rút tiền (Withdraw)' : 'Withdraw'}</span>
          </button>

          {/* NÚT CHUYỂN TIỀN */}
          <button 
            id="btn-wallet-transfer"
            onClick={() => {
              setTransferAmount('');
              setTransferRecipient('');
              setIsTransferModalOpen(true);
            }}
            className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-2xl bg-brand-cobalt/10 hover:bg-brand-cobalt/15 text-brand-cobalt border border-brand-cobalt/20 text-xs font-extrabold transition-all active:scale-95 cursor-pointer"
          >
            <ArrowRightLeft className="w-3.5 h-3.5" />
            <span>{isVN ? 'Chuyển P2P' : 'Transfer'}</span>
          </button>
        </div>
      </div>

      {/* ── OVERVIEW METRICS & CHART ────────────────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        
        {/* ESTIMATED ASSETS SUMMARY CARD (WALLET BALANCE COMPONENT) */}
        <WalletCard
          lang={lang}
          theme={theme}
          totalUSD={totalAssetsUSD}
          ethRate={ethRate}
          variant="gradient"
          onDepositClick={() => handleOpenDeposit()}
          onWithdrawClick={() => handleOpenWithdraw()}
          onTransferClick={() => {
            setTransferAmount('');
            setTransferRecipient('');
            setIsTransferModalOpen(true);
          }}
          className="lg:col-span-2"
        />

        {/* 3 DETAIL STATUS BOXES */}
        <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 gap-3 sm:gap-3.5">
          <div className="rounded-2xl bg-white dark:bg-[#121824] p-3.5 sm:p-4 border border-slate-200 dark:border-slate-800 flex items-center gap-3.5 shadow-sm min-w-0">
            <div className="w-10 h-10 rounded-xl bg-brand-cobalt/10 text-brand-cobalt flex items-center justify-center shrink-0">
              <Wallet className="w-5 h-5" />
            </div>
            <div className="text-left min-w-0 flex-1">
              <p className="text-[10px] font-extrabold uppercase text-slate-400 dark:text-slate-500 tracking-wider truncate">
                {isVN ? 'Số dư ví khả dụng' : 'Available Balance'}
              </p>
              <p className="text-sm font-extrabold text-slate-900 dark:text-white mt-0.5 truncate">
                {showBalances ? `${(totalAssetsUSD - 1120).toLocaleString('en-US', { minimumFractionDigits: 2 })} USD` : '••••••'}
              </p>
              <p className="text-[9px] font-bold text-emerald-600 dark:text-emerald-400 leading-tight truncate">
                {isVN ? 'Sẵn sàng nạp / rút / chi trả' : 'Ready to withdraw/spend'}
              </p>
            </div>
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#121824] p-3.5 sm:p-4 border border-slate-200 dark:border-slate-800 flex items-center gap-3.5 shadow-sm min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="text-left min-w-0 flex-1">
              <p className="text-[10px] font-extrabold uppercase text-slate-400 dark:text-slate-500 tracking-wider truncate">
                {isVN ? 'Đang khóa Escrow' : 'In Escrow'}
              </p>
              <p className="text-sm font-extrabold text-amber-600 dark:text-amber-400 mt-0.5 truncate">
                {showBalances ? '1,120.00 USD' : '••••••'}
              </p>
              <p className="text-[9px] font-bold text-slate-400 dark:text-slate-500 leading-tight truncate">
                {isVN ? 'Khóa bảo đảm theo hợp đồng' : 'Secured under smart contracts'}
              </p>
            </div>
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#121824] p-3.5 sm:p-4 border border-slate-200 dark:border-slate-800 flex items-center gap-3.5 shadow-sm min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <CheckCircle className="w-5 h-5" />
            </div>
            <div className="text-left min-w-0 flex-1">
              <p className="text-[10px] font-extrabold uppercase text-slate-400 dark:text-slate-500 tracking-wider truncate">
                {isVN ? 'Đã nhận từ dự án' : 'Earned Revenue'}
              </p>
              <p className="text-sm font-extrabold text-slate-900 dark:text-white mt-0.5 truncate">
                {showBalances ? '2,340.20 USD' : '••••••'}
              </p>
              <p className="text-[9px] font-bold text-slate-400 dark:text-slate-500 leading-tight truncate">
                {isVN ? 'Thu nhập qua milestone' : 'Cumulative milestones'}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* ── BẢNG TÀI SẢN (ASSETS TABLE VỚI CÁC NÚT NẠP/RÚT TỪNG DÒNG) ───────── */}
      <div className="rounded-3xl bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-100 flex items-center gap-2">
              <span>{isVN ? 'Danh sách Tài sản số' : 'Crypto & Digital Assets'}</span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                {assets.length}
              </span>
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <button 
              onClick={() => handleOpenDeposit()}
              className="px-3 py-1.5 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs font-extrabold border border-emerald-500/20 transition-all flex items-center gap-1 cursor-pointer"
            >
              <ArrowDownLeft className="w-3.5 h-3.5" />
              <span>{isVN ? '+ Nạp Token' : '+ Deposit'}</span>
            </button>
            <button 
              onClick={() => handleOpenWithdraw()}
              className="px-3 py-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-extrabold border border-rose-500/20 transition-all flex items-center gap-1 cursor-pointer"
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
              <span>{isVN ? 'Rút Token' : 'Withdraw'}</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto w-full">
          <table className="w-full min-w-[620px] text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-[#10141F] text-[10px] font-extrabold uppercase text-slate-400 dark:text-slate-500 tracking-wider">
                <th className="py-4 px-5">{isVN ? 'Tài sản' : 'Asset'}</th>
                <th className="py-4 px-4 text-right">{isVN ? 'Số dư' : 'Balance'}</th>
                <th className="py-4 px-4 text-right">{isVN ? 'Giá (USD)' : 'Price (USD)'}</th>
                <th className="py-4 px-4 text-right">{isVN ? 'Tổng giá trị (USD)' : 'Total Value'}</th>
                <th className="py-4 px-5 text-right">{isVN ? 'Thao tác nhanh' : 'Quick Actions'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs font-bold text-slate-700 dark:text-slate-300">
              {assets.map((asset) => {
                const totalVal = asset.balance * asset.priceUSD;

                return (
                  <tr key={asset.id} className="hover:bg-slate-50/70 dark:hover:bg-[#161D2E] transition-colors">
                    
                    {/* ASSET NAME & LOGO */}
                    <td className="py-4 px-5">
                      <div className="flex items-center gap-3">
                        <div className={`w-9 h-9 rounded-2xl ${asset.iconBg} ${asset.iconColor} flex items-center justify-center font-extrabold text-sm shrink-0 border border-slate-200/50 dark:border-slate-700/50 shadow-xs`}>
                          {asset.iconText}
                        </div>
                        <div>
                          <div className="flex items-center gap-1.5">
                            <p className="font-extrabold text-slate-900 dark:text-white">{asset.name}</p>
                            {asset.isHot && (
                              <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-blue-500/10 text-brand-cobalt border border-blue-500/20">
                                HOT
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 text-[10px] text-text-muted mt-0.5">
                            <span className="font-mono font-bold text-slate-500 dark:text-slate-400">{asset.symbol}</span>
                            <span>•</span>
                            <span className="truncate max-w-[140px] sm:max-w-none">{asset.networks.join(', ')}</span>
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* BALANCE */}
                    <td className="py-4 px-4 text-right font-mono font-bold text-slate-900 dark:text-white">
                      {showBalances 
                        ? (asset.symbol === 'ETH' ? asset.balance.toFixed(4) : asset.balance.toLocaleString('en-US', { minimumFractionDigits: 2 }))
                        : '••••'}
                      <span className="text-[10px] text-text-muted ml-1">{asset.symbol}</span>
                    </td>

                    {/* PRICE */}
                    <td className="py-4 px-4 text-right font-mono text-slate-500 dark:text-slate-400">
                      ${asset.priceUSD.toLocaleString('en-US', { minimumFractionDigits: asset.priceUSD < 1 ? 3 : 2 })}
                    </td>

                    {/* VALUE */}
                    <td className="py-4 px-4 text-right font-mono font-extrabold text-brand-cobalt dark:text-blue-400">
                      ${showBalances ? totalVal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '••••'}
                    </td>

                    {/* ACTIONS: NẠP / RÚT CHO RIÊNG TOKEN NÀY */}
                    <td className="py-4 px-5 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => handleOpenDeposit(asset.symbol)}
                          className="px-2.5 py-1 rounded-xl bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:hover:bg-emerald-900/50 text-emerald-600 dark:text-emerald-400 text-[11px] font-bold transition-all cursor-pointer active:scale-95 flex items-center gap-1"
                          title={`Nạp ${asset.symbol}`}
                        >
                          <ArrowDownLeft className="w-3 h-3" />
                          <span>{isVN ? 'Nạp' : 'Deposit'}</span>
                        </button>

                        <button
                          onClick={() => handleOpenWithdraw(asset.symbol)}
                          className="px-2.5 py-1 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-[11px] font-bold transition-all cursor-pointer active:scale-95 flex items-center gap-1"
                          title={`Rút ${asset.symbol}`}
                        >
                          <ArrowUpRight className="w-3 h-3 text-rose-500" />
                          <span>{isVN ? 'Rút' : 'Withdraw'}</span>
                        </button>
                      </div>
                    </td>

                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* ── BỘ QUY ĐỔI GIÁ TRỊ CRYPTO SANG TIỀN PHÁP ĐỊNH (CRYPTO CONVERTER) ─ */}
      <CryptoConverter
        lang={lang}
        theme={theme}
        walletBalanceUSD={totalAssetsUSD}
        availableAssets={assets.map(a => ({
          symbol: a.symbol,
          balance: a.balance,
          priceUSD: a.priceUSD,
          name: a.name
        }))}
      />

      {/* ── LỊCH SỬ GIAO DỊCH NẠP / RÚT / KÝ QUỸ (TRANSACTION HISTORY COMPONENT) ──────── */}
      <TransactionHistory
        lang={lang}
        theme={theme}
        transactions={transactions}
        showBalances={showBalances}
        onDepositClick={() => handleOpenDeposit()}
        onWithdrawClick={() => handleOpenWithdraw()}
      />

      {/* ── BẢO MẬT VÍ & XÁC THỰC SINH TRẮC HỌC (SECURITY SETTINGS) ───────── */}
      <SecuritySettings
        lang={lang}
        theme={theme}
      />

      {/* =========================================================================
          MODAL 1: NẠP TIỀN (DEPOSIT FUNDS MODAL)
      ========================================================================== */}
      {isDepositModalOpen && (
        <DepositFunds
          lang={lang}
          defaultCurrency={depositAsset}
          defaultNetwork={depositNetwork}
          depositAddress={currentDepositAddress}
          isModal={true}
          onClose={() => setIsDepositModalOpen(false)}
          onDepositSuccess={(details) => {
            handleExecuteDeposit(details.amount, `${details.network} (${details.method})`);
          }}
        />
      )}

      {/* =========================================================================
          MODAL 2: RÚT TIỀN (WITHDRAW MODAL) - CRYPTO ON-CHAIN / NGÂN HÀNG VN
      ========================================================================== */}
      {isWithdrawModalOpen && (
        <div className="fixed inset-0 bg-slate-900/65 backdrop-blur-md flex items-center justify-center z-50 p-4">
          <form onSubmit={handleExecuteWithdraw} className="bg-white dark:bg-[#121824] border border-border-primary rounded-[2rem] p-6 max-w-xl w-full space-y-5 shadow-2xl animate-in scale-in-95 duration-200 text-left relative max-h-[92vh] overflow-y-auto">
            
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-3.5 border-b border-border-primary/60">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                  <ArrowUpRight className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white font-heading">
                    {isVN ? 'Rút tiền từ ví Prova' : 'Withdraw Funds from Prova'}
                  </h3>
                  <p className="text-[11px] text-text-muted">
                    {isVN ? 'Rút token về ví ngoài (MetaMask, Core, Trust) hoặc rút VNĐ về tài khoản ngân hàng' : 'Withdraw to external Web3 address or directly to local bank account'}
                  </p>
                </div>
              </div>

              <button 
                type="button"
                onClick={() => setIsWithdrawModalOpen(false)}
                className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 flex items-center justify-center text-slate-500 hover:text-slate-800 dark:hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* WITHDRAW METHOD TOGGLE */}
            <div className="grid grid-cols-2 gap-2 p-1.5 bg-slate-100 dark:bg-slate-900 rounded-2xl border border-border-primary/50">
              <button
                type="button"
                onClick={() => setWithdrawMethod('crypto')}
                className={`py-2 px-3 rounded-xl text-xs font-extrabold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                  withdrawMethod === 'crypto'
                    ? 'bg-white dark:bg-[#161F2E] text-brand-cobalt shadow-sm border border-slate-200/60 dark:border-slate-700'
                    : 'text-text-muted hover:text-text-primary'
                }`}
              >
                <Wallet className="w-3.5 h-3.5" />
                <span>{isVN ? 'Rút về Ví Crypto On-Chain' : 'Crypto On-Chain'}</span>
              </button>

              <button
                type="button"
                onClick={() => setWithdrawMethod('bank')}
                className={`py-2 px-3 rounded-xl text-xs font-extrabold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                  withdrawMethod === 'bank'
                    ? 'bg-white dark:bg-[#161F2E] text-brand-cobalt shadow-sm border border-slate-200/60 dark:border-slate-700'
                    : 'text-text-muted hover:text-text-primary'
                }`}
              >
                <Building className="w-3.5 h-3.5 text-emerald-500" />
                <span>{isVN ? 'Rút về Ngân hàng (VNĐ)' : 'Bank Payout (VND)'}</span>
              </button>
            </div>

            {/* SELECT ASSET TO WITHDRAW */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  {isVN ? 'Chọn loại tài sản rút:' : 'Select Asset to Withdraw:'}
                </label>
                <span className="text-[11px] font-mono text-brand-cobalt font-bold">
                  {isVN ? 'Khả dụng:' : 'Available:'}{' '}
                  {assets.find(a => a.symbol === withdrawAsset)?.balance}{' '}
                  {withdrawAsset}
                </span>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                {assets.map(a => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => {
                      setWithdrawAsset(a.symbol);
                      if (a.networks.length > 0) setWithdrawNetwork(a.networks[0]);
                    }}
                    className={`p-2 rounded-xl border text-center transition-all cursor-pointer ${
                      withdrawAsset === a.symbol
                        ? 'bg-brand-cobalt/10 border-brand-cobalt text-brand-cobalt font-extrabold shadow-xs'
                        : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <p className="text-xs font-bold">{a.symbol}</p>
                    <p className="text-[10px] font-mono text-text-muted mt-0.5 truncate">{a.balance}</p>
                  </button>
                ))}
              </div>
            </div>

            {/* METHOD 1: CRYPTO ON-CHAIN WITHDRAWAL INPUTS */}
            {withdrawMethod === 'crypto' && (
              <div className="space-y-3.5">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    {isVN ? 'Mạng lưới chuyển (Network):' : 'Destination Network:'}
                  </label>
                  <select
                    value={withdrawNetwork}
                    onChange={(e) => setWithdrawNetwork(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-bold text-slate-900 dark:text-white outline-none"
                  >
                    {(assets.find(a => a.symbol === withdrawAsset)?.networks || ['Arbitrum One', 'Base', 'Ethereum']).map(net => (
                      <option key={net} value={net}>
                        {net} (Phí gas: ~$0.25)
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      {isVN ? 'Địa chỉ ví nhận (Recipient Address):' : 'Recipient Wallet Address:'}
                    </label>
                    <button
                      type="button"
                      onClick={() => setWithdrawAddress('0x82F4a881267812930c2c2f10b8F2c1f99C3d4E21')}
                      className="text-[10px] font-bold text-brand-cobalt hover:underline cursor-pointer"
                    >
                      {isVN ? 'Dán ví phụ liên kết' : 'Paste linked wallet'}
                    </button>
                  </div>
                  <input
                    type="text"
                    required
                    placeholder="0x... (EVM Address hoặc Solana Address)"
                    value={withdrawAddress}
                    onChange={(e) => setWithdrawAddress(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-mono font-bold text-slate-900 dark:text-white outline-none"
                  />
                </div>
              </div>
            )}

            {/* METHOD 2: BANK WITHDRAWAL INPUTS */}
            {withdrawMethod === 'bank' && (
              <div className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      {isVN ? 'Ngân hàng thụ hưởng:' : 'Select Bank:'}
                    </label>
                    <select
                      value={withdrawBankName}
                      onChange={(e) => setWithdrawBankName(e.target.value)}
                      className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-bold text-slate-900 dark:text-white outline-none"
                    >
                      <option value="Vietcombank">Vietcombank</option>
                      <option value="Techcombank">Techcombank</option>
                      <option value="MB Bank">MB Bank (Quân Đội)</option>
                      <option value="ACB">ACB - Á Châu</option>
                      <option value="BIDV">BIDV</option>
                      <option value="VPBank">VPBank</option>
                      <option value="TPBank">TPBank</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      {isVN ? 'Số tài khoản ngân hàng:' : 'Bank Account Number:'}
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="VD: 1903 8291 0021"
                      value={withdrawBankAccount}
                      onChange={(e) => setWithdrawBankAccount(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-mono font-bold text-slate-900 dark:text-white outline-none"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    {isVN ? 'Họ và tên chủ tài khoản (In hoa không dấu):' : 'Account Holder Name:'}
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="VD: NGUYEN VAN A"
                    value={withdrawBankHolder}
                    onChange={(e) => setWithdrawBankHolder(e.target.value.toUpperCase())}
                    className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-bold text-slate-900 dark:text-white outline-none uppercase"
                  />
                </div>
              </div>
            )}

            {/* AMOUNT INPUT & QUICK PERCENTAGE BUTTONS */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                {isVN ? `Số lượng ${withdrawAsset} muốn rút:` : `Amount of ${withdrawAsset} to withdraw:`}
              </label>
              <div className="relative">
                <input
                  type="number"
                  step="any"
                  required
                  placeholder="0.00"
                  value={withdrawAmount}
                  onChange={(e) => setWithdrawAmount(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-sm font-mono font-extrabold text-slate-900 dark:text-white outline-none"
                />
                <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-brand-cobalt">
                  {withdrawAsset}
                </span>
              </div>

              {/* Percent buttons */}
              <div className="flex items-center gap-2">
                {[0.25, 0.5, 0.75, 1.0].map((pct) => {
                  const currentBal = assets.find(a => a.symbol === withdrawAsset)?.balance || 0;
                  const label = pct === 1.0 ? 'MAX (100%)' : `${pct * 100}%`;

                  return (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => setWithdrawAmount((currentBal * pct).toFixed(withdrawAsset === 'ETH' ? 4 : 2))}
                      className="flex-1 py-1 bg-slate-100 dark:bg-slate-800 hover:bg-brand-cobalt/10 hover:text-brand-cobalt text-[10px] font-bold rounded-lg text-text-muted transition-colors cursor-pointer"
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* FEE CALCULATION BREAKDOWN */}
            <div className="p-3 bg-slate-50 dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-text-muted">{isVN ? 'Phí giao dịch mạng lưới (Gas):' : 'Network Gas Fee:'}</span>
                <span className="font-mono font-bold text-slate-900 dark:text-white">
                  {withdrawMethod === 'crypto' ? '0.25 USDC (L2 Arbitrum)' : '0 VND (Miễn phí rút)'}
                </span>
              </div>
              {withdrawMethod === 'bank' && (
                <div className="flex justify-between">
                  <span className="text-text-muted">{isVN ? 'Tỷ giá quy đổi ước tính:' : 'Estimated Payout Rate:'}</span>
                  <span className="font-mono font-bold text-emerald-600">1 USDC = 25,400 VND</span>
                </div>
              )}
              <div className="flex justify-between pt-1.5 border-t border-slate-200 dark:border-slate-800 font-extrabold">
                <span className="text-slate-800 dark:text-slate-200">{isVN ? 'Thực nhận (You Receive):' : 'Total You Receive:'}</span>
                <span className="font-mono text-emerald-600 dark:text-emerald-400 text-sm">
                  {withdrawMethod === 'bank' 
                    ? `${(((parseFloat(withdrawAmount) || 0) * 25400)).toLocaleString('vi-VN')} VND`
                    : `${Math.max(0, (parseFloat(withdrawAmount) || 0) - 0.25).toFixed(withdrawAsset === 'ETH' ? 4 : 2)} ${withdrawAsset}`}
                </span>
              </div>
            </div>

            {/* SUBMIT BUTTON */}
            <div className="pt-2 border-t border-border-primary/60 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setIsWithdrawModalOpen(false)}
                className="px-4 py-2.5 rounded-xl border border-border-primary hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold text-text-muted cursor-pointer"
              >
                {isVN ? 'Hủy' : 'Cancel'}
              </button>

              <button
                type="submit"
                disabled={isProcessingWithdraw}
                className="px-5 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-extrabold shadow-md shadow-rose-600/25 transition-all active:scale-95 flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {isProcessingWithdraw ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>{isVN ? 'Đang xử lý rút...' : 'Processing...'}</span>
                  </>
                ) : (
                  <>
                    <ArrowUpRight className="w-4 h-4" />
                    <span>{isVN ? 'Xác nhận Rút tiền' : 'Confirm Withdrawal'}</span>
                  </>
                )}
              </button>
            </div>

          </form>
        </div>
      )}

      {/* =========================================================================
          MODAL 3: CHUYỂN TIỀN P2P NỘI BỘ (TRANSFER MODAL)
      ========================================================================== */}
      {isTransferModalOpen && (
        <div className="fixed inset-0 bg-slate-900/65 backdrop-blur-md flex items-center justify-center z-50 p-4">
          <form onSubmit={handleExecuteTransfer} className="bg-white dark:bg-[#121824] border border-border-primary rounded-[2rem] p-6 max-w-lg w-full space-y-5 shadow-2xl animate-in scale-in-95 duration-200 text-left relative">
            
            <div className="flex items-center justify-between pb-3.5 border-b border-border-primary/60">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-brand-cobalt/10 text-brand-cobalt flex items-center justify-center shrink-0">
                  <ArrowRightLeft className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white font-heading">
                    {isVN ? 'Chuyển tiền P2P nội bộ' : 'Instant P2P Transfer'}
                  </h3>
                  <p className="text-[11px] text-text-muted">
                    {isVN ? 'Chuyển cho Freelancer khác tức thì, 0% phí gas' : 'Instant transfer to another user with zero gas fees'}
                  </p>
                </div>
              </div>

              <button 
                type="button"
                onClick={() => setIsTransferModalOpen(false)}
                className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3.5">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  {isVN ? 'Người nhận (Username / Email / Địa chỉ ví Prova):' : 'Recipient (Username / Email / Address):'}
                </label>
                <input
                  type="text"
                  required
                  placeholder={isVN ? 'VD: alex.web3@prova.io hoặc 0x...' : 'e.g. alex.web3@prova.io or 0x...'}
                  value={transferRecipient}
                  onChange={(e) => setTransferRecipient(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-bold text-slate-900 dark:text-white outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    {isVN ? 'Loại Token:' : 'Token:'}
                  </label>
                  <select
                    value={transferAsset}
                    onChange={(e) => setTransferAsset(e.target.value)}
                    className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-bold text-slate-900 dark:text-white outline-none"
                  >
                    {assets.map(a => (
                      <option key={a.id} value={a.symbol}>{a.symbol} (Số dư: {a.balance})</option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    {isVN ? 'Số lượng chuyển:' : 'Amount:'}
                  </label>
                  <input
                    type="number"
                    step="any"
                    required
                    placeholder="0.00"
                    value={transferAmount}
                    onChange={(e) => setTransferAmount(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-mono font-bold text-slate-900 dark:text-white outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="p-3 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 rounded-xl text-[11px] text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{isVN ? 'Giao dịch nội bộ tức thì (0s), hoàn toàn miễn phí gas.' : 'Instant zero-fee off-chain transfer between Prova users.'}</span>
            </div>

            <div className="pt-2 border-t border-border-primary/60 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setIsTransferModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-border-primary text-xs font-bold text-text-muted cursor-pointer"
              >
                {isVN ? 'Hủy' : 'Cancel'}
              </button>

              <button
                type="submit"
                disabled={isProcessingTransfer}
                className="px-5 py-2.5 bg-brand-cobalt hover:bg-blue-600 text-white rounded-xl text-xs font-extrabold shadow-md shadow-brand-cobalt/20 transition-all active:scale-95 flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {isProcessingTransfer ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>{isVN ? 'Đang chuyển...' : 'Transferring...'}</span>
                  </>
                ) : (
                  <>
                    <ArrowRightLeft className="w-4 h-4" />
                    <span>{isVN ? 'Chuyển ngay' : 'Transfer Now'}</span>
                  </>
                )}
              </button>
            </div>

          </form>
        </div>
      )}

    </div>
  );
}
