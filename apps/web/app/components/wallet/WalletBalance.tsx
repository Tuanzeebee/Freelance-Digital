"use client";

import React, { useState, useEffect } from 'react';
import { 
  Eye, 
  EyeOff, 
  Wallet, 
  ArrowUpRight, 
  ArrowRightLeft, 
  Copy, 
  Check, 
  TrendingUp, 
  TrendingDown, 
  Plus
} from 'lucide-react';

export interface WalletBalanceProps {
  lang?: 'VN' | 'EN';
  theme?: 'light' | 'dark';
  totalUSD?: number;
  ethRate?: number;
  vndRate?: number;
  availableUSD?: number;
  lockedEscrowUSD?: number;
  stakedUSD?: number;
  change24hPercentage?: number;
  walletAddress?: string;
  /** Live Fuji balance in AVAX. Replaces every USD-derived figure (ADR-011: never converted to VND). */
  avax?: string;
  variant?: 'gradient' | 'card' | 'compact';
  onDepositClick?: () => void;
  onWithdrawClick?: () => void;
  onTransferClick?: () => void;
  onAddressClick?: () => void;
  className?: string;
}

export default function WalletBalance({
  lang = 'VN',
  theme: _theme = 'light',
  totalUSD = 2789.24,
  ethRate = 3105.25,
  vndRate = 25400,
  availableUSD = 1845.50,
  lockedEscrowUSD = 650.00,
  stakedUSD = 293.74,
  change24hPercentage = +3.42,
  walletAddress = '0x71C8A942E16124578a1c8930c2c2f10b8F2c38A9',
  avax,
  variant = 'gradient',
  onDepositClick,
  onWithdrawClick,
  onTransferClick,
  onAddressClick,
  className = ''
}: WalletBalanceProps) {
  const isVN = lang === 'VN';

  // Privacy State: Toggle visibility of funds
  const [isVisible, setIsVisible] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('prova_wallet_balance_visible');
      return saved !== null ? JSON.parse(saved) : true;
    } catch {
      return true;
    }
  });

  // Secondary Currency Mode: 'ETH' | 'VND' | 'PROVA'
  const [secondaryCurrency, setSecondaryCurrency] = useState<'ETH' | 'VND' | 'PROVA'>('ETH');
  const [isCopied, setIsCopied] = useState(false);

  // Sync privacy state with localStorage & custom window event
  const toggleVisibility = () => {
    const newState = !isVisible;
    setIsVisible(newState);
    try {
      localStorage.setItem('prova_wallet_balance_visible', JSON.stringify(newState));
      window.dispatchEvent(new CustomEvent('prova_balance_visibility_change', { detail: newState }));
    } catch {
      // ignore
    }
  };

  // Listen to external visibility changes
  useEffect(() => {
    const handleSync = (e: Event) => {
      if (e instanceof CustomEvent && typeof e.detail === 'boolean') {
        setIsVisible(e.detail);
      }
    };
    window.addEventListener('prova_balance_visibility_change', handleSync);
    return () => window.removeEventListener('prova_balance_visibility_change', handleSync);
  }, []);

  // Formatters
  const ethEquivalent = ethRate > 0 ? totalUSD / ethRate : 0;
  const vndEquivalent = totalUSD * vndRate;
  const provaEquivalent = totalUSD / 0.297; // PROVA @ $0.297

  const live = avax !== undefined;
  const unit = live ? 'AVAX' : 'USD';
  const networkLabel = live ? 'Fuji · demo' : 'Arbitrum & Base L2';
  const formattedPrimaryBalance = isVisible
    ? live
      ? avax
      : `$${totalUSD.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : '••••••••';

  const getFormattedSecondary = () => {
    if (!isVisible) return '••••';
    switch (secondaryCurrency) {
      case 'ETH':
        return `≈ ${ethEquivalent.toFixed(4)} ETH`;
      case 'VND':
        return `≈ ${vndEquivalent.toLocaleString('vi-VN')} ₫`;
      case 'PROVA':
        return `≈ ${provaEquivalent.toLocaleString('en-US', { maximumFractionDigits: 0 })} PROVA`;
      default:
        return `≈ ${ethEquivalent.toFixed(4)} ETH`;
    }
  };

  const handleCopyAddress = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (walletAddress) {
      navigator.clipboard.writeText(walletAddress);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2000);
    }
    if (onAddressClick) onAddressClick();
  };

  const changeUSD = (totalUSD * Math.abs(change24hPercentage)) / 100;

  // COMPACT VARIANT
  if (variant === 'compact') {
    return (
      <div className={`p-4 rounded-2xl bg-bg-card border border-border-primary shadow-sm flex items-center justify-between gap-4 text-left ${className}`}>
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-brand-cobalt/10 text-brand-cobalt flex items-center justify-center shrink-0">
            <Wallet className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-1.5 text-xs text-text-muted font-bold">
              <span>{isVN ? 'Tổng số dư ví' : 'Total Balance'}</span>
              <button
                type="button"
                onClick={toggleVisibility}
                className="p-1 text-text-muted hover:text-text-primary rounded-md transition-colors cursor-pointer"
                title={isVisible ? (isVN ? 'Ẩn số dư' : 'Hide balance') : (isVN ? 'Hiện số dư' : 'Show balance')}
              >
                {isVisible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              </button>
            </div>
            <div className="text-lg font-extrabold text-text-primary font-mono tracking-tight">
              {formattedPrimaryBalance}
            </div>
          </div>
        </div>

        <div className="text-right">
          {live ? (
            <span className="text-[10px] font-bold text-text-muted">{networkLabel}</span>
          ) : (
            <>
              <div className="text-xs font-mono font-bold text-text-muted">
                {getFormattedSecondary()}
              </div>
              <span className={`inline-flex items-center text-[10px] font-bold ${change24hPercentage >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                {change24hPercentage >= 0 ? '+' : ''}{change24hPercentage}% (24h)
              </span>
            </>
          )}
        </div>
      </div>
    );
  }

  // CARD VARIANT (Standard dashboard surface)
  if (variant === 'card') {
    return (
      <div className={`rounded-3xl bg-bg-card border border-border-primary p-6 shadow-sm relative overflow-hidden text-left space-y-5 ${className}`}>
        {/* Top Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-brand-cobalt/10 text-brand-cobalt flex items-center justify-center">
              <Wallet className="w-4 h-4" />
            </div>
            <span className="text-xs font-extrabold text-text-muted uppercase tracking-wider">
              {isVN ? 'Tổng tài sản ước tính' : 'Estimated Total Assets'}
            </span>
            <button 
              type="button"
              onClick={toggleVisibility} 
              className="text-text-muted hover:text-text-primary p-1.5 rounded-lg hover:bg-bg-secondary transition-colors cursor-pointer"
              title={isVisible ? (isVN ? 'Ẩn số dư bảo mật' : 'Hide balance') : (isVN ? 'Hiện số dư' : 'Show balance')}
            >
              {isVisible ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4 text-brand-cobalt" />}
            </button>
          </div>

          <div className="flex items-center gap-2">
            <span className="px-2.5 py-1 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 text-[10px] font-extrabold flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              <span>{networkLabel}</span>
            </span>
          </div>
        </div>

        {/* Primary and Secondary Balance Block */}
        <div className="space-y-1.5">
          <div className="flex items-baseline gap-2">
            <span className="text-3xl sm:text-4xl font-extrabold tracking-tight text-text-primary font-heading">
              {formattedPrimaryBalance}
            </span>
            <span className="text-sm font-extrabold text-text-muted font-mono">{unit}</span>
          </div>

          {!live && <div className="flex items-center gap-3 flex-wrap text-xs">
            <div className="flex items-center gap-1.5 bg-bg-secondary px-2.5 py-1 rounded-xl border border-border-primary/60 font-mono font-bold text-text-primary">
              <span>{getFormattedSecondary()}</span>
              <button
                type="button"
                onClick={() => setSecondaryCurrency(prev => prev === 'ETH' ? 'VND' : prev === 'VND' ? 'PROVA' : 'ETH')}
                className="text-[10px] text-brand-cobalt hover:underline ml-1 cursor-pointer font-sans"
              >
                [{secondaryCurrency}]
              </button>
            </div>

            <div className={`flex items-center gap-1 font-bold text-xs ${change24hPercentage >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
              {change24hPercentage >= 0 ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
              <span>{change24hPercentage >= 0 ? '+' : ''}{change24hPercentage}%</span>
              <span className="text-text-muted font-normal">
                ({isVisible ? `${change24hPercentage >= 0 ? '+' : '-'}$${changeUSD.toFixed(2)}` : '••••'})
              </span>
            </div>
          </div>}
        </div>

        {/* Allocation breakdown */}
        {!live && <div className="grid grid-cols-3 gap-2 pt-2 border-t border-border-primary/60 text-xs">
          <div className="p-2.5 rounded-xl bg-bg-secondary/70 border border-border-primary/40">
            <span className="text-[10px] text-text-muted block">{isVN ? 'Khả dụng:' : 'Available:'}</span>
            <span className="font-bold text-text-primary font-mono">
              {isVisible ? `$${availableUSD.toLocaleString()}` : '••••'}
            </span>
          </div>
          <div className="p-2.5 rounded-xl bg-bg-secondary/70 border border-border-primary/40">
            <span className="text-[10px] text-text-muted block">{isVN ? 'Ký quỹ Escrow:' : 'In Escrow:'}</span>
            <span className="font-bold text-amber-600 dark:text-amber-400 font-mono">
              {isVisible ? `$${lockedEscrowUSD.toLocaleString()}` : '••••'}
            </span>
          </div>
          <div className="p-2.5 rounded-xl bg-bg-secondary/70 border border-border-primary/40">
            <span className="text-[10px] text-text-muted block">{isVN ? 'Staked & Lãi:' : 'Staked/Yield:'}</span>
            <span className="font-bold text-indigo-600 dark:text-indigo-400 font-mono">
              {isVisible ? `$${stakedUSD.toLocaleString()}` : '••••'}
            </span>
          </div>
        </div>}

        {/* Action Buttons */}
        <div className="flex items-center justify-between gap-2 pt-2 border-t border-border-primary/60 flex-wrap">
          <div className="flex items-center gap-2">
            {onDepositClick && (
              <button
                type="button"
                onClick={onDepositClick}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow-sm transition-all active:scale-95 flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isVN ? 'Nạp tiền' : 'Deposit'}</span>
              </button>
            )}

            {onWithdrawClick && (
              <button
                type="button"
                onClick={onWithdrawClick}
                className="px-3.5 py-2 rounded-xl bg-bg-secondary hover:bg-border-primary text-text-primary text-xs font-extrabold border border-border-primary transition-all active:scale-95 flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowUpRight className="w-3.5 h-3.5 text-rose-500" />
                <span>{isVN ? 'Rút tiền' : 'Withdraw'}</span>
              </button>
            )}

            {onTransferClick && (
              <button
                type="button"
                onClick={onTransferClick}
                className="px-3 py-2 rounded-xl bg-brand-cobalt/10 hover:bg-brand-cobalt/20 text-brand-cobalt text-xs font-extrabold transition-all active:scale-95 flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowRightLeft className="w-3.5 h-3.5" />
                <span>{isVN ? 'Chuyển' : 'Transfer'}</span>
              </button>
            )}
          </div>

          {walletAddress && (
            <button
              type="button"
              onClick={handleCopyAddress}
              className="text-[11px] font-mono text-text-muted hover:text-brand-cobalt flex items-center gap-1 cursor-pointer transition-colors p-1 rounded-lg hover:bg-bg-secondary"
              title="Copy address"
            >
              <span>{walletAddress.slice(0, 6)}...{walletAddress.slice(-4)}</span>
              {isCopied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
            </button>
          )}
        </div>
      </div>
    );
  }

  // GRADIENT HERO VARIANT (Default Cobalt Web3 Style)
  return (
    <div className={`rounded-3xl bg-gradient-to-br from-[#1E56FD] via-[#0A44FD] to-[#0135DE] p-6 text-white relative overflow-hidden shadow-xl shadow-[#0A44FD]/15 flex flex-col justify-between min-h-[230px] text-left ${className}`}>
      {/* Background Radial Glow */}
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(255,255,255,0.18),transparent_45%)] pointer-events-none" />

      {/* Top Header Row */}
      <div className="flex justify-between items-center z-10 gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-extrabold text-white/90 uppercase tracking-wider">
            {isVN ? 'Tổng tài sản ước tính' : 'Estimated Total Assets'}
          </span>
          <button 
            type="button"
            id="btn-toggle-wallet-privacy"
            onClick={toggleVisibility} 
            className="text-white/70 hover:text-white cursor-pointer p-1.5 rounded-lg hover:bg-white/10 transition-colors active:scale-90"
            title={isVisible ? (isVN ? 'Ẩn số dư ví' : 'Hide balance') : (isVN ? 'Hiện số dư ví' : 'Show balance')}
          >
            {isVisible ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4 text-emerald-300" />}
          </button>
        </div>
        
        <div className="flex items-center gap-2">
          <span className="px-2.5 py-1 rounded-xl bg-white/15 border border-white/20 text-[10px] font-extrabold flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            <span>{networkLabel}</span>
          </span>
        </div>
      </div>

      {/* Main Balance Row */}
      <div className="my-3.5 z-10 text-left space-y-1">
        <div className="flex items-baseline gap-2">
          <span className="text-3xl sm:text-4xl font-extrabold tracking-tight font-sans text-white">
            {formattedPrimaryBalance}
          </span>
          <span className="text-lg font-extrabold text-white/90 font-mono">{unit}</span>
        </div>

        {!live && <div className="flex items-center gap-2 text-xs font-bold text-white/80 font-mono flex-wrap">
          <span>{getFormattedSecondary()}</span>
          <button
            type="button"
            onClick={() => setSecondaryCurrency(prev => prev === 'ETH' ? 'VND' : prev === 'VND' ? 'PROVA' : 'ETH')}
            className="text-[10px] bg-white/20 hover:bg-white/30 text-white px-2 py-0.5 rounded-md transition-colors font-sans cursor-pointer"
            title="Đổi loại tiền tệ phụ"
          >
            {secondaryCurrency} ▾
          </button>
          <span className="text-white/60">•</span>
          <span className="text-emerald-300 flex items-center gap-0.5">
            <TrendingUp className="w-3 h-3" />
            {change24hPercentage >= 0 ? `+${change24hPercentage}%` : `${change24hPercentage}%`} 24h
          </span>
        </div>}
      </div>

      {/* Bottom Action Row */}
      <div className="z-10 pt-3 border-t border-white/15 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          {onDepositClick && (
            <button
              type="button"
              onClick={onDepositClick}
              className="px-3.5 py-1.5 rounded-xl bg-white text-brand-cobalt hover:bg-white/90 text-xs font-extrabold shadow-sm transition-all active:scale-95 flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isVN ? 'Nạp tiền ngay' : 'Deposit Now'}</span>
            </button>
          )}

          {onWithdrawClick && (
            <button
              type="button"
              onClick={onWithdrawClick}
              className="px-3.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-extrabold border border-white/20 transition-all active:scale-95 flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
              <span>{isVN ? 'Rút về ví/bank' : 'Withdraw'}</span>
            </button>
          )}

          {onTransferClick && (
            <button
              type="button"
              onClick={onTransferClick}
              className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-extrabold border border-white/15 transition-all active:scale-95 flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowRightLeft className="w-3 h-3" />
              <span>{isVN ? 'Chuyển P2P' : 'Transfer'}</span>
            </button>
          )}
        </div>

        {walletAddress && (
          <button
            type="button"
            onClick={handleCopyAddress}
            className="text-[11px] font-mono text-white/75 hover:text-white flex items-center gap-1 cursor-pointer transition-colors p-1 rounded-lg hover:bg-white/10"
            title="Click to copy full address"
          >
            <span>Address: {walletAddress.slice(0, 6)}...{walletAddress.slice(-4)}</span>
            {isCopied ? <Check className="w-3 h-3 text-emerald-300" /> : <Copy className="w-3 h-3 text-white/60" />}
          </button>
        )}
      </div>

      {/* SVG Sparkline Decorative Chart in Background */}
      <div className="absolute bottom-0 left-0 right-0 h-[80px] pointer-events-none z-0 opacity-30">
        <svg viewBox="0 0 500 100" preserveAspectRatio="none" className="w-full h-full">
          <path d="M0,80 Q70,40 140,65 T280,35 Q350,15 420,55 T500,20 L500,100 L0,100 Z" fill="rgba(255,255,255,0.2)" />
          <path d="M0,80 Q70,40 140,65 T280,35 Q350,15 420,55 T500,20" fill="none" stroke="#ffffff" strokeWidth="2" />
        </svg>
      </div>
    </div>
  );
}
