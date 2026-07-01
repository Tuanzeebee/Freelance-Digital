"use client";

import React, { useState } from 'react';
import { 
  Wallet, 
  Check, 
  Copy, 
  MoreVertical, 
  Plus, 
  Info, 
  ArrowLeft, 
  X, 
  Coins, 
  RefreshCw
} from 'lucide-react';

interface MultiWalletViewProps {
  lang: 'VN' | 'EN';
  theme: 'light' | 'dark';
  onBack?: () => void;
}

interface WalletItem {
  address: string;
  network: string;
  balance: string;
  token: string;
  color: string;
  connectedAt: string;
}

export default function MultiWalletView({ lang, onBack }: MultiWalletViewProps) {
  const isVN = lang === 'VN';
  const [copiedText, setCopiedText] = useState<string | null>(null);
  const [showConnectModal, setShowConnectModal] = useState(false);
  const [connectingWallet, setConnectingWallet] = useState<string | null>(null);
  
  // Hardcoded initial list of secondary wallets matching screen 4 exactly
  const [wallets, setWallets] = useState<WalletItem[]>([
    {
      address: '0x82F4a881267812930c2c2f10b8F2c1f99C3d',
      network: 'Polygon',
      balance: '1.25',
      token: 'MATIC',
      color: 'bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/20',
      connectedAt: '12/05/2025'
    },
    {
      address: '0x92D1e991206124578a1c8930c2c2f10b8F2cAa7e',
      network: 'BNB Smart Chain',
      balance: '0.85',
      token: 'BNB',
      color: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20',
      connectedAt: '15/05/2025'
    },
    {
      address: '0x3E5Cb8e991206124578a1c8930c2c2f10b8F27b9f',
      network: 'Arbitrum One',
      balance: '1.15',
      token: 'ETH',
      color: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20',
      connectedAt: '18/05/2025'
    }
  ]);

  const handleCopy = (address: string, id: string) => {
    navigator.clipboard.writeText(address);
    setCopiedText(id);
    setTimeout(() => setCopiedText(null), 2000);
  };

  const handleConnectWallet = (walletType: string) => {
    setConnectingWallet(walletType);
    setTimeout(() => {
      // Create a randomly generated mock wallet address
      const randomHex = Math.floor(Math.random() * 10000000).toString(16).toUpperCase();
      const mockAddress = `0x${randomHex}...7F2B`;
      
      const newWallet: WalletItem = {
        address: `0x${randomHex}9206124578a1c8930c2c2f10b8F2c7F2B`,
        network: walletType === 'metamask' ? 'Ethereum' : 'Solana Devnet',
        balance: '0.50',
        token: walletType === 'metamask' ? 'ETH' : 'SOL',
        color: walletType === 'metamask' 
          ? 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/20' 
          : 'bg-teal-500/10 text-teal-600 dark:text-teal-400 border-teal-500/20',
        connectedAt: '01/07/2026'
      };

      setWallets([...wallets, newWallet]);
      setConnectingWallet(null);
      setShowConnectModal(false);
    }, 1500);
  };

  return (
    <div className="w-full max-w-6xl mx-auto p-4 md:p-6 bg-[#F8FAFC] dark:bg-[#0B0F17] rounded-3xl transition-colors duration-300">
      
      {/* Wallet Connection Simulation Modal overlay */}
      {showConnectModal && (
        <div className="fixed inset-0 bg-slate-900/65 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 max-w-sm w-full space-y-5 shadow-2xl animate-in scale-in-95 duration-200 text-left">
            <div className="flex justify-between items-center pb-2 border-b border-slate-100 dark:border-slate-850">
              <h3 className="text-sm font-black text-slate-800 dark:text-white uppercase tracking-wider">
                {isVN ? "Chọn loại ví kết nối" : "Select Wallet Provider"}
              </h3>
              <button 
                onClick={() => setShowConnectModal(false)}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {connectingWallet ? (
              <div className="py-6 flex flex-col items-center justify-center text-center space-y-3">
                <RefreshCw className="w-8 h-8 text-indigo-500 animate-spin" />
                <p className="text-xs font-bold text-slate-700 dark:text-slate-350">
                  {isVN ? `Đang kết nối ${connectingWallet}...` : `Connecting with ${connectingWallet}...`}
                </p>
                <p className="text-[10px] text-slate-400">
                  {isVN ? "Vui lòng phê duyệt chữ ký xác minh trên phần mở rộng ví." : "Please authorize signature credentials prompt inside your wallet provider extension."}
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {[
                  { id: 'metamask', label: 'MetaMask', desc: 'Popular decentralized Ethereum provider' },
                  { id: 'walletconnect', label: 'WalletConnect', desc: 'Scan QR using any supported Web3 App' },
                  { id: 'coinbase', label: 'Coinbase Wallet', desc: 'Secure institutional crypto storage' }
                ].map((p) => (
                  <button
                    key={p.id}
                    onClick={() => handleConnectWallet(p.label)}
                    className="w-full p-3 bg-slate-50 hover:bg-indigo-50/50 dark:bg-slate-900/50 dark:hover:bg-indigo-950/20 border border-slate-200 dark:border-slate-800/80 rounded-xl text-left flex items-center justify-between transition-all group cursor-pointer"
                  >
                    <div>
                      <p className="text-xs font-black text-slate-800 dark:text-white group-hover:text-indigo-500">
                        {p.label}
                      </p>
                      <p className="text-[9px] text-slate-400 mt-0.5">{p.desc}</p>
                    </div>
                    <Plus className="w-4 h-4 text-slate-300 group-hover:text-indigo-500 shrink-0" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Top Title Row */}
      <div className="flex items-center gap-3 mb-6">
        {onBack && (
          <button 
            onClick={onBack}
            className="p-2 rounded-xl hover:bg-slate-200/60 dark:hover:bg-slate-850 transition-colors text-slate-600 dark:text-slate-400 mr-2 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
        )}
        <div>
          <span className="text-xs font-black text-indigo-500 uppercase tracking-widest">
            {isVN ? "Quản lý ví liên kết" : "On-chain Wallet Manager"}
          </span>
          <h1 className="text-2xl md:text-3xl font-black text-slate-900 dark:text-white tracking-tight leading-none mt-1">
            {isVN ? "Kết nối thêm ví (Multi-wallet)" : "Multi-wallet Manager"}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
            {isVN ? "Quản lý các ví đã kết nối với tài khoản của bạn." : "Safely manage and bridge multiple cryptographic network addresses tied to your account identity."}
          </p>
        </div>
      </div>

      {/* Inner Grid layout: Left 35% (Primary Wallet details) | Right 65% (Multi-wallet list) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        
        {/* Left Column (35% width): Primary Wallet Status Card */}
        <div className="lg:col-span-4 space-y-4">
          <div className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 rounded-3xl p-5 shadow-sm space-y-4">
            
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800/60">
              <h3 className="text-xs font-black text-slate-750 dark:text-slate-300 uppercase tracking-widest">
                {isVN ? "Ví chính" : "Primary Wallet"}
              </h3>
              
              {/* Connected Active badge */}
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-emerald-500/10 text-emerald-600 border border-emerald-500/15">
                <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse" />
                {isVN ? "Ví đã kết nối" : "Connected"}
              </span>
            </div>

            {/* Main Primary Wallet Spec Panel */}
            <div className="p-4 bg-slate-50 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-800/80 rounded-2xl space-y-4 text-left relative overflow-hidden">
              <div className="absolute top-0 right-0 w-24 h-24 bg-indigo-500/5 rounded-full blur-2xl pointer-events-none" />
              
              {/* Header inside spec box */}
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-indigo-500 text-white flex items-center justify-center shrink-0 shadow">
                    <Wallet className="w-4.5 h-4.5" />
                  </div>
                  <div>
                    <span className="text-[9px] font-mono font-black uppercase text-slate-400">Address</span>
                    <span className="text-xs font-mono font-bold block text-slate-800 dark:text-white">
                      0x71A3...8F2c
                    </span>
                  </div>
                </div>

                {/* Primary Wallet tag label */}
                <span className="px-2 py-0.5 text-[8px] font-black uppercase tracking-wider bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 border border-indigo-100 dark:border-indigo-900/40 rounded-md">
                  {isVN ? "Ví chính" : "Primary"}
                </span>
              </div>

              {/* Wallet Stats */}
              <div className="space-y-2 pt-1 text-xs text-slate-600 dark:text-slate-350">
                <div className="flex justify-between items-center py-0.5">
                  <span className="text-slate-400 font-bold">Network</span>
                  <span className="font-bold text-slate-800 dark:text-white flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[#627EEA]" />
                    Ethereum
                  </span>
                </div>

                <div className="flex justify-between items-center py-0.5">
                  <span className="text-slate-400 font-bold">{isVN ? "Ngày kết nối" : "Linked On"}</span>
                  <span className="font-mono font-bold text-slate-700 dark:text-slate-250">10/05/2025 14:30</span>
                </div>

                <div className="flex justify-between items-center pt-2.5 border-t border-slate-200/60 dark:border-slate-800/60">
                  <span className="text-slate-400 font-bold">{isVN ? "Số dư" : "Balance"}</span>
                  <span className="font-mono text-sm font-black text-indigo-500">
                    2.45 ETH
                  </span>
                </div>
              </div>

            </div>

            {/* Manage wallet secondary trigger button */}
            <button className="w-full py-2.5 bg-white dark:bg-[#1C2534] hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-black rounded-xl text-slate-750 dark:text-slate-250 transition-all active:scale-98 cursor-pointer">
              {isVN ? "Quản lý ví" : "Manage Wallet settings"}
            </button>

          </div>
        </div>

        {/* Right Column (65% width): Connected Secondary Multi-wallet lists */}
        <div className="lg:col-span-8 bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 rounded-3xl p-5 md:p-6 shadow-sm space-y-4">
          
          <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800/60">
            <h3 className="text-xs font-black text-slate-750 dark:text-slate-300 uppercase tracking-widest">
              {isVN ? "Danh sách ví đã kết nối" : "Connected Multi-wallet List"}
            </h3>
            
            <span className="text-[10px] font-mono font-black text-slate-400">
              {wallets.length} {isVN ? "Ví phụ" : "Secondary wallets"}
            </span>
          </div>

          {/* Wallets Loop Render list */}
          <div className="space-y-3">
            {wallets.map((wallet, index) => {
              const abbreviatedAddress = `${wallet.address.slice(0, 6)}...${wallet.address.slice(-4)}`;
              const walletId = `wallet_${index}`;

              return (
                <div 
                  key={index}
                  className="flex flex-col sm:flex-row items-start sm:items-center justify-between p-3.5 rounded-2xl hover:bg-slate-50 dark:hover:bg-slate-900/40 border border-slate-100 dark:border-slate-850 transition-all gap-4 text-left"
                >
                  <div className="flex items-center gap-3">
                    {/* Coin token network visual badge */}
                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center font-black text-xs shrink-0 border ${wallet.color}`}>
                      <Coins className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-mono font-black text-slate-800 dark:text-white">
                          {abbreviatedAddress}
                        </span>
                        <button 
                          onClick={() => handleCopy(wallet.address, walletId)}
                          className="p-1 rounded hover:bg-slate-200/50 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
                        >
                          {copiedText === walletId ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                        </button>
                      </div>
                      
                      {/* Network subtitle */}
                      <span className="text-[10px] text-slate-400 font-bold block mt-0.5">
                        {wallet.network}
                      </span>
                    </div>
                  </div>

                  {/* Right side stats & options */}
                  <div className="flex items-center justify-between sm:justify-end gap-6 w-full sm:w-auto">
                    <div className="text-left sm:text-right">
                      <p className="text-[9px] text-slate-400 uppercase font-black tracking-wider leading-none">{isVN ? "Số dư" : "Balance"}</p>
                      <p className="text-xs font-black text-slate-850 dark:text-white font-mono mt-1">
                        {wallet.balance} <span className="text-[10px] text-slate-400">{wallet.token}</span>
                      </p>
                    </div>

                    <div className="flex items-center gap-1">
                      <button className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-850 text-slate-400 hover:text-slate-700 transition-all cursor-pointer">
                        <MoreVertical className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                </div>
              );
            })}
          </div>

          {/* Dotted border action trigger matching mockup */}
          <button 
            onClick={() => setShowConnectModal(true)}
            className="w-full py-3.5 border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-2xl text-xs font-black text-slate-500 hover:text-indigo-500 hover:border-indigo-500/50 hover:bg-indigo-500/5 transition-all flex items-center justify-center gap-2 cursor-pointer mt-4"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>{isVN ? "Kết nối thêm ví" : "Link Additional Wallet Address"}</span>
          </button>

          {/* Blue Info helper message card matching the mockup exactly */}
          <div className="bg-blue-500/10 dark:bg-blue-950/20 border border-blue-500/20 rounded-2xl p-4 flex gap-3.5 items-start mt-6">
            <Info className="w-4.5 h-4.5 text-indigo-500 shrink-0 mt-0.5" />
            <p className="text-xs text-slate-600 dark:text-slate-350 leading-relaxed text-left">
              {isVN 
                ? "Bạn có thể kết nối nhiều ví để quản lý tài sản và giao dịch dễ dàng hơn. Ví chính sẽ được sử dụng cho các giao dịch mặc định." 
                : "Bridge several secure wallet addresses to access cross-chain smart escrow assets effortlessly. The primary wallet acts as default gateway for on-chain payments."
              }
            </p>
          </div>

        </div>

      </div>

    </div>
  );
}
