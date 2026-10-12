"use client";

import React, { useState, useMemo } from 'react';
import { 
  ArrowRightLeft, 
  RefreshCw, 
  Sparkles, 
  TrendingUp, 
  TrendingDown, 
  Copy, 
  Check, 
  Coins, 
  Calculator,
  ShieldCheck,
  CheckCircle2
} from 'lucide-react';

export interface CryptoAssetRate {
  id: string;
  symbol: string;
  name: string;
  iconBg: string;
  iconText: string;
  iconColor: string;
  priceUSD: number;
  change24h: number;
  userBalance?: number;
}

export interface FiatRate {
  code: string;
  name: string;
  symbol: string;
  rateAgainstUSD: number; // 1 USD = X Fiat
  flag: string;
}

export interface CryptoConverterProps {
  lang?: 'VN' | 'EN';
  theme?: 'light' | 'dark';
  walletBalanceUSD?: number;
  availableAssets?: {
    symbol: string;
    balance: number;
    priceUSD: number;
    name?: string;
  }[];
  onQuickAction?: (action: 'deposit' | 'withdraw' | 'trade', symbol: string) => void;
  className?: string;
}

const DEFAULT_CRYPTO_RATES: CryptoAssetRate[] = [
  {
    id: 'usdc',
    symbol: 'USDC',
    name: 'USD Coin',
    iconBg: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
    iconText: '$',
    iconColor: 'text-emerald-600 dark:text-emerald-400',
    priceUSD: 1.00,
    change24h: 0.01,
    userBalance: 1245.50
  },
  {
    id: 'eth',
    symbol: 'ETH',
    name: 'Ethereum',
    iconBg: 'bg-blue-500/10 text-brand-cobalt dark:text-blue-400',
    iconText: 'Ξ',
    iconColor: 'text-[#0052FF] dark:text-[#3B82F6]',
    priceUSD: 3105.25,
    change24h: 2.45,
    userBalance: 0.0789
  },
  {
    id: 'prova',
    symbol: 'PROVA',
    name: 'PROVA Governance',
    iconBg: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400',
    iconText: 'P',
    iconColor: 'text-indigo-600 dark:text-indigo-400',
    priceUSD: 0.297,
    change24h: 8.75,
    userBalance: 3250.00
  },
  {
    id: 'usdt',
    symbol: 'USDT',
    name: 'Tether USD',
    iconBg: 'bg-teal-500/10 text-teal-600 dark:text-teal-400',
    iconText: '₮',
    iconColor: 'text-teal-600 dark:text-teal-400',
    priceUSD: 1.0002,
    change24h: -0.02,
    userBalance: 500.00
  },
  {
    id: 'avax',
    symbol: 'AVAX',
    name: 'Avalanche',
    iconBg: 'bg-rose-500/10 text-rose-600 dark:text-rose-400',
    iconText: 'A',
    iconColor: 'text-rose-600 dark:text-rose-400',
    priceUSD: 28.40,
    change24h: -1.82,
    userBalance: 12.50
  },
  {
    id: 'btc',
    symbol: 'BTC',
    name: 'Bitcoin (WBTC)',
    iconBg: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
    iconText: '₿',
    iconColor: 'text-amber-600 dark:text-amber-400',
    priceUSD: 64280.00,
    change24h: 1.62,
    userBalance: 0.015
  },
  {
    id: 'sol',
    symbol: 'SOL',
    name: 'Solana',
    iconBg: 'bg-purple-500/10 text-purple-600 dark:text-purple-400',
    iconText: 'S',
    iconColor: 'text-purple-600 dark:text-purple-400',
    priceUSD: 148.70,
    change24h: 4.15,
    userBalance: 2.10
  }
];

const FIAT_CURRENCIES: FiatRate[] = [
  { code: 'USD', name: 'US Dollar', symbol: '$', rateAgainstUSD: 1.0, flag: 'US' },
  { code: 'EUR', name: 'Euro', symbol: '€', rateAgainstUSD: 0.922, flag: 'EU' },
  { code: 'JPY', name: 'Japanese Yen', symbol: '¥', rateAgainstUSD: 154.65, flag: 'JP' },
  { code: 'VND', name: 'Vietnamese Dong', symbol: '₫', rateAgainstUSD: 25420.0, flag: 'VN' },
  { code: 'GBP', name: 'British Pound', symbol: '£', rateAgainstUSD: 0.778, flag: 'GB' },
  { code: 'SGD', name: 'Singapore Dollar', symbol: 'S$', rateAgainstUSD: 1.345, flag: 'SG' },
  { code: 'AUD', name: 'Australian Dollar', symbol: 'A$', rateAgainstUSD: 1.512, flag: 'AU' }
];

export default function CryptoConverter({
  lang = 'VN',
  theme: _theme = 'light',
  walletBalanceUSD = 2450.45,
  availableAssets,
  onQuickAction: _onQuickAction,
  className = ''
}: CryptoConverterProps) {
  const isVN = lang === 'VN';

  // Merge available assets balances with default rates
  const cryptoList = useMemo(() => {
    if (!availableAssets || availableAssets.length === 0) return DEFAULT_CRYPTO_RATES;
    return DEFAULT_CRYPTO_RATES.map(item => {
      const match = availableAssets.find(a => a.symbol === item.symbol);
      if (match) {
        return {
          ...item,
          userBalance: match.balance,
          priceUSD: match.priceUSD || item.priceUSD
        };
      }
      return item;
    });
  }, [availableAssets]);

  // States
  const [selectedCrypto, setSelectedCrypto] = useState<string>('USDC');
  const [selectedFiat, setSelectedFiat] = useState<string>('USD');
  const [direction, setDirection] = useState<'cryptoToFiat' | 'fiatToCrypto'>('cryptoToFiat');
  const [cryptoAmount, setCryptoAmount] = useState<string>('100');
  const [fiatAmount, setFiatAmount] = useState<string>('100');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date>(new Date());
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Active items
  const activeCrypto = useMemo(() => {
    return cryptoList.find(c => c.symbol === selectedCrypto) || cryptoList[0];
  }, [cryptoList, selectedCrypto]);

  const activeFiat = useMemo(() => {
    return FIAT_CURRENCIES.find(f => f.code === selectedFiat) || FIAT_CURRENCIES[0];
  }, [selectedFiat]);

  // Conversion calculations
  const calculatedResult = useMemo(() => {
    const cryptoPriceUSD = activeCrypto.priceUSD;
    const fiatRate = activeFiat.rateAgainstUSD;

    if (direction === 'cryptoToFiat') {
      const parsedCrypto = parseFloat(cryptoAmount) || 0;
      const totalUSD = parsedCrypto * cryptoPriceUSD;
      const fiatVal = totalUSD * fiatRate;
      return {
        fromAmount: parsedCrypto,
        fromSymbol: activeCrypto.symbol,
        toAmount: fiatVal,
        toSymbol: activeFiat.code,
        toSign: activeFiat.symbol,
        usdEquivalent: totalUSD,
        unitRateText: `1 ${activeCrypto.symbol} = ${(cryptoPriceUSD * fiatRate).toLocaleString('en-US', {
          minimumFractionDigits: fiatRate > 100 ? 0 : 2,
          maximumFractionDigits: fiatRate > 100 ? 0 : 4
        })} ${activeFiat.code}`
      };
    } else {
      const parsedFiat = parseFloat(fiatAmount) || 0;
      const totalUSD = parsedFiat / fiatRate;
      const cryptoVal = cryptoPriceUSD > 0 ? totalUSD / cryptoPriceUSD : 0;
      return {
        fromAmount: parsedFiat,
        fromSymbol: activeFiat.code,
        toAmount: cryptoVal,
        toSymbol: activeCrypto.symbol,
        toSign: '',
        usdEquivalent: totalUSD,
        unitRateText: `1 ${activeFiat.code} = ${(1 / (cryptoPriceUSD * fiatRate)).toFixed(6)} ${activeCrypto.symbol}`
      };
    }
  }, [activeCrypto, activeFiat, direction, cryptoAmount, fiatAmount]);

  // Simulated Live Price Feed Refresh
  const handleRefreshRates = () => {
    setIsRefreshing(true);
    setTimeout(() => {
      setLastUpdated(new Date());
      setIsRefreshing(false);
    }, 600);
  };

  // Switch conversion direction
  const handleToggleDirection = () => {
    if (direction === 'cryptoToFiat') {
      setFiatAmount(calculatedResult.toAmount.toFixed(2));
      setDirection('fiatToCrypto');
    } else {
      setCryptoAmount(calculatedResult.toAmount.toFixed(4));
      setDirection('cryptoToFiat');
    }
  };

  // Quick preset percentage of user balance
  const handlePresetPercentage = (pct: number) => {
    const balance = activeCrypto.userBalance || 0;
    const amount = (balance * pct).toFixed(activeCrypto.symbol === 'ETH' || activeCrypto.symbol === 'BTC' ? 4 : 2);
    setCryptoAmount(amount);
    setDirection('cryptoToFiat');
  };

  // Convert Total Wallet Balance
  const handleConvertTotalWallet = () => {
    setSelectedCrypto('USDC');
    setCryptoAmount(walletBalanceUSD.toFixed(2));
    setDirection('cryptoToFiat');
  };

  const handleCopy = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  // Formatted multi-fiat values for current amount in USD
  const multiFiatSummary = useMemo(() => {
    const totalUSD = direction === 'cryptoToFiat'
      ? (parseFloat(cryptoAmount) || 0) * activeCrypto.priceUSD
      : calculatedResult.usdEquivalent;

    return [
      {
        code: 'USD',
        name: 'United States Dollar',
        symbol: '$',
        value: totalUSD,
        formatted: `$${totalUSD.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
      },
      {
        code: 'EUR',
        name: 'Eurozone Euro',
        symbol: '€',
        value: totalUSD * 0.922,
        formatted: `€${(totalUSD * 0.922).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
      },
      {
        code: 'JPY',
        name: 'Japanese Yen',
        symbol: '¥',
        value: totalUSD * 154.65,
        formatted: `¥${Math.round(totalUSD * 154.65).toLocaleString('en-US')}`
      },
      {
        code: 'VND',
        name: 'Vietnamese Dong',
        symbol: '₫',
        value: totalUSD * 25420,
        formatted: `${Math.round(totalUSD * 25420).toLocaleString('vi-VN')} ₫`
      }
    ];
  }, [cryptoAmount, activeCrypto, direction, calculatedResult.usdEquivalent]);

  return (
    <div className={`rounded-3xl bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-sm space-y-6 text-left ${className}`}>
      
      {/* ── HEADER ──────────────────────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-brand-cobalt/10 text-brand-cobalt dark:text-blue-400 flex items-center justify-center shrink-0">
            <Calculator className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-extrabold tracking-tight text-slate-900 dark:text-white font-heading">
                {isVN ? 'Bộ Quy đổi Giá Trị Tiền Mã Hóa' : 'Real-Time Crypto & Fiat Converter'}
              </h3>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                <span>Live Feed</span>
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isVN 
                ? 'Tỷ giá tham chiếu trực tiếp theo USD, EUR, JPY, VND & các đồng tiền pháp định' 
                : 'Real-time multi-currency exchange rates across USD, EUR, JPY, and VND'}
            </p>
          </div>
        </div>

        {/* Live Refresh & Feed Info */}
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
            {isVN ? 'Cập nhật:' : 'Updated:'} {lastUpdated.toLocaleTimeString()}
          </span>
          <button
            onClick={handleRefreshRates}
            disabled={isRefreshing}
            className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition-all cursor-pointer disabled:opacity-50"
            title={isVN ? 'Làm mới tỷ giá' : 'Refresh rates'}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-brand-cobalt' : ''}`} />
          </button>
        </div>
      </div>

      {/* ── QUICK CONVERT WALLET BALANCE BANNER ─────────────────────────────── */}
      <div className="p-4 rounded-2xl bg-gradient-to-r from-brand-cobalt/10 via-indigo-500/5 to-transparent border border-brand-cobalt/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-xl bg-brand-cobalt text-white flex items-center justify-center shrink-0 shadow-sm">
            <Coins className="w-4 h-4" />
          </div>
          <div>
            <p className="text-xs font-extrabold text-slate-900 dark:text-white">
              {isVN ? 'Tổng số dư ví hiện tại:' : 'Total Wallet Portfolio Balance:'}{' '}
              <span className="font-mono text-brand-cobalt dark:text-blue-400">${walletBalanceUSD.toLocaleString('en-US', { minimumFractionDigits: 2 })} USD</span>
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {isVN ? 'Nhấn để nạp nhanh toàn bộ giá trị vào bộ tính toán quy đổi' : 'Click to instantly calculate full portfolio value in any fiat currency'}
            </p>
          </div>
        </div>

        <button
          onClick={handleConvertTotalWallet}
          className="px-3.5 py-1.5 bg-brand-cobalt hover:bg-blue-600 text-white text-xs font-extrabold rounded-xl transition-all shadow-sm cursor-pointer self-start sm:self-auto flex items-center gap-1.5 shrink-0"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>{isVN ? 'Quy đổi toàn bộ ví' : 'Convert Full Wallet'}</span>
        </button>
      </div>

      {/* ── CONVERTER MAIN INTERACTIVE CARD (FLEXBOX LAYOUT) ───────────────── */}
      <div className="flex flex-col lg:flex-row items-stretch lg:items-center gap-3 sm:gap-4 w-full min-w-0">
        
        {/* INPUT BOX 1: SOURCE */}
        <div className="flex-1 w-full min-w-0 bg-slate-50 dark:bg-slate-900/60 p-3.5 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col justify-between space-y-3">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400 min-w-0">
            <span className="truncate">{direction === 'cryptoToFiat' ? (isVN ? 'Bạn gửi (Crypto)' : 'You Pay (Crypto)') : (isVN ? 'Bạn gửi (Fiat)' : 'You Pay (Fiat)')}</span>
            {direction === 'cryptoToFiat' && activeCrypto.userBalance !== undefined && (
              <span className="font-mono text-[11px] shrink-0 ml-2">
                {isVN ? 'Khả dụng:' : 'Available:'}{' '}
                <button
                  onClick={() => handlePresetPercentage(1)}
                  className="text-brand-cobalt dark:text-blue-400 hover:underline cursor-pointer font-extrabold"
                >
                  {activeCrypto.userBalance.toLocaleString()} {activeCrypto.symbol}
                </button>
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 sm:gap-3 w-full min-w-0">
            {direction === 'cryptoToFiat' ? (
              <>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={cryptoAmount}
                  onChange={(e) => setCryptoAmount(e.target.value)}
                  placeholder="0.00"
                  className="flex-1 min-w-0 h-11 sm:h-12 bg-white dark:bg-[#182030] border border-slate-200 dark:border-slate-700 rounded-xl px-3 sm:px-4 text-base sm:text-lg font-mono font-extrabold text-slate-900 dark:text-white outline-none focus:border-brand-cobalt transition-colors"
                />
                <select
                  value={selectedCrypto}
                  onChange={(e) => setSelectedCrypto(e.target.value)}
                  className="h-11 sm:h-12 max-w-[120px] sm:max-w-[170px] bg-white dark:bg-[#182030] border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 sm:px-3 text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white outline-none cursor-pointer focus:border-brand-cobalt shrink-0 truncate"
                >
                  {cryptoList.map(c => (
                    <option key={c.symbol} value={c.symbol} className="bg-white dark:bg-[#121824] text-slate-900 dark:text-white">
                      {c.symbol} ({c.name})
                    </option>
                  ))}
                </select>
              </>
            ) : (
              <>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={fiatAmount}
                  onChange={(e) => setFiatAmount(e.target.value)}
                  placeholder="0.00"
                  className="flex-1 min-w-0 h-11 sm:h-12 bg-white dark:bg-[#182030] border border-slate-200 dark:border-slate-700 rounded-xl px-3 sm:px-4 text-base sm:text-lg font-mono font-extrabold text-slate-900 dark:text-white outline-none focus:border-brand-cobalt transition-colors"
                />
                <select
                  value={selectedFiat}
                  onChange={(e) => setSelectedFiat(e.target.value)}
                  className="h-11 sm:h-12 max-w-[120px] sm:max-w-[170px] bg-white dark:bg-[#182030] border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 sm:px-3 text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white outline-none cursor-pointer focus:border-brand-cobalt shrink-0 truncate"
                >
                  {FIAT_CURRENCIES.map(f => (
                    <option key={f.code} value={f.code} className="bg-white dark:bg-[#121824] text-slate-900 dark:text-white">
                      {f.symbol} {f.code} - {f.name}
                    </option>
                  ))}
                </select>
              </>
            )}
          </div>

          {/* Quick percentage or preset row */}
          <div className="flex items-center gap-1.5 pt-1 min-h-[30px] w-full min-w-0">
            {direction === 'cryptoToFiat' ? (
              [0.25, 0.50, 0.75, 1.0].map((pct) => (
                <button
                  key={pct}
                  onClick={() => handlePresetPercentage(pct)}
                  className="flex-1 py-1 bg-white dark:bg-[#182030] hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-[10px] sm:text-xs font-extrabold text-slate-600 dark:text-slate-300 transition-all cursor-pointer active:scale-95 min-w-0 truncate"
                >
                  {pct * 100}%
                </button>
              ))
            ) : (
              ['100', '500', '1000', '5000'].map((preset) => (
                <button
                  key={preset}
                  onClick={() => setFiatAmount(preset)}
                  className="flex-1 py-1 bg-white dark:bg-[#182030] hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-[10px] sm:text-xs font-extrabold text-slate-600 dark:text-slate-300 transition-all cursor-pointer active:scale-95 min-w-0 truncate"
                >
                  {activeFiat.symbol}{preset}
                </button>
              ))
            )}
          </div>
        </div>

        {/* SWAP TOGGLE BUTTON */}
        <div className="flex items-center justify-center shrink-0 my-1 lg:my-0 self-center">
          <button
            onClick={handleToggleDirection}
            className="w-11 h-11 rounded-2xl bg-white dark:bg-[#182030] hover:bg-brand-cobalt hover:text-white dark:hover:bg-brand-cobalt border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 transition-all shadow-md flex items-center justify-center cursor-pointer active:scale-90 group"
            title={isVN ? 'Đảo chiều quy đổi' : 'Swap direction'}
          >
            <ArrowRightLeft className="w-4 h-4 transition-transform group-hover:rotate-180 duration-300" />
          </button>
        </div>

        {/* INPUT BOX 2: DESTINATION (RESULT) */}
        <div className="flex-1 w-full min-w-0 bg-slate-50 dark:bg-slate-900/60 p-3.5 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col justify-between space-y-3">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400 min-w-0">
            <span className="truncate">{direction === 'cryptoToFiat' ? (isVN ? 'Giá trị nhận được (Fiat)' : 'Equivalent Value (Fiat)') : (isVN ? 'Số lượng Crypto' : 'Crypto Amount')}</span>
            <span className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400 flex items-center gap-1 font-bold shrink-0 ml-2">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span className="hidden xs:inline sm:inline">{isVN ? 'Tỷ giá thực 0% phí' : 'Direct 0% fee rate'}</span>
              <span className="xs:hidden sm:hidden">{isVN ? '0% phí' : '0% fee'}</span>
            </span>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 w-full min-w-0">
            {direction === 'cryptoToFiat' ? (
              <>
                <div className="flex-1 min-w-0 h-11 sm:h-12 bg-white dark:bg-[#182030] border border-slate-200 dark:border-slate-700 rounded-xl px-3 sm:px-4 text-base sm:text-lg font-mono font-extrabold text-emerald-600 dark:text-emerald-400 overflow-x-auto select-all truncate flex items-center">
                  {calculatedResult.toSign}{calculatedResult.toAmount.toLocaleString('en-US', {
                    minimumFractionDigits: activeFiat.rateAgainstUSD > 100 ? 0 : 2,
                    maximumFractionDigits: activeFiat.rateAgainstUSD > 100 ? 0 : 2
                  })}
                </div>
                <select
                  value={selectedFiat}
                  onChange={(e) => setSelectedFiat(e.target.value)}
                  className="h-11 sm:h-12 max-w-[120px] sm:max-w-[170px] bg-white dark:bg-[#182030] border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 sm:px-3 text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white outline-none cursor-pointer focus:border-brand-cobalt shrink-0 truncate"
                >
                  {FIAT_CURRENCIES.map(f => (
                    <option key={f.code} value={f.code} className="bg-white dark:bg-[#121824] text-slate-900 dark:text-white">
                      {f.symbol} {f.code} - {f.name}
                    </option>
                  ))}
                </select>
              </>
            ) : (
              <>
                <div className="flex-1 min-w-0 h-11 sm:h-12 bg-white dark:bg-[#182030] border border-slate-200 dark:border-slate-700 rounded-xl px-3 sm:px-4 text-base sm:text-lg font-mono font-extrabold text-brand-cobalt dark:text-blue-400 overflow-x-auto select-all truncate flex items-center">
                  {calculatedResult.toAmount.toLocaleString('en-US', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 6
                  })}
                </div>
                <select
                  value={selectedCrypto}
                  onChange={(e) => setSelectedCrypto(e.target.value)}
                  className="h-11 sm:h-12 max-w-[120px] sm:max-w-[170px] bg-white dark:bg-[#182030] border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 sm:px-3 text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white outline-none cursor-pointer focus:border-brand-cobalt shrink-0 truncate"
                >
                  {cryptoList.map(c => (
                    <option key={c.symbol} value={c.symbol} className="bg-white dark:bg-[#121824] text-slate-900 dark:text-white">
                      {c.symbol} ({c.name})
                    </option>
                  ))}
                </select>
              </>
            )}
          </div>

          {/* Unit rate footer */}
          <div className="flex items-center justify-between text-[11px] font-mono font-bold text-slate-500 dark:text-slate-400 pt-1 min-h-[30px] w-full min-w-0">
            <span className="flex-1 min-w-0 truncate pr-2">{calculatedResult.unitRateText}</span>
            <button
              onClick={() => handleCopy(`${calculatedResult.toAmount} ${calculatedResult.toSymbol}`, 'res_copy')}
              className="hover:text-slate-900 dark:hover:text-white flex items-center gap-1 cursor-pointer shrink-0"
            >
              {copiedKey === 'res_copy' ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
              <span>{copiedKey === 'res_copy' ? (isVN ? 'Đã sao chép' : 'Copied') : (isVN ? 'Sao chép' : 'Copy')}</span>
            </button>
          </div>
        </div>

      </div>

      {/* ── MULTI-FIAT SIMULTANEOUS COMPARISON (USD, EUR, JPY, VND) ───────── */}
      <div className="space-y-3 pt-2">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-900 dark:text-white font-heading">
            {isVN 
              ? `Giá Trị Tương Đương Sang Các Tiền Tệ Chính (${cryptoAmount} ${activeCrypto.symbol})` 
              : `Multi-Fiat Equivalents for ${cryptoAmount} ${activeCrypto.symbol}`}
          </h4>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
            1 {activeCrypto.symbol} = ${activeCrypto.priceUSD.toLocaleString()} USD
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {multiFiatSummary.map(item => (
            <div 
              key={item.code}
              onClick={() => {
                setSelectedFiat(item.code);
              }}
              className={`p-3.5 rounded-2xl border transition-all cursor-pointer ${
                selectedFiat === item.code 
                  ? 'bg-brand-cobalt/10 border-brand-cobalt shadow-sm' 
                  : 'bg-slate-50 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 hover:border-brand-cobalt/50'
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                  {item.code} ({item.symbol})
                </span>
                {selectedFiat === item.code && (
                  <CheckCircle2 className="w-3.5 h-3.5 text-brand-cobalt dark:text-blue-400" />
                )}
              </div>
              <div className="text-sm font-mono font-extrabold text-slate-900 dark:text-white truncate">
                {item.formatted}
              </div>
              <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {item.name}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* ── CRYPTO ASSETS 24H TICKER ROW ────────────────────────────────────── */}
      <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
        <div className="flex items-center justify-between mb-3">
          <span className="text-xs font-extrabold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
            {isVN ? 'Bảng Giá & Biến Động 24h Các Đồng Crypto Trong Ví' : 'Wallet Cryptocurrencies & 24h Price Change'}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {cryptoList.slice(0, 6).map(token => {
            const isSelected = token.symbol === selectedCrypto;
            const isPositive = token.change24h >= 0;

            return (
              <button
                key={token.id}
                onClick={() => {
                  setSelectedCrypto(token.symbol);
                  setDirection('cryptoToFiat');
                }}
                className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                  isSelected 
                    ? 'bg-white dark:bg-[#182030] border-brand-cobalt shadow-sm ring-1 ring-brand-cobalt' 
                    : 'bg-slate-50 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-xs text-slate-900 dark:text-white">{token.symbol}</span>
                  <span className={`inline-flex items-center text-[10px] font-bold ${
                    isPositive ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                  }`}>
                    {isPositive ? <TrendingUp className="w-2.5 h-2.5 mr-0.5" /> : <TrendingDown className="w-2.5 h-2.5 mr-0.5" />}
                    {isPositive ? '+' : ''}{token.change24h}%
                  </span>
                </div>

                <div className="text-xs font-mono font-extrabold text-slate-900 dark:text-white mt-1">
                  ${token.priceUSD >= 1 ? token.priceUSD.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : token.priceUSD}
                </div>

                {token.userBalance !== undefined && (
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {isVN ? 'Ví:' : 'Bal:'} {token.userBalance} {token.symbol}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

    </div>
  );
}
