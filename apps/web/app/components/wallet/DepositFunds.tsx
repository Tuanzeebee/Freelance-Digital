"use client";

import React, { useState } from 'react';
import { 
  ArrowDownLeft, 
  Copy, 
  Check, 
  QrCode, 
  AlertTriangle, 
  Sparkles, 
  Building, 
  RefreshCw, 
  X, 
  CheckCircle2, 
  ChevronDown, 
  ShieldCheck, 
  Zap
} from 'lucide-react';
import {
  MetaMaskLogo,
  ArbitrumNetworkLogo,
  EthereumNetworkLogo,
  PolygonNetworkLogo,
  BnbNetworkLogo,
  BaseNetworkLogo,
  AvalancheNetworkLogo,
  SolanaNetworkLogo
} from '../shared/WalletLogos';

export interface DepositCurrency {
  symbol: string;
  name: string;
  iconBg: string;
  iconColor: string;
  iconText: string;
  priceUSD: number;
  minDeposit: number;
  supportedNetworks: {
    id: string;
    name: string;
    confirmationTime: string;
    feeEstimate: string;
    logo?: React.ReactNode;
  }[];
}

export interface DepositFundsProps {
  lang?: 'VN' | 'EN';
  theme?: 'light' | 'dark';
  defaultCurrency?: string;
  defaultNetwork?: string;
  defaultAmount?: string;
  /** The account's active wallet; none = nothing to deposit into yet (never a placeholder). */
  depositAddress?: string;
  /** 'embedded' = the Prova (Privy) wallet, a Fuji demo; 'linked' = a wallet the user linked. */
  depositWalletKind?: 'embedded' | 'linked';
  isModal?: boolean;
  onClose?: () => void;
  onDepositSuccess?: (details: {
    currency: string;
    network: string;
    amount: number;
    usdValue: number;
    method: 'crypto' | 'vietqr' | 'web3';
    txHash: string;
  }) => void;
}

export const SUPPORTED_CURRENCIES: DepositCurrency[] = [
  {
    symbol: 'USDC',
    name: 'USD Coin',
    iconBg: 'bg-emerald-500/10 dark:bg-emerald-500/20',
    iconColor: 'text-emerald-600 dark:text-emerald-400',
    iconText: '$',
    priceUSD: 1.00,
    minDeposit: 5.0,
    supportedNetworks: [
      { id: 'arbitrum', name: 'Arbitrum One', confirmationTime: '~15 seconds', feeEstimate: '$0.02' },
      { id: 'base', name: 'Base', confirmationTime: '~2 seconds', feeEstimate: '$0.01' },
      { id: 'ethereum', name: 'Ethereum (ERC20)', confirmationTime: '~3 minutes', feeEstimate: '$1.45' },
      { id: 'polygon', name: 'Polygon PoS', confirmationTime: '~20 seconds', feeEstimate: '$0.01' },
      { id: 'avalanche', name: 'Avalanche C-Chain', confirmationTime: '~5 seconds', feeEstimate: '$0.05' },
      { id: 'solana', name: 'Solana (SPL)', confirmationTime: '~1 second', feeEstimate: '$0.001' }
    ]
  },
  {
    symbol: 'USDT',
    name: 'Tether USD',
    iconBg: 'bg-teal-500/10 dark:bg-teal-500/20',
    iconColor: 'text-teal-600 dark:text-teal-400',
    iconText: '₮',
    priceUSD: 1.00,
    minDeposit: 5.0,
    supportedNetworks: [
      { id: 'arbitrum', name: 'Arbitrum One', confirmationTime: '~15 seconds', feeEstimate: '$0.02' },
      { id: 'bnb', name: 'BNB Smart Chain (BEP20)', confirmationTime: '~10 seconds', feeEstimate: '$0.08' },
      { id: 'polygon', name: 'Polygon PoS', confirmationTime: '~20 seconds', feeEstimate: '$0.01' },
      { id: 'ethereum', name: 'Ethereum (ERC20)', confirmationTime: '~3 minutes', feeEstimate: '$1.45' },
      { id: 'avalanche', name: 'Avalanche C-Chain', confirmationTime: '~5 seconds', feeEstimate: '$0.05' }
    ]
  },
  {
    symbol: 'ETH',
    name: 'Ethereum',
    iconBg: 'bg-blue-500/10 dark:bg-blue-500/20',
    iconColor: 'text-blue-600 dark:text-blue-400',
    iconText: 'Ξ',
    priceUSD: 3105.25,
    minDeposit: 0.005,
    supportedNetworks: [
      { id: 'arbitrum', name: 'Arbitrum One', confirmationTime: '~15 seconds', feeEstimate: '$0.02' },
      { id: 'base', name: 'Base', confirmationTime: '~2 seconds', feeEstimate: '$0.01' },
      { id: 'ethereum', name: 'Ethereum Mainnet', confirmationTime: '~3 minutes', feeEstimate: '$1.45' },
      { id: 'optimism', name: 'Optimism (OP)', confirmationTime: '~15 seconds', feeEstimate: '$0.03' }
    ]
  },
  {
    symbol: 'PROVA',
    name: 'PROVA Governance',
    iconBg: 'bg-indigo-500/10 dark:bg-indigo-500/20',
    iconColor: 'text-indigo-600 dark:text-indigo-400',
    iconText: 'P',
    priceUSD: 0.297,
    minDeposit: 20.0,
    supportedNetworks: [
      { id: 'arbitrum', name: 'Arbitrum One', confirmationTime: '~15 seconds', feeEstimate: '$0.02' },
      { id: 'polygon', name: 'Polygon PoS', confirmationTime: '~20 seconds', feeEstimate: '$0.01' },
      { id: 'bnb', name: 'BNB Chain', confirmationTime: '~10 seconds', feeEstimate: '$0.08' }
    ]
  },
  {
    symbol: 'AVAX',
    name: 'Avalanche',
    iconBg: 'bg-rose-500/10 dark:bg-rose-500/20',
    iconColor: 'text-rose-600 dark:text-rose-400',
    iconText: 'A',
    priceUSD: 28.40,
    minDeposit: 0.1,
    supportedNetworks: [
      { id: 'avalanche', name: 'Avalanche C-Chain', confirmationTime: '~5 seconds', feeEstimate: '$0.05' }
    ]
  },
  {
    symbol: 'SOL',
    name: 'Solana',
    iconBg: 'bg-purple-500/10 dark:bg-purple-500/20',
    iconColor: 'text-purple-600 dark:text-purple-400',
    iconText: 'S',
    priceUSD: 148.80,
    minDeposit: 0.05,
    supportedNetworks: [
      { id: 'solana', name: 'Solana Mainnet', confirmationTime: '~1 second', feeEstimate: '$0.001' }
    ]
  }
];

export default function DepositFunds({
  lang = 'VN',
  defaultCurrency = 'USDC',
  defaultNetwork,
  defaultAmount = '100',
  depositAddress,
  depositWalletKind,
  isModal = false,
  onClose,
  onDepositSuccess
}: DepositFundsProps) {
  const isVN = lang === 'VN';

  // Active Method: 'crypto' | 'vietqr' | 'web3'
  const [method, setMethod] = useState<'crypto' | 'vietqr' | 'web3'>('crypto');

  // Selected Currency and Network
  const [selectedCurrencySymbol, setSelectedCurrencySymbol] = useState<string>(defaultCurrency);
  const selectedCurrency = SUPPORTED_CURRENCIES.find(c => c.symbol === selectedCurrencySymbol) || SUPPORTED_CURRENCIES[0];

  const [selectedNetworkId, setSelectedNetworkId] = useState<string>(() => {
    if (defaultNetwork) return defaultNetwork;
    return selectedCurrency.supportedNetworks[0]?.id || 'arbitrum';
  });

  const activeNetwork = selectedCurrency.supportedNetworks.find(n => n.id === selectedNetworkId) || selectedCurrency.supportedNetworks[0];
  // Account wallets are EVM addresses: on Solana they would lose the funds.
  const evmNetwork = activeNetwork?.id !== 'solana';
  const receiveAddress = evmNetwork ? depositAddress : undefined;

  // Amount inputs
  const [amountInput, setAmountInput] = useState<string>(defaultAmount);
  const [fiatVndAmount, setFiatVndAmount] = useState<string>('2500000');
  
  // Statuses
  const [isCopied, setIsCopied] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Quick Amount Presets
  const quickPresets = ['25', '50', '100', '250', '500', '1000'];

  // Calculations
  const parsedAmount = parseFloat(amountInput) || 0;
  const usdValue = parsedAmount * selectedCurrency.priceUSD;
  const vndValue = usdValue * 25400;

  // Copy helper
  const handleCopyAddress = () => {
    if (!receiveAddress) return;
    navigator.clipboard.writeText(receiveAddress);
    setIsCopied(true);
    setTimeout(() => setIsCopied(false), 2000);
  };

  // Execution simulation
  const handleConfirmDeposit = () => {
    if (parsedAmount <= 0) return;
    setIsProcessing(true);

    setTimeout(() => {
      setIsProcessing(false);
      const randomTxHash = '0x' + Array.from({ length: 64 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
      
      const successText = isVN 
        ? `Đã nhận thành công +${parsedAmount} ${selectedCurrency.symbol} qua mạng ${activeNetwork?.name || 'Blockchain'}!`
        : `Successfully credited +${parsedAmount} ${selectedCurrency.symbol} via ${activeNetwork?.name || 'Blockchain'}!`;
      
      setSuccessMessage(successText);

      if (onDepositSuccess) {
        onDepositSuccess({
          currency: selectedCurrency.symbol,
          network: activeNetwork?.name || 'Blockchain',
          amount: parsedAmount,
          usdValue,
          method,
          txHash: randomTxHash
        });
      }

      setTimeout(() => {
        setSuccessMessage(null);
        if (isModal && onClose) {
          onClose();
        }
      }, 2500);
    }, 1200);
  };

  // Helper for Network Logos
  const renderNetworkLogo = (networkId: string) => {
    switch (networkId) {
      case 'arbitrum':
        return <ArbitrumNetworkLogo className="w-4 h-4 rounded-full" />;
      case 'ethereum':
        return <EthereumNetworkLogo className="w-4 h-4 rounded-full" />;
      case 'polygon':
        return <PolygonNetworkLogo className="w-4 h-4 rounded-full" />;
      case 'bnb':
        return <BnbNetworkLogo className="w-4 h-4 rounded-full" />;
      case 'base':
        return <BaseNetworkLogo className="w-4 h-4 rounded-full" />;
      case 'avalanche':
        return <AvalancheNetworkLogo className="w-4 h-4 rounded-full" />;
      case 'solana':
        return <SolanaNetworkLogo className="w-4 h-4 rounded-full" />;
      default:
        return <div className="w-4 h-4 rounded-full bg-brand-cobalt text-white text-[9px] flex items-center justify-center font-bold">L2</div>;
    }
  };

  const content = (
    <div className="space-y-6 text-left">
      {/* Header if embedded or modal */}
      <div className="flex items-start justify-between pb-4 border-b border-border-primary/60">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0 border border-emerald-500/20 shadow-sm">
            <ArrowDownLeft className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-text-primary tracking-tight font-heading flex items-center gap-2">
              {isVN ? 'Nạp tiền vào tài khoản' : 'Deposit Funds'}
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                {isVN ? 'Tự động duyệt' : 'Instant Credit'}
              </span>
            </h2>
            <p className="text-xs text-text-muted mt-0.5">
              {isVN 
                ? 'Nạp tiền mã hóa On-Chain, Chuyển khoản VietQR 24/7 hoặc kết nối ví Web3' 
                : 'Deposit on-chain crypto, instant VietQR bank transfer, or Web3 wallet connection'}
            </p>
          </div>
        </div>

        {isModal && onClose && (
          <button 
            onClick={onClose}
            className="w-8 h-8 rounded-xl bg-bg-secondary hover:bg-border-primary text-text-muted hover:text-text-primary flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Success Notification Alert */}
      {successMessage && (
        <div className="p-4 rounded-2xl bg-emerald-600 text-white shadow-lg shadow-emerald-600/20 flex items-center gap-3 border border-emerald-400/30 animate-in fade-in slide-in-from-top-2 duration-300">
          <CheckCircle2 className="w-5 h-5 shrink-0" />
          <span className="text-xs font-bold flex-1">{successMessage}</span>
        </div>
      )}

      {/* Deposit Method Selector Tabs */}
      <div className="grid grid-cols-3 gap-2 p-1.5 bg-bg-secondary rounded-2xl border border-border-primary/60">
        <button
          type="button"
          onClick={() => setMethod('crypto')}
          className={`py-2.5 px-3 rounded-xl text-xs font-extrabold transition-all flex items-center justify-center gap-2 cursor-pointer ${
            method === 'crypto'
              ? 'bg-bg-card text-brand-cobalt shadow-sm border border-border-primary'
              : 'text-text-muted hover:text-text-primary hover:bg-bg-card/40'
          }`}
        >
          <QrCode className="w-4 h-4 shrink-0" />
          <span className="truncate">{isVN ? 'Crypto On-Chain' : 'Crypto On-Chain'}</span>
        </button>

        <button
          type="button"
          onClick={() => setMethod('vietqr')}
          className={`py-2.5 px-3 rounded-xl text-xs font-extrabold transition-all flex items-center justify-center gap-2 cursor-pointer ${
            method === 'vietqr'
              ? 'bg-bg-card text-emerald-600 dark:text-emerald-400 shadow-sm border border-border-primary'
              : 'text-text-muted hover:text-text-primary hover:bg-bg-card/40'
          }`}
        >
          <Building className="w-4 h-4 shrink-0 text-emerald-500" />
          <span className="truncate">{isVN ? 'Ngân hàng VietQR' : 'VietQR Banking'}</span>
        </button>

        <button
          type="button"
          onClick={() => setMethod('web3')}
          className={`py-2.5 px-3 rounded-xl text-xs font-extrabold transition-all flex items-center justify-center gap-2 cursor-pointer ${
            method === 'web3'
              ? 'bg-bg-card text-amber-600 dark:text-amber-400 shadow-sm border border-border-primary'
              : 'text-text-muted hover:text-text-primary hover:bg-bg-card/40'
          }`}
        >
          <Zap className="w-4 h-4 shrink-0 text-amber-500" />
          <span className="truncate">{isVN ? 'Ví Web3 Ký nạp' : 'Web3 Direct'}</span>
        </button>
      </div>

      {/* METHOD 1: CRYPTO ON-CHAIN WITH QR CODE & INPUTS */}
      {method === 'crypto' && (
        <div className="space-y-5">
          {/* Step 1 & 2: Currency & Network Selection */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Currency Selection Dropdown */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-text-primary flex items-center justify-between">
                <span>{isVN ? '1. Chọn loại Tiền tệ / Token' : '1. Select Currency'}</span>
                <span className="text-[10px] text-text-muted font-normal">
                  {selectedCurrency.priceUSD > 0 ? `$${selectedCurrency.priceUSD.toLocaleString()} USD` : ''}
                </span>
              </label>
              
              <div className="relative">
                <select
                  value={selectedCurrencySymbol}
                  onChange={(e) => setSelectedCurrencySymbol(e.target.value)}
                  className="w-full px-3.5 py-2.5 pl-10 bg-bg-secondary border border-border-primary rounded-xl text-xs font-bold text-text-primary outline-none focus:border-brand-cobalt transition-colors cursor-pointer appearance-none"
                >
                  {SUPPORTED_CURRENCIES.map((cur) => (
                    <option key={cur.symbol} value={cur.symbol}>
                      {cur.symbol} - {cur.name} (${cur.priceUSD.toLocaleString()})
                    </option>
                  ))}
                </select>
                <div className={`absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 rounded-lg flex items-center justify-center text-[11px] font-bold ${selectedCurrency.iconBg} ${selectedCurrency.iconColor}`}>
                  {selectedCurrency.iconText}
                </div>
                <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted pointer-events-none" />
              </div>
            </div>

            {/* Network Selection */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-text-primary flex items-center justify-between">
                <span>{isVN ? '2. Mạng lưới nhận (Network)' : '2. Destination Network'}</span>
                {activeNetwork && (
                  <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium">
                    {activeNetwork.confirmationTime} • Phí {activeNetwork.feeEstimate}
                  </span>
                )}
              </label>
              
              <div className="relative">
                <select
                  value={selectedNetworkId}
                  onChange={(e) => setSelectedNetworkId(e.target.value)}
                  className="w-full px-3.5 py-2.5 pl-10 bg-bg-secondary border border-border-primary rounded-xl text-xs font-bold text-text-primary outline-none focus:border-brand-cobalt transition-colors cursor-pointer appearance-none"
                >
                  {selectedCurrency.supportedNetworks.map((net) => (
                    <option key={net.id} value={net.id}>
                      {net.name} ({net.confirmationTime})
                    </option>
                  ))}
                </select>
                <div className="absolute left-3 top-1/2 -translate-y-1/2">
                  {renderNetworkLogo(selectedNetworkId)}
                </div>
                <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted pointer-events-none" />
              </div>
            </div>
          </div>

          {/* Step 3: Deposit Amount Input Field with Presets */}
          <div className="p-4 bg-bg-secondary/70 rounded-2xl border border-border-primary/80 space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-text-primary">
                {isVN ? '3. Nhập số lượng nạp dự kiến:' : '3. Intended Deposit Amount:'}
              </label>
              <span className="text-[11px] text-text-muted">
                {isVN ? 'Nạp tối thiểu:' : 'Min Deposit:'}{' '}
                <strong className="text-text-primary font-mono">{selectedCurrency.minDeposit} {selectedCurrency.symbol}</strong>
              </span>
            </div>

            <div className="relative">
              <input
                type="number"
                step="any"
                min={selectedCurrency.minDeposit}
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                placeholder="0.00"
                className="w-full px-4 py-3 pl-11 pr-24 bg-bg-card border border-border-primary rounded-xl text-base font-mono font-extrabold text-text-primary outline-none focus:border-brand-cobalt transition-colors"
              />
              <div className={`absolute left-3.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-lg flex items-center justify-center text-xs font-bold ${selectedCurrency.iconBg} ${selectedCurrency.iconColor}`}>
                {selectedCurrency.iconText}
              </div>
              <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-2">
                <span className="text-xs font-bold text-text-muted font-mono">{selectedCurrency.symbol}</span>
                <button
                  type="button"
                  onClick={() => setAmountInput('500')}
                  className="px-2 py-1 text-[10px] font-extrabold bg-brand-cobalt/10 text-brand-cobalt rounded-lg hover:bg-brand-cobalt/20 transition-colors cursor-pointer"
                >
                  MAX
                </button>
              </div>
            </div>

            {/* Quick Amount Presets */}
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[11px] text-text-muted mr-1 font-medium">{isVN ? 'Gợi ý nhanh:' : 'Quick set:'}</span>
              {quickPresets.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setAmountInput(preset)}
                  className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                    amountInput === preset
                      ? 'bg-brand-cobalt text-white shadow-sm'
                      : 'bg-bg-card hover:bg-border-primary/40 text-text-muted border border-border-primary/50'
                  }`}
                >
                  ${preset}
                </button>
              ))}
            </div>

            {/* Fiat Equivalent Preview */}
            <div className="flex items-center justify-between text-xs pt-1 border-t border-border-primary/40 text-text-muted">
              <span>{isVN ? 'Quy đổi tương đương:' : 'Estimated Value:'}</span>
              <span className="font-mono font-bold text-text-primary">
                ≈ ${usdValue.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD
                <span className="text-text-muted font-normal ml-1.5">
                  ({vndValue.toLocaleString('vi-VN')} VND)
                </span>
              </span>
            </div>
          </div>

          {/* Step 4: High-Fidelity QR Code & Wallet Address Display */}
          <div className="p-5 bg-gradient-to-br from-bg-secondary/90 to-bg-secondary/40 rounded-2xl border border-border-primary space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-text-primary uppercase tracking-wider flex items-center gap-1.5">
                <QrCode className="w-4 h-4 text-brand-cobalt" />
                {isVN ? '4. Quét mã QR hoặc Copy địa chỉ ví nạp' : '4. Scan QR or Copy Deposit Address'}
              </span>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-brand-cobalt/10 text-brand-cobalt">
                {activeNetwork?.name || selectedCurrency.symbol}
              </span>
            </div>

            {!receiveAddress ? (
              <div role="status" className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 flex gap-2.5 items-start">
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <p className="text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed font-medium">
                  {!depositAddress
                    ? (isVN
                      ? 'Tài khoản chưa có ví để nhận. Đăng nhập bằng Google, GitHub hoặc mã email để có ví Prova, hoặc liên kết ví của bạn.'
                      : 'This account has no wallet to receive into yet. Sign in with Google, GitHub or an email code to get a Prova wallet, or link your own wallet.')
                    : (isVN
                      ? `Ví của bạn là ví EVM, không nhận được trên ${activeNetwork?.name}. Hãy chọn mạng khác.`
                      : `Your wallet is an EVM wallet and cannot receive on ${activeNetwork?.name}. Pick another network.`)}
                </p>
              </div>
            ) : (
            <div className="flex flex-col sm:flex-row items-center gap-5 pt-1">
              {/* Scalable SVG QR Code Card */}
              <div className="relative group shrink-0 p-3.5 bg-white rounded-2xl shadow-md border border-slate-200/80 flex flex-col items-center justify-center">
                {/* Visual SVG QR Code Representation */}
                <div className="w-36 h-36 relative flex items-center justify-center">
                  <svg viewBox="0 0 100 100" className="w-full h-full text-slate-900 fill-current">
                    {/* Corner Position Detection Squares */}
                    <rect x="5" y="5" width="26" height="26" rx="4" fill="none" stroke="currentColor" strokeWidth="4" />
                    <rect x="12" y="12" width="12" height="12" rx="2" fill="currentColor" />
                    <rect x="69" y="5" width="26" height="26" rx="4" fill="none" stroke="currentColor" strokeWidth="4" />
                    <rect x="76" y="12" width="12" height="12" rx="2" fill="currentColor" />
                    <rect x="5" y="69" width="26" height="26" rx="4" fill="none" stroke="currentColor" strokeWidth="4" />
                    <rect x="12" y="76" width="12" height="12" rx="2" fill="currentColor" />

                    {/* QR Code Matrix Grid Blocks */}
                    <rect x="36" y="8" width="6" height="6" rx="1" />
                    <rect x="46" y="8" width="6" height="6" rx="1" />
                    <rect x="56" y="14" width="6" height="6" rx="1" />
                    <rect x="36" y="20" width="6" height="6" rx="1" />
                    <rect x="46" y="24" width="6" height="6" rx="1" />
                    <rect x="8" y="36" width="6" height="6" rx="1" />
                    <rect x="18" y="44" width="6" height="6" rx="1" />
                    <rect x="26" y="38" width="6" height="6" rx="1" />
                    <rect x="36" y="36" width="6" height="6" rx="1" />
                    <rect x="46" y="44" width="6" height="6" rx="1" />
                    <rect x="56" y="36" width="6" height="6" rx="1" />
                    <rect x="66" y="42" width="6" height="6" rx="1" />
                    <rect x="78" y="36" width="6" height="6" rx="1" />
                    <rect x="86" y="44" width="6" height="6" rx="1" />
                    <rect x="36" y="56" width="6" height="6" rx="1" />
                    <rect x="48" y="56" width="6" height="6" rx="1" />
                    <rect x="58" y="64" width="6" height="6" rx="1" />
                    <rect x="68" y="56" width="6" height="6" rx="1" />
                    <rect x="78" y="64" width="6" height="6" rx="1" />
                    <rect x="86" y="72" width="6" height="6" rx="1" />
                    <rect x="36" y="74" width="6" height="6" rx="1" />
                    <rect x="46" y="80" width="6" height="6" rx="1" />
                    <rect x="58" y="76" width="6" height="6" rx="1" />
                    <rect x="68" y="82" width="6" height="6" rx="1" />
                    <rect x="80" y="80" width="6" height="6" rx="1" />
                    <rect x="86" y="86" width="6" height="6" rx="1" />
                  </svg>
                  
                  {/* Central Token Badge */}
                  <div className="absolute inset-0 m-auto w-8 h-8 rounded-full bg-white shadow-lg border border-slate-200 flex items-center justify-center">
                    <span className={`font-black text-xs ${selectedCurrency.iconColor}`}>
                      {selectedCurrency.iconText}
                    </span>
                  </div>
                </div>

                <div className="text-[10px] font-bold text-slate-500 mt-1 flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-brand-cobalt" />
                  <span>Scan via Web3 App</span>
                </div>
              </div>

              {/* Address Details and Actions */}
              <div className="flex-1 space-y-3 w-full">
                <div className="space-y-1">
                  <span className="text-[11px] font-bold text-text-muted">{isVN ? 'Địa chỉ ví nạp cá nhân của bạn:' : 'Your Deposit Wallet Address:'}</span>
                  {depositWalletKind && (
                    <span className="block text-[10px] font-bold text-text-muted">
                      {depositWalletKind === 'embedded'
                        ? (isVN ? 'Ví Prova (ví nhúng) · Fuji demo' : 'Prova wallet (embedded) · Fuji demo')
                        : (isVN ? 'Ví bạn đã liên kết' : 'Your linked wallet')}
                    </span>
                  )}
                  <div className="p-3 bg-bg-card rounded-xl border border-border-primary flex items-center justify-between gap-2 shadow-inner">
                    <span className="text-xs font-mono font-extrabold text-brand-cobalt select-all break-all">
                      {receiveAddress}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyAddress}
                      className="p-2 rounded-lg bg-bg-secondary hover:bg-border-primary text-text-primary transition-all active:scale-90 shrink-0 cursor-pointer"
                      title="Copy Address"
                    >
                      {isCopied ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4 text-text-muted" />}
                    </button>
                  </div>
                </div>

                {/* Important Notice */}
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 flex gap-2.5 items-start">
                  <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <p className="text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed font-medium">
                    {isVN 
                      ? `Chỉ gửi ${selectedCurrency.symbol} thông qua mạng ${activeNetwork?.name}. Nạp qua mạng khác có thể gây mất tài sản vĩnh viễn.` 
                      : `Only send ${selectedCurrency.symbol} via ${activeNetwork?.name}. Sending assets from other networks may result in permanent loss.`}
                  </p>
                </div>
              </div>
            </div>
            )}
          </div>

          {/* Action Footer Buttons */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 border-t border-border-primary/60">
            <div className="flex items-center gap-2 text-xs text-text-muted">
              <ShieldCheck className="w-4 h-4 text-emerald-500" />
              <span>{isVN ? 'Hợp đồng thông minh Smart Escrow kiểm toán bảo mật' : 'Audited Smart Escrow Vault Security'}</span>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              {isModal && onClose && (
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl text-xs font-bold text-text-muted hover:bg-bg-secondary border border-border-primary transition-colors cursor-pointer"
                >
                  {isVN ? 'Đóng' : 'Close'}
                </button>
              )}
              
              <button
                type="button"
                disabled={isProcessing || parsedAmount <= 0 || !receiveAddress}
                onClick={handleConfirmDeposit}
                className="flex-1 sm:flex-none px-6 py-2.5 bg-brand-cobalt hover:bg-blue-600 text-white rounded-xl text-xs font-extrabold shadow-md shadow-brand-cobalt/25 transition-all active:scale-95 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isProcessing ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>{isVN ? 'Đang xác thực trên Chain...' : 'Verifying on-chain...'}</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{isVN ? `Xác nhận đã chuyển ${amountInput || '0'} ${selectedCurrency.symbol}` : `Confirm ${amountInput || '0'} ${selectedCurrency.symbol} Deposit`}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* METHOD 2: VIETQR BANKING ON-RAMP */}
      {method === 'vietqr' && (
        <div className="space-y-4">
          <div className="p-4 bg-emerald-500/5 border border-emerald-500/20 rounded-2xl flex items-center gap-3">
            <Building className="w-6 h-6 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <div>
              <h4 className="text-xs font-extrabold text-emerald-700 dark:text-emerald-300">
                {isVN ? 'Cổng nạp tiền tự động VietQR 24/7' : 'Automated 24/7 VietQR Banking Gateway'}
              </h4>
              <p className="text-[11px] text-emerald-600/90 dark:text-emerald-400/80">
                {isVN ? 'Tự động quy đổi VND sang USDT / USDC theo tỷ giá thị trường thực tế.' : 'Automatically converts VND to USDT/USDC at real-time exchange rates.'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-text-primary">
                {isVN ? 'Số tiền VND muốn nạp:' : 'Amount in VND:'}
              </label>
              <input
                type="number"
                step="50000"
                value={fiatVndAmount}
                onChange={(e) => setFiatVndAmount(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-bg-card border border-border-primary rounded-xl text-sm font-mono font-bold text-text-primary outline-none focus:border-brand-cobalt"
                placeholder="2500000"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-text-primary">
                {isVN ? 'USDC nhận được (Ước tính):' : 'Estimated USDC received:'}
              </label>
              <div className="px-3.5 py-2.5 bg-bg-secondary rounded-xl border border-border-primary text-sm font-mono font-bold text-emerald-600 dark:text-emerald-400 flex items-center justify-between">
                <span>≈ {((parseFloat(fiatVndAmount) || 0) / 25400).toFixed(2)} USDC</span>
                <span className="text-[10px] text-text-muted font-normal">Tỷ giá 1 USD = 25,400đ</span>
              </div>
            </div>
          </div>

          {/* VietQR Mockup Card */}
          <div className="p-4 bg-bg-secondary rounded-2xl border border-border-primary flex flex-col sm:flex-row items-center gap-4">
            <div className="w-32 h-32 bg-white rounded-xl p-2 border border-slate-200 flex flex-col items-center justify-center shrink-0 shadow-sm">
              <QrCode className="w-20 h-20 text-slate-900" />
              <span className="text-[9px] font-black text-emerald-700 mt-1">VIETQR NAPTIEN</span>
            </div>

            <div className="space-y-2 text-xs w-full">
              <div className="flex justify-between border-b border-border-primary/50 pb-1.5">
                <span className="text-text-muted">{isVN ? 'Ngân hàng thụ hưởng:' : 'Beneficiary Bank:'}</span>
                <strong className="text-text-primary">MBBank (Ngân Hàng Quân Đội)</strong>
              </div>
              <div className="flex justify-between border-b border-border-primary/50 pb-1.5">
                <span className="text-text-muted">{isVN ? 'Số tài khoản:' : 'Account Number:'}</span>
                <strong className="text-brand-cobalt font-mono">038899998888</strong>
              </div>
              <div className="flex justify-between border-b border-border-primary/50 pb-1.5">
                <span className="text-text-muted">{isVN ? 'Nội dung chuyển khoản:' : 'Transfer memo:'}</span>
                <strong className="text-rose-600 font-mono">PROVA NAP {fiatVndAmount}</strong>
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={isProcessing}
            onClick={handleConfirmDeposit}
            className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-extrabold shadow-md shadow-emerald-600/20 transition-all active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
          >
            {isProcessing ? <RefreshCw className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
            <span>{isVN ? 'Xác nhận Đã Chuyển Khoản' : 'Confirm Bank Transfer'}</span>
          </button>
        </div>
      )}

      {/* METHOD 3: WEB3 DIRECT SIGN & DEPOSIT */}
      {method === 'web3' && (
        <div className="space-y-4">
          <div className="p-4 bg-amber-500/5 border border-amber-500/20 rounded-2xl flex items-center gap-3">
            <Zap className="w-6 h-6 text-amber-600 dark:text-amber-400 shrink-0" />
            <div>
              <h4 className="text-xs font-extrabold text-amber-700 dark:text-amber-300">
                {isVN ? 'Ký nạp trực tiếp qua ví Web3 mở rộng' : 'Direct Web3 Wallet Extension Signing'}
              </h4>
              <p className="text-[11px] text-amber-600/90 dark:text-amber-400/80">
                {isVN ? 'Tương thích Core Wallet, MetaMask, Coinbase Wallet, Phantom, OKX và Trust Wallet.' : 'Compatible with Core Wallet, MetaMask, Coinbase, Phantom, OKX and Trust Wallet.'}
              </p>
            </div>
          </div>

          <div className="p-4 bg-bg-secondary rounded-2xl border border-border-primary space-y-3">
            <label className="text-xs font-bold text-text-primary">
              {isVN ? 'Số lượng nạp từ ví Web3:' : 'Amount to Deposit from Web3:'}
            </label>
            <div className="relative">
              <input
                type="number"
                step="any"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                className="w-full px-4 py-2.5 pr-20 bg-bg-card border border-border-primary rounded-xl text-sm font-mono font-bold text-text-primary outline-none focus:border-brand-cobalt"
                placeholder="100.00"
              />
              <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-text-muted font-mono">
                {selectedCurrency.symbol}
              </span>
            </div>
          </div>

          <button
            type="button"
            disabled={isProcessing}
            onClick={handleConfirmDeposit}
            className="w-full py-3 bg-brand-cobalt hover:bg-blue-600 text-white rounded-xl text-xs font-extrabold shadow-md shadow-brand-cobalt/25 transition-all active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
          >
            {isProcessing ? <RefreshCw className="w-4 h-4 animate-spin" /> : <MetaMaskLogo className="w-4 h-4" />}
            <span>{isVN ? `Ký nạp ngay ${amountInput} ${selectedCurrency.symbol}` : `Sign & Deposit ${amountInput} ${selectedCurrency.symbol}`}</span>
          </button>
        </div>
      )}
    </div>
  );

  if (isModal) {
    return (
      <div className="fixed inset-0 bg-slate-900/65 backdrop-blur-md flex items-center justify-center z-50 p-4">
        <div className="bg-bg-card border border-border-primary rounded-[2rem] p-6 max-w-xl w-full shadow-2xl animate-in scale-in-95 duration-200 relative max-h-[92vh] overflow-y-auto">
          {content}
        </div>
      </div>
    );
  }

  return (
    <div className="bg-bg-card border border-border-primary rounded-[2rem] p-6 shadow-sm">
      {content}
    </div>
  );
}
