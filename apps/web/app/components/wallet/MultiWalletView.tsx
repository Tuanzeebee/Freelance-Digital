"use client";

import React, { useState } from 'react';
import { 
  Wallet, 
  Check, 
  Copy, 
  Plus, 
  Info, 
  ArrowLeft, 
  X, 
  ShieldCheck,
  RefreshCw,
  Trash2,
  Sparkles,
  ChevronRight,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2
} from 'lucide-react';
import {
  MetaMaskLogo,
  CoreWalletLogo,
  WalletConnectLogo,
  CoinbaseWalletLogo,
  PhantomLogo,
  TrustWalletLogo,
  BinanceWalletLogo,
  OkxLogo,
  RabbyWalletLogo,
  AvalancheNetworkLogo,
  PolygonNetworkLogo,
  BnbNetworkLogo,
  ArbitrumNetworkLogo,
  EthereumNetworkLogo,
  SolanaNetworkLogo,
  BaseNetworkLogo
} from '../shared/WalletLogos';
import DepositFunds from './DepositFunds';

interface MultiWalletViewProps {
  lang: 'VN' | 'EN';
  theme?: 'light' | 'dark';
  onBack?: () => void;
  isEmbedded?: boolean;
}

interface WalletItem {
  id: string;
  provider: 'core' | 'metamask' | 'walletconnect' | 'coinbase' | 'phantom' | 'trust' | 'binance' | 'okx' | 'rabby';
  providerName: string;
  address: string;
  network: string;
  networkKey: 'avalanche' | 'polygon' | 'bnb' | 'arbitrum' | 'ethereum' | 'solana' | 'base';
  balance: string;
  token: string;
  connectedAt: string;
  isPrimary?: boolean;
}

export default function MultiWalletView({ lang = 'VN', theme: _theme = 'light', onBack, isEmbedded = false }: MultiWalletViewProps) {
  const isVN = lang === 'VN';
  const [copiedText, setCopiedText] = useState<string | null>(null);
  const [showConnectModal, setShowConnectModal] = useState(false);
  const [connectingWallet, setConnectingWallet] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<'all' | 'popular' | 'browser' | 'hardware'>('all');
  
  // Deposit and Withdraw states
  const [activeDepositWallet, setActiveDepositWallet] = useState<WalletItem | null>(null);
  const [activeWithdrawWallet, setActiveWithdrawWallet] = useState<WalletItem | null>(null);
  const [withdrawAmountInput, setWithdrawAmountInput] = useState<string>('');
  const [withdrawTargetAddress, setWithdrawTargetAddress] = useState<string>('');
  const [isSimulatingAction, setIsSimulatingAction] = useState(false);
  const [walletToast, setWalletToast] = useState<{ text: string; type: 'success' | 'info' | 'error' } | null>(null);

  const showToast = (text: string, type: 'success' | 'info' | 'error' = 'success') => {
    setWalletToast({ text, type });
    setTimeout(() => setWalletToast(null), 3500);
  };
  
  // Primary and secondary wallets
  const [primaryWallet, setPrimaryWallet] = useState<WalletItem>({
    id: 'primary-1',
    provider: 'core',
    providerName: 'Core Wallet (Avalanche)',
    address: '0x71C8A942E16124578a1c8930c2c2f10b8F2c38A9',
    network: 'Avalanche C-Chain',
    networkKey: 'avalanche',
    balance: '2.45',
    token: 'AVAX',
    connectedAt: '10/05/2025 14:30',
    isPrimary: true
  });

  const [secondaryWallets, setSecondaryWallets] = useState<WalletItem[]>([
    {
      id: 'sec-1',
      provider: 'metamask',
      providerName: 'MetaMask',
      address: '0x82F4a881267812930c2c2f10b8F2c1f99C3d4E21',
      network: 'Polygon PoS',
      networkKey: 'polygon',
      balance: '1.25',
      token: 'POL',
      connectedAt: '12/05/2025'
    },
    {
      id: 'sec-2',
      provider: 'binance',
      providerName: 'Binance Web3 Wallet',
      address: '0x92D1e991206124578a1c8930c2c2f10b8F2cAa7e991F',
      network: 'BNB Smart Chain',
      networkKey: 'bnb',
      balance: '0.85',
      token: 'BNB',
      connectedAt: '15/05/2025'
    },
    {
      id: 'sec-3',
      provider: 'coinbase',
      providerName: 'Coinbase Wallet',
      address: '0x3E5Cb8e991206124578a1c8930c2c2f10b8F27b9f1234',
      network: 'Arbitrum One',
      networkKey: 'arbitrum',
      balance: '1.15',
      token: 'ETH',
      connectedAt: '18/05/2025'
    },
    {
      id: 'sec-4',
      provider: 'phantom',
      providerName: 'Phantom Wallet',
      address: '9zYtK3xW6v5P1m8N2q4L7j0sE1a4b7C9d2F5g8h',
      network: 'Solana Mainnet',
      networkKey: 'solana',
      balance: '4.20',
      token: 'SOL',
      connectedAt: '22/05/2025'
    }
  ]);

  const handleCopy = (address: string, id: string) => {
    navigator.clipboard.writeText(address);
    setCopiedText(id);
    setTimeout(() => setCopiedText(null), 2000);
  };

  const handleSetAsPrimary = (walletToPromote: WalletItem) => {
    const oldPrimary = { ...primaryWallet, isPrimary: false };
    const newSecondaryList = secondaryWallets
      .filter(w => w.id !== walletToPromote.id)
      .concat(oldPrimary);

    setPrimaryWallet({ ...walletToPromote, isPrimary: true });
    setSecondaryWallets(newSecondaryList);
  };

  const handleRemoveWallet = (walletId: string) => {
    setSecondaryWallets(prev => prev.filter(w => w.id !== walletId));
  };

  const handleConfirmWithdrawFromWallet = () => {
    if (!activeWithdrawWallet) return;
    const amount = parseFloat(withdrawAmountInput) || 0.5;
    if (amount > parseFloat(activeWithdrawWallet.balance)) {
      showToast(isVN ? 'Số dư không đủ' : 'Insufficient balance', 'error');
      return;
    }
    setIsSimulatingAction(true);
    setTimeout(() => {
      setIsSimulatingAction(false);
      const newBal = Math.max(0, parseFloat(activeWithdrawWallet.balance) - amount).toFixed(2);
      if (activeWithdrawWallet.isPrimary) {
        setPrimaryWallet(prev => ({ ...prev, balance: newBal }));
      } else {
        setSecondaryWallets(prev => prev.map(w => w.id === activeWithdrawWallet.id ? { ...w, balance: newBal } : w));
      }
      showToast(isVN ? `Rút thành công ${amount} ${activeWithdrawWallet.token}!` : `Successfully withdrew ${amount} ${activeWithdrawWallet.token}!`);
      setActiveWithdrawWallet(null);
    }, 1200);
  };

  const availableProviders = [
    { 
      id: 'core' as const, 
      label: 'Core Wallet', 
      company: 'Ava Labs',
      badge: 'Official Avalanche',
      desc: isVN ? 'Ví chính thức hệ sinh thái Avalanche, Subnets & C-Chain' : 'Official Avalanche Ecosystem & Subnets Wallet',
      network: 'Avalanche C-Chain',
      networkKey: 'avalanche' as const,
      token: 'AVAX',
      category: 'popular'
    },
    { 
      id: 'metamask' as const, 
      label: 'MetaMask', 
      company: 'Consensys',
      badge: 'Most Popular',
      desc: isVN ? 'Ví Web3 đa chuỗi phổ biến nhất thế giới (EVM & L2)' : 'Most widely used decentralized EVM & L2 Web3 wallet',
      network: 'Ethereum Mainnet',
      networkKey: 'ethereum' as const,
      token: 'ETH',
      category: 'popular'
    },
    { 
      id: 'coinbase' as const, 
      label: 'Coinbase Wallet', 
      company: 'Coinbase Inc.',
      badge: 'Base Native',
      desc: isVN ? 'Bảo mật tiêu chuẩn sàn giao dịch, hỗ trợ native Base L2' : 'Institutional-grade security with native Base L2 support',
      network: 'Base L2',
      networkKey: 'base' as const,
      token: 'ETH',
      category: 'popular'
    },
    { 
      id: 'phantom' as const, 
      label: 'Phantom', 
      company: 'Phantom Technologies',
      badge: 'Solana & Multi-Chain',
      desc: isVN ? 'Trải nghiệm mượt mà cho Solana, Bitcoin và chuỗi EVM' : 'Sleek user experience for Solana, Bitcoin, and EVM chains',
      network: 'Solana Mainnet',
      networkKey: 'solana' as const,
      token: 'SOL',
      category: 'popular'
    },
    { 
      id: 'walletconnect' as const, 
      label: 'WalletConnect v2', 
      company: 'WalletConnect Foundation',
      badge: 'Mobile Connect',
      desc: isVN ? 'Giao thức kết nối hơn 500+ ví di động thông qua quét QR' : 'Universal protocol to connect 500+ mobile crypto wallets',
      network: 'Polygon PoS',
      networkKey: 'polygon' as const,
      token: 'POL',
      category: 'popular'
    },
    { 
      id: 'binance' as const, 
      label: 'Binance Web3 Wallet', 
      company: 'Binance',
      badge: 'MPC Tech',
      desc: isVN ? 'Ví bảo mật MPC không cần lưu cụm từ khôi phục (Seed Phrase)' : 'Keyless MPC security integrated with Binance Web3 hub',
      network: 'BNB Smart Chain',
      networkKey: 'bnb' as const,
      token: 'BNB',
      category: 'browser'
    },
    { 
      id: 'okx' as const, 
      label: 'OKX Wallet', 
      company: 'OKX Group',
      badge: '80+ Chains',
      desc: isVN ? 'Ví Web3 mạnh mẽ hỗ trợ hơn 80+ blockchain và DEX aggregator' : 'Comprehensive Web3 portal supporting 80+ chains & aggregators',
      network: 'Arbitrum One',
      networkKey: 'arbitrum' as const,
      token: 'ETH',
      category: 'browser'
    },
    { 
      id: 'trust' as const, 
      label: 'Trust Wallet', 
      company: 'Trust Tech',
      badge: 'Multi-Asset',
      desc: isVN ? 'Ví tự lưu ký an toàn với hơn 10 triệu tài sản số' : 'Secure self-custody wallet supporting 10M+ digital assets',
      network: 'BNB Smart Chain',
      networkKey: 'bnb' as const,
      token: 'BNB',
      category: 'browser'
    },
    { 
      id: 'rabby' as const, 
      label: 'Rabby Wallet', 
      company: 'DeBank',
      badge: 'Pre-Sign Security',
      desc: isVN ? 'Ví Web3 thông minh kiểm tra trước rủi ro hợp đồng thông minh' : 'Game-changing wallet with real-time pre-sign risk scanning',
      network: 'Ethereum Mainnet',
      networkKey: 'ethereum' as const,
      token: 'ETH',
      category: 'browser'
    }
  ];

  const handleConnectWallet = (providerItem: typeof availableProviders[0]) => {
    setConnectingWallet(providerItem.label);
    setTimeout(() => {
      const randomHex = Math.floor(Math.random() * 10000000).toString(16).toUpperCase().padStart(6, '0');
      const randomTail = Math.floor(Math.random() * 10000).toString(16).toUpperCase().padStart(4, '0');
      
      const newWallet: WalletItem = {
        id: `wallet-${Date.now()}`,
        provider: providerItem.id,
        providerName: providerItem.label,
        address: providerItem.networkKey === 'solana' 
          ? `8xK${randomHex}zP1m8N2q4L7j0sE1a4b7C${randomTail}`
          : `0x${randomHex}9206124578a1c8930c2c2f10b8F2c${randomTail}`,
        network: providerItem.network,
        networkKey: providerItem.networkKey,
        balance: (Math.random() * 3 + 0.2).toFixed(2),
        token: providerItem.token,
        connectedAt: new Date().toLocaleDateString('vi-VN')
      };

      setSecondaryWallets(prev => [newWallet, ...prev]);
      setConnectingWallet(null);
      setShowConnectModal(false);
    }, 1200);
  };

  // Helper to render provider logo
  const renderProviderLogo = (provider: WalletItem['provider'], size = "w-8 h-8") => {
    switch (provider) {
      case 'core':
        return <CoreWalletLogo className={size} />;
      case 'metamask':
        return <MetaMaskLogo className={size} />;
      case 'coinbase':
        return <CoinbaseWalletLogo className={size} />;
      case 'phantom':
        return <PhantomLogo className={size} />;
      case 'walletconnect':
        return <WalletConnectLogo className={size} />;
      case 'binance':
        return <BinanceWalletLogo className={size} />;
      case 'okx':
        return <OkxLogo className={size} />;
      case 'trust':
        return <TrustWalletLogo className={size} />;
      case 'rabby':
        return <RabbyWalletLogo className={size} />;
      default:
        return <Wallet className={size} />;
    }
  };

  // Helper to render network logo
  const renderNetworkLogo = (networkKey: WalletItem['networkKey'], size = "w-4 h-4") => {
    switch (networkKey) {
      case 'avalanche':
        return <AvalancheNetworkLogo className={size} />;
      case 'polygon':
        return <PolygonNetworkLogo className={size} />;
      case 'bnb':
        return <BnbNetworkLogo className={size} />;
      case 'arbitrum':
        return <ArbitrumNetworkLogo className={size} />;
      case 'ethereum':
        return <EthereumNetworkLogo className={size} />;
      case 'solana':
        return <SolanaNetworkLogo className={size} />;
      case 'base':
        return <BaseNetworkLogo className={size} />;
      default:
        return <span className="w-2.5 h-2.5 rounded-full bg-brand-cobalt" />;
    }
  };

  const filteredProviders = availableProviders.filter(p => {
    if (selectedCategory === 'all') return true;
    if (selectedCategory === 'popular') return p.category === 'popular';
    return true;
  });

  return (
    <div className={`w-full ${isEmbedded ? '' : 'max-w-6xl mx-auto p-4 md:p-6 bg-[#F8FAFC] dark:bg-[#0B0F17] rounded-3xl'} transition-colors duration-300 text-left`}>
      
      {/* ================= WALLET CONNECTION MODAL WITH OFFICIAL BRAND LOGOS ================= */}
      {showConnectModal && (
        <div className="fixed inset-0 bg-[#0A2540]/65 backdrop-blur-md flex items-center justify-center z-50 p-4">
          <div className="bg-bg-card border border-border-primary rounded-[2rem] p-6 max-w-lg w-full space-y-5 shadow-2xl animate-in scale-in-95 duration-200 text-left relative max-h-[90vh] overflow-y-auto">
            
            <div className="flex justify-between items-center pb-3 border-b border-border-primary/60">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-brand-cobalt/10 text-brand-cobalt flex items-center justify-center shrink-0">
                  <Wallet className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-text-primary font-heading">
                    {isVN ? "Kết nối thương hiệu ví Web3" : "Connect Web3 Wallet Brand"}
                  </h3>
                  <p className="text-[11px] text-text-muted mt-0.5">
                    {isVN ? "Chọn hãng ví chính thức được bảo chứng on-chain" : "Select an official supported wallet provider"}
                  </p>
                </div>
              </div>

              <button 
                onClick={() => setShowConnectModal(false)}
                className="w-8 h-8 rounded-xl bg-bg-secondary hover:bg-border-primary/30 flex items-center justify-center text-text-muted hover:text-text-primary transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {connectingWallet ? (
              <div className="py-10 flex flex-col items-center justify-center text-center space-y-4">
                <div className="relative">
                  <div className="w-16 h-16 rounded-3xl bg-brand-cobalt/10 flex items-center justify-center animate-pulse">
                    <RefreshCw className="w-8 h-8 text-brand-cobalt animate-spin" />
                  </div>
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-extrabold text-text-primary">
                    {isVN ? `Đang đồng bộ chữ ký ${connectingWallet}...` : `Connecting with ${connectingWallet}...`}
                  </p>
                  <p className="text-xs text-text-muted max-w-xs leading-relaxed">
                    {isVN 
                      ? "Vui lòng mở tiện ích mở rộng hoặc ứng dụng ví trên thiết bị để ký xác thực quyền sở hữu địa chỉ." 
                      : "Please approve the cryptographic signature request in your wallet extension to verify ownership."}
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {/* Category filter pills */}
                <div className="flex items-center gap-1.5 p-1 rounded-xl bg-bg-secondary border border-border-primary/60">
                  <button
                    onClick={() => setSelectedCategory('all')}
                    className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      selectedCategory === 'all' 
                        ? 'bg-brand-cobalt text-white shadow-sm' 
                        : 'text-text-muted hover:text-text-primary'
                    }`}
                  >
                    {isVN ? "Tất cả các hãng" : "All Providers"}
                  </button>
                  <button
                    onClick={() => setSelectedCategory('popular')}
                    className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      selectedCategory === 'popular' 
                        ? 'bg-brand-cobalt text-white shadow-sm' 
                        : 'text-text-muted hover:text-text-primary'
                    }`}
                  >
                    {isVN ? "Phổ biến nhất" : "Popular"}
                  </button>
                </div>

                {/* Wallet Brand Cards List */}
                <div className="space-y-2.5 max-h-[50vh] overflow-y-auto pr-1">
                  {filteredProviders.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => handleConnectWallet(p)}
                      className="w-full p-3.5 bg-bg-secondary/60 hover:bg-brand-cobalt/[0.04] dark:hover:bg-brand-cobalt/10 border border-border-primary hover:border-brand-cobalt/40 rounded-2xl text-left flex items-center justify-between transition-all group cursor-pointer"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        {/* Official Vector Logo */}
                        <div className="w-11 h-11 rounded-2xl overflow-hidden flex items-center justify-center shrink-0 shadow-sm border border-border-primary/50 bg-bg-card group-hover:scale-105 transition-transform">
                          {renderProviderLogo(p.id, "w-8 h-8")}
                        </div>

                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="text-xs font-extrabold text-text-primary group-hover:text-brand-cobalt">
                              {p.label}
                            </p>
                            <span className="px-2 py-0.5 rounded-md text-[9px] font-bold bg-brand-cobalt/10 text-brand-cobalt border border-brand-cobalt/20">
                              {p.badge}
                            </span>
                          </div>
                          <p className="text-[11px] text-text-muted truncate mt-0.5">{p.desc}</p>
                        </div>
                      </div>

                      <div className="w-7 h-7 rounded-xl bg-bg-card border border-border-primary flex items-center justify-center text-text-muted group-hover:text-brand-cobalt group-hover:border-brand-cobalt/30 shrink-0 ml-2 shadow-xs">
                        <Plus className="w-4 h-4" />
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Standalone Title Header (Hidden when embedded) */}
      {!isEmbedded && (
        <div className="flex items-center gap-3 mb-6">
          {onBack && (
            <button 
              onClick={onBack}
              className="p-2 rounded-xl hover:bg-bg-secondary transition-colors text-text-muted hover:text-text-primary mr-2 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <div>
            <span className="text-xs font-extrabold text-brand-cobalt uppercase tracking-widest">
              {isVN ? "Quản lý ví liên kết" : "On-chain Wallet Manager"}
            </span>
            <h1 className="text-2xl md:text-3xl font-extrabold text-text-primary tracking-tight leading-none mt-1 font-heading">
              {isVN ? "Kết nối thêm ví (Multi-wallet)" : "Multi-wallet Manager"}
            </h1>
            <p className="text-xs text-text-muted mt-1.5">
              {isVN ? "Quản lý các ví Web3 đã kết nối với tài khoản và hồ sơ freelancer của bạn." : "Safely manage and link multiple cryptographic addresses tied to your freelancer profile."}
            </p>
          </div>
        </div>
      )}

      {/* ================= SUPPORTED WALLET BRANDS LOGO MARQUEE / STRIP ================= */}
      <div className="bg-bg-card border border-border-primary rounded-3xl p-4 sm:p-5 shadow-sm mb-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 mb-3 border-b border-border-primary/50">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-brand-cobalt" />
            <span className="text-xs font-extrabold text-text-primary uppercase tracking-wider">
              {isVN ? "Các thương hiệu ví Web3 được hỗ trợ" : "Supported Web3 Wallet Providers"}
            </span>
          </div>

          <button
            onClick={() => setShowConnectModal(true)}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-cobalt hover:underline cursor-pointer"
          >
            <span>{isVN ? "+ Thêm ví ngay" : "+ Add Wallet"}</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Brand logos showcase row */}
        <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-9 gap-3">
          {[
            { id: 'core' as const, name: 'Core Wallet', logo: <CoreWalletLogo className="w-7 h-7" /> },
            { id: 'metamask' as const, name: 'MetaMask', logo: <MetaMaskLogo className="w-7 h-7" /> },
            { id: 'coinbase' as const, name: 'Coinbase', logo: <CoinbaseWalletLogo className="w-7 h-7" /> },
            { id: 'phantom' as const, name: 'Phantom', logo: <PhantomLogo className="w-7 h-7" /> },
            { id: 'walletconnect' as const, name: 'WalletConnect', logo: <WalletConnectLogo className="w-7 h-7" /> },
            { id: 'binance' as const, name: 'Binance Web3', logo: <BinanceWalletLogo className="w-7 h-7" /> },
            { id: 'okx' as const, name: 'OKX Wallet', logo: <OkxLogo className="w-7 h-7" /> },
            { id: 'trust' as const, name: 'Trust Wallet', logo: <TrustWalletLogo className="w-7 h-7" /> },
            { id: 'rabby' as const, name: 'Rabby Wallet', logo: <RabbyWalletLogo className="w-7 h-7" /> }
          ].map((brand) => (
            <button
              key={brand.id}
              onClick={() => {
                const prov = availableProviders.find(p => p.id === brand.id);
                if (prov) handleConnectWallet(prov);
              }}
              className="flex flex-col items-center justify-center p-3 rounded-2xl bg-bg-secondary/50 hover:bg-brand-cobalt/5 border border-border-primary hover:border-brand-cobalt/30 transition-all group cursor-pointer"
              title={`Connect with ${brand.name}`}
            >
              <div className="w-10 h-10 rounded-xl flex items-center justify-center mb-2 group-hover:scale-110 transition-transform">
                {brand.logo}
              </div>
              <span className="text-[10px] font-bold text-text-muted group-hover:text-text-primary text-center truncate max-w-full">
                {brand.name}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* ================= INNER GRID: LEFT (PRIMARY WALLET) | RIGHT (CONNECTED WALLETS) ================= */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        
        {/* Left Column: Primary Wallet Status Card */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-bg-card border border-border-primary rounded-3xl p-5 sm:p-6 shadow-sm space-y-4">
            
            <div className="flex items-center justify-between pb-3 border-b border-border-primary/60">
              <h3 className="text-xs font-extrabold text-text-primary uppercase tracking-widest flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-500" />
                <span>{isVN ? "Ví chính (Primary Wallet)" : "Primary Payout Wallet"}</span>
              </h3>
              
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[9px] font-extrabold uppercase tracking-wider bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse" />
                {isVN ? "Đang sử dụng" : "Active"}
              </span>
            </div>

            {/* Main Primary Wallet Spec Panel */}
            <div className="p-4 sm:p-5 bg-bg-secondary/60 border border-border-primary rounded-2xl space-y-4 text-left relative overflow-hidden">
              <div className="absolute top-0 right-0 w-36 h-36 bg-brand-cobalt/5 rounded-full blur-2xl pointer-events-none" />
              
              {/* Header inside spec box with Brand Logo */}
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3.5">
                  <div className="w-12 h-12 rounded-2xl bg-bg-card border border-border-primary/80 overflow-hidden flex items-center justify-center shrink-0 shadow-md shadow-brand-cobalt/5">
                    {renderProviderLogo(primaryWallet.provider, "w-8 h-8")}
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-extrabold text-text-primary">{primaryWallet.providerName}</span>
                    </div>
                    <span className="text-[10px] font-mono font-bold uppercase text-text-muted block mt-0.5">{isVN ? "Địa chỉ ví nhận tiền" : "Payout Address"}</span>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <span className="text-xs font-mono font-bold text-brand-cobalt">
                        {`${primaryWallet.address.slice(0, 8)}...${primaryWallet.address.slice(-6)}`}
                      </span>
                      <button 
                        onClick={() => handleCopy(primaryWallet.address, 'primary_wallet')}
                        className="p-1 rounded-lg hover:bg-bg-card text-text-muted hover:text-text-primary transition-colors cursor-pointer"
                        title="Copy address"
                      >
                        {copiedText === 'primary_wallet' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                </div>

                <span className="px-2.5 py-1 text-[9px] font-extrabold uppercase tracking-wider bg-brand-cobalt/10 text-brand-cobalt border border-brand-cobalt/20 rounded-lg">
                  {isVN ? "Ví mặc định" : "Default"}
                </span>
              </div>

              {/* Wallet Stats */}
              <div className="space-y-2.5 pt-2 text-xs border-t border-border-primary/60">
                <div className="flex justify-between items-center py-0.5">
                  <span className="text-text-muted font-bold">{isVN ? "Mạng lưới blockchain" : "Network"}</span>
                  <span className="font-bold text-text-primary flex items-center gap-1.5">
                    {renderNetworkLogo(primaryWallet.networkKey, "w-4 h-4")}
                    <span>{primaryWallet.network}</span>
                  </span>
                </div>

                <div className="flex justify-between items-center py-0.5">
                  <span className="text-text-muted font-bold">{isVN ? "Ngày liên kết" : "Linked Since"}</span>
                  <span className="font-mono font-bold text-text-primary">{primaryWallet.connectedAt}</span>
                </div>

                <div className="flex justify-between items-center pt-2 border-t border-border-primary/60">
                  <span className="text-text-muted font-bold">{isVN ? "Số dư khả dụng" : "Available Balance"}</span>
                  <span className="font-mono text-base font-bold text-brand-cobalt flex items-center gap-1">
                    {primaryWallet.balance} <span className="text-xs font-bold text-text-muted">{primaryWallet.token}</span>
                  </span>
                </div>
              </div>

              {/* Action buttons on primary wallet */}
              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-border-primary/60">
                <button
                  onClick={() => {
                    setActiveDepositWallet(primaryWallet);
                  }}
                  className="py-2 px-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:hover:bg-emerald-900/60 text-emerald-600 dark:text-emerald-400 font-extrabold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-95"
                >
                  <ArrowDownLeft className="w-3.5 h-3.5" />
                  <span>{isVN ? 'Nạp (Deposit)' : 'Deposit'}</span>
                </button>
                <button
                  onClick={() => {
                    setActiveWithdrawWallet(primaryWallet);
                    setWithdrawAmountInput('');
                    setWithdrawTargetAddress('');
                  }}
                  className="py-2 px-3 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-900/60 text-rose-600 dark:text-rose-400 font-extrabold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-95"
                >
                  <ArrowUpRight className="w-3.5 h-3.5" />
                  <span>{isVN ? 'Rút (Withdraw)' : 'Withdraw'}</span>
                </button>
              </div>

            </div>

            {/* Quick action button */}
            <button 
              onClick={() => setShowConnectModal(true)}
              className="w-full py-3 bg-brand-cobalt text-white font-bold text-xs rounded-2xl shadow-md shadow-brand-cobalt/15 hover:bg-brand-cobalt/90 transition-all active:scale-98 cursor-pointer flex items-center justify-center gap-2"
            >
              <Plus className="w-4 h-4" />
              <span>{isVN ? "Kết nối thêm ví mới" : "Connect New Wallet"}</span>
            </button>

          </div>
        </div>

        {/* Right Column: Connected Secondary Multi-wallet lists */}
        <div className="lg:col-span-7 bg-bg-card border border-border-primary rounded-3xl p-5 md:p-6 shadow-sm space-y-4">
          
          <div className="flex items-center justify-between pb-3 border-b border-border-primary/60">
            <div>
              <h3 className="text-xs font-extrabold text-text-primary uppercase tracking-widest">
                {isVN ? "Danh sách ví phụ đã liên kết" : "Connected Secondary Wallets"}
              </h3>
              <p className="text-[10.5px] text-text-muted mt-0.5">
                {isVN ? "Các ví này có thể dùng để chứng thực danh tính hoặc nhận thanh toán phụ" : "Use these addresses for multi-chain credentials and secondary escrow payouts"}
              </p>
            </div>
            
            <span className="text-[11px] font-mono font-bold px-2.5 py-1 rounded-xl bg-bg-secondary text-text-muted border border-border-primary/50">
              {secondaryWallets.length} {isVN ? "Ví" : "Wallets"}
            </span>
          </div>

          {/* Wallets Loop Render list with Logos */}
          <div className="space-y-3">
            {secondaryWallets.map((wallet) => {
              const abbreviatedAddress = `${wallet.address.slice(0, 6)}...${wallet.address.slice(-4)}`;

              return (
                <div 
                  key={wallet.id}
                  className="flex flex-col sm:flex-row items-start sm:items-center justify-between p-4 rounded-2xl hover:bg-bg-secondary/60 border border-border-primary transition-all gap-4 text-left group bg-bg-card"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    {/* Brand provider logo */}
                    <div className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 border border-border-primary bg-bg-secondary shadow-xs">
                      {renderProviderLogo(wallet.provider, "w-7 h-7")}
                    </div>
                    
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-extrabold text-text-primary">{wallet.providerName}</span>
                      </div>

                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className="text-xs font-mono font-bold text-brand-cobalt">
                          {abbreviatedAddress}
                        </span>
                        <button 
                          onClick={() => handleCopy(wallet.address, wallet.id)}
                          className="p-1 rounded-lg hover:bg-bg-secondary text-text-muted hover:text-text-primary transition-colors cursor-pointer"
                          title="Copy address"
                        >
                          {copiedText === wallet.id ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                        </button>
                      </div>
                      
                      <div className="flex items-center gap-2 mt-1">
                        <span className="text-[10px] text-text-muted font-bold flex items-center gap-1">
                          {renderNetworkLogo(wallet.networkKey, "w-3.5 h-3.5")}
                          <span>{wallet.network}</span>
                        </span>
                        <span className="text-[9px] font-mono text-text-muted/60">
                          • {wallet.connectedAt}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Right side stats & options */}
                  <div className="flex items-center justify-between sm:justify-end gap-3 w-full sm:w-auto shrink-0">
                    <div className="text-left sm:text-right">
                      <p className="text-[9px] text-text-muted uppercase font-extrabold tracking-wider leading-none">{isVN ? "Số dư" : "Balance"}</p>
                      <p className="text-xs font-bold text-text-primary font-mono mt-1">
                        {wallet.balance} <span className="text-[10px] text-text-muted">{wallet.token}</span>
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap justify-end">
                      {/* Deposit button */}
                      <button 
                        onClick={() => {
                          setActiveDepositWallet(wallet);
                        }}
                        className="p-1.5 rounded-xl border border-border-primary hover:border-emerald-500/50 hover:bg-emerald-500/10 text-text-muted hover:text-emerald-500 transition-all cursor-pointer"
                        title={isVN ? "Nạp vào ví này" : "Deposit to this wallet"}
                      >
                        <ArrowDownLeft className="w-3.5 h-3.5" />
                      </button>

                      {/* Withdraw button */}
                      <button 
                        onClick={() => {
                          setActiveWithdrawWallet(wallet);
                          setWithdrawAmountInput('');
                          setWithdrawTargetAddress('');
                        }}
                        className="p-1.5 rounded-xl border border-border-primary hover:border-rose-500/50 hover:bg-rose-500/10 text-text-muted hover:text-rose-500 transition-all cursor-pointer"
                        title={isVN ? "Rút từ ví này" : "Withdraw from this wallet"}
                      >
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>

                      {/* Set as primary button */}
                      <button 
                        onClick={() => handleSetAsPrimary(wallet)}
                        className="px-2.5 py-1.5 rounded-xl border border-border-primary hover:border-brand-cobalt/50 hover:bg-brand-cobalt/5 text-[10px] font-bold text-text-muted hover:text-brand-cobalt transition-all cursor-pointer"
                        title={isVN ? "Đặt làm ví chính" : "Set as primary"}
                      >
                        {isVN ? "Đặt ví chính" : "Set Primary"}
                      </button>

                      {/* Remove button */}
                      <button 
                        onClick={() => handleRemoveWallet(wallet.id)}
                        className="p-1.5 rounded-xl border border-border-primary hover:bg-rose-500/10 hover:border-rose-500/20 text-text-muted hover:text-rose-500 transition-all cursor-pointer"
                        title={isVN ? "Ngắt kết nối ví" : "Disconnect wallet"}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                </div>
              );
            })}
          </div>

          {/* Dotted border action trigger */}
          <button 
            onClick={() => setShowConnectModal(true)}
            className="w-full py-3.5 border-2 border-dashed border-border-primary hover:border-brand-cobalt/50 rounded-2xl text-xs font-extrabold text-text-muted hover:text-brand-cobalt hover:bg-brand-cobalt/5 transition-all flex items-center justify-center gap-2 cursor-pointer mt-4"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>{isVN ? "+ Thêm ví liên kết mới" : "+ Link Another Wallet Address"}</span>
          </button>

          {/* Blue Info helper message card */}
          <div className="bg-brand-cobalt/5 border border-brand-cobalt/15 rounded-2xl p-4 flex gap-3.5 items-start mt-6">
            <Info className="w-4.5 h-4.5 text-brand-cobalt shrink-0 mt-0.5" />
            <p className="text-xs text-text-muted leading-relaxed text-left">
              {isVN 
                ? "Bạn có thể kết nối nhiều hãng ví (Core, MetaMask, Coinbase, Phantom, Binance Web3, OKX, Trust Wallet, Rabby) trên nhiều mạng lưới (Avalanche, Ethereum, Polygon, BSC, Solana, Arbitrum, Base) để quản lý tài sản và hợp đồng ký quỹ. Ví chính sẽ tự động nhận thanh toán sau khi hoàn tất milestone." 
                : "Bridge multiple Web3 wallet brands (Core, MetaMask, Coinbase, Phantom, Binance Web3, OKX, Trust Wallet, Rabby) across chains to manage digital credentials and smart escrow payments. The primary wallet automatically receives payouts upon milestone approvals."
              }
            </p>
          </div>

        </div>

      </div>

      {/* ================= TOAST NOTIFICATION ================= */}
      {walletToast && (
        <div className="fixed top-20 right-6 z-50 p-4 rounded-2xl bg-emerald-600 text-white shadow-xl shadow-emerald-600/30 flex items-center gap-3 border border-emerald-400/30 max-w-md animate-in slide-in-from-top-4 duration-300">
          <div className="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-4 h-4 text-white" />
          </div>
          <div className="flex-1 text-xs font-bold leading-relaxed">
            {walletToast.text}
          </div>
          <button onClick={() => setWalletToast(null)} className="p-1 hover:bg-white/20 rounded-lg cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ================= QUICK DEPOSIT MODAL ================= */}
      {activeDepositWallet && (
        <DepositFunds
          lang={lang}
          defaultCurrency={activeDepositWallet.token}
          depositAddress={activeDepositWallet.address}
          isModal={true}
          onClose={() => setActiveDepositWallet(null)}
          onDepositSuccess={(details) => {
            const added = details.amount;
            if (activeDepositWallet.isPrimary) {
              setPrimaryWallet(prev => ({
                ...prev,
                balance: (parseFloat(prev.balance) + added).toFixed(2)
              }));
            } else {
              setSecondaryWallets(prev => prev.map(w => {
                if (w.id === activeDepositWallet.id) {
                  const newBal = (parseFloat(w.balance) + added).toFixed(2);
                  return { ...w, balance: newBal };
                }
                return w;
              }));
            }
            setWalletToast({
              type: 'success',
              text: isVN 
                ? `Đã nạp thành công +${added} ${activeDepositWallet.token} vào ví ${activeDepositWallet.providerName}!` 
                : `Successfully deposited +${added} ${activeDepositWallet.token} to ${activeDepositWallet.providerName}!`
            });
            setTimeout(() => setWalletToast(null), 4000);
            setActiveDepositWallet(null);
          }}
        />
      )}

      {/* ================= QUICK WITHDRAW MODAL ================= */}
      {activeWithdrawWallet && (
        <div className="fixed inset-0 bg-slate-900/65 backdrop-blur-md flex items-center justify-center z-50 p-4">
          <div className="bg-bg-card border border-border-primary rounded-[2rem] p-6 max-w-md w-full space-y-5 shadow-2xl animate-in scale-in-95 duration-200 text-left relative">
            <div className="flex items-center justify-between pb-3 border-b border-border-primary/60">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-rose-500/10 text-rose-600 flex items-center justify-center shrink-0">
                  <ArrowUpRight className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-text-primary">
                    {isVN ? `Rút từ ${activeWithdrawWallet.providerName}` : `Withdraw from ${activeWithdrawWallet.providerName}`}
                  </h3>
                  <p className="text-[11px] text-text-muted">
                    {isVN ? `Số dư khả dụng: ${activeWithdrawWallet.balance} ${activeWithdrawWallet.token}` : `Available: ${activeWithdrawWallet.balance} ${activeWithdrawWallet.token}`}
                  </p>
                </div>
              </div>
              <button onClick={() => setActiveWithdrawWallet(null)} className="p-1.5 rounded-xl hover:bg-bg-secondary text-text-muted cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-text-primary">
                  {isVN ? 'Địa chỉ ví nhận:' : 'Recipient Address:'}
                </label>
                <input
                  type="text"
                  placeholder="0x..."
                  value={withdrawTargetAddress}
                  onChange={(e) => setWithdrawTargetAddress(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-bg-secondary border border-border-primary rounded-xl text-xs font-mono font-bold text-text-primary outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-text-primary">
                  {isVN ? `Số lượng rút (${activeWithdrawWallet.token}):` : `Amount (${activeWithdrawWallet.token}):`}
                </label>
                <input
                  type="number"
                  step="any"
                  placeholder="0.00"
                  value={withdrawAmountInput}
                  onChange={(e) => setWithdrawAmountInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-bg-secondary border border-border-primary rounded-xl text-sm font-mono font-bold text-text-primary outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-border-primary/60">
              <button
                onClick={() => setActiveWithdrawWallet(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-text-muted hover:bg-bg-secondary cursor-pointer"
              >
                {isVN ? 'Hủy' : 'Cancel'}
              </button>
              <button
                disabled={isSimulatingAction}
                onClick={handleConfirmWithdrawFromWallet}
                className="px-5 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-extrabold shadow-md shadow-rose-600/20 transition-all active:scale-95 flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {isSimulatingAction ? <RefreshCw className="w-4 h-4 animate-spin" /> : <ArrowUpRight className="w-4 h-4" />}
                <span>{isVN ? 'Xác nhận Rút' : 'Confirm Withdraw'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
