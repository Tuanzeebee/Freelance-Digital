"use client";

import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  ShieldCheck, 
  Lock,  
  Sparkles, 
  ChevronRight, 
  Wallet, 
  Calendar, 
  Download, 
  Check, 
  Briefcase, 
  LayoutGrid, 
  Settings, 
  ArrowUpRight, 
  Bell, 
  Copy, 
  FileDown, 
  Search, 
  RefreshCw,
  AlertCircle,
  PlusCircle,
  ChevronDown
} from 'lucide-react';

// Simulated Escrow Transaction Data for History
const INITIAL_TRANSACTIONS = [
  { id: '#ESC-2025-000123', asset: 'Lo-Fi Chill Beat #32', type: 'Music', role: 'Seller', amount: '0.45 ETH', status: 'Hoàn tất', txHash: '0x7fa3b9c2d1e0f3a4b5c6d7e8f9a0b1c2d3e4f52c', time: '20/05/2025 14:30' },
  { id: '#ESC-2025-000122', asset: 'DeFi Dashboard UI Kit', type: 'Design', role: 'Buyer', amount: '1.25 ETH', status: 'Đã giao hàng', txHash: '0x4b8d7c6b5a43210fe987654321abcdef01234567', time: '20/05/2025 13:45' },
  { id: '#ESC-2025-000121', asset: 'NFT Minting Smart Contract', type: 'Code', role: 'Seller', amount: '0.85 ETH', status: 'Đang xử lý', txHash: '0x9c123d45e678f901a2b3c4d5e6f7a8b9c0d1e2f3', time: '19/05/2025 18:20' },
  { id: '#ESC-2025-000120', asset: 'AI Chat App UI', type: 'Design', role: 'Buyer', amount: '0.60 ETH', status: 'Đã hủy', txHash: '0x1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f901a', time: '19/05/2025 11:10' },
  { id: '#ESC-2025-000119', asset: 'Cinematic Orchestra', type: 'Music', role: 'Seller', amount: '0.75 ETH', status: 'Hoàn tất', txHash: '0x7e6f5a4d3c2b1a0e9f8e7d6c5b4a3f2e1d0c9b8a', time: '18/05/2025 16:40' },
  { id: '#ESC-2025-000118', asset: '3D Character Model', type: '3D', role: 'Buyer', amount: '1.10 ETH', status: 'Hoàn tất', txHash: '0x3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f901a2b3c', time: '18/05/2025 10:25' },
  { id: '#ESC-2025-000117', asset: 'Landing Page Template', type: 'Design', role: 'Buyer', amount: '0.35 ETH', status: 'Đã giao hàng', txHash: '0x6f7a8b9c0d1e2f3a4b5c6d7e8f901a2b3c4d5e6f', time: '17/05/2025 22:15' }
];

export default function EscrowView({ 
  lang, 
  defaultTab = 'status', 
  hideHeaderAndSidebar = false
}: { 
  lang: 'VN' | 'EN'; 
  theme: 'light' | 'dark'; 
  defaultTab?: 'status' | 'history' | 'download' | 'withdraw'; 
  onStartProject?: () => void;
  hideHeaderAndSidebar?: boolean;
}) {
  // Screen selector tabs matching user request:
  // 1: 'status' (Transaction Status Realtime)
  // 2: 'history' (Lịch sử giao dịch)
  // 3: 'download' (Download file sau khi mua)
  // 4: 'withdraw' (Withdraw Stake (Rút stake))
  const [activeTab, setActiveTab] = useState<'status' | 'history' | 'download' | 'withdraw'>(defaultTab);

  // General Notification Toasts
  const [notification, setNotification] = useState<{ show: boolean; text: string; subText?: string } | null>(null);

  // ---------------- STATE FOR SCREEN 1 (Realtime Status) ----------------
  const [statusStep, setStatusStep] = useState<number>(2); // Starts at step 2 (Waiting for confirmation on-chain)
  const [isSimulatingStatus, setIsSimulatingStatus] = useState<boolean>(false);
  const [isCopiedTx, setIsCopiedTx] = useState<boolean>(false);
  const [isSubscribed, setIsSubscribed] = useState<boolean>(false);

  // ---------------- STATE FOR SCREEN 2 (History) ----------------
  const [statusFilter, setStatusFilter] = useState<string>('Tất cả trạng thái');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [dateRange, setDateRange] = useState<string>('01/05/2025 - 20/05/2025');

  // Compute txList directly from search queries and status filters to avoid synchronous useEffect state updates
  const txList = React.useMemo(() => {
    let filtered = INITIAL_TRANSACTIONS;
    if (statusFilter !== 'Tất cả trạng thái') {
      filtered = filtered.filter(tx => tx.status === statusFilter);
    }
    if (searchQuery.trim() !== '') {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(tx => 
        tx.id.toLowerCase().includes(query) || 
        tx.asset.toLowerCase().includes(query) || 
        tx.role.toLowerCase().includes(query) ||
        tx.type.toLowerCase().includes(query)
      );
    }
    return filtered;
  }, [statusFilter, searchQuery]);

  // ---------------- STATE FOR SCREEN 3 (Download) ----------------
  // Realtime countdown timer starting at 23:59:42
  const [countdown, setCountdown] = useState({ hours: 23, minutes: 59, seconds: 42 });
  const [downloadToken, setDownloadToken] = useState<string>('abc123xyz789');
  const [isCopiedLink, setIsCopiedLink] = useState<boolean>(false);

  // ---------------- STATE FOR SCREEN 4 (Withdraw Stake) ----------------
  const [withdrawState, setWithdrawState] = useState<'idle' | 'signing' | 'mining' | 'success'>('idle');
  const [withdrawTxHash, setWithdrawTxHash] = useState<string>('');
  const [isWithdrawn, setIsWithdrawn] = useState<boolean>(false);

  // Countdown effect
  useEffect(() => {
    const interval = setInterval(() => {
      setCountdown(prev => {
        if (prev.seconds > 0) {
          return { ...prev, seconds: prev.seconds - 1 };
        } else if (prev.minutes > 0) {
          return { ...prev, minutes: prev.minutes - 1, seconds: 59 };
        } else if (prev.hours > 0) {
          return { hours: prev.hours - 1, minutes: 59, seconds: 59 };
        }
        return prev;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  // Copy helper
  const handleCopy = (text: string, setCopied: React.Dispatch<React.SetStateAction<boolean>>) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // Trigger simulated Flow for Screen 1
  const runRealtimeFlowSimulation = () => {
    if (isSimulatingStatus) return;
    setIsSimulatingStatus(true);
    setStatusStep(1); // submit tx

    // Timeline steps:
    // Step 1: Submit tx
    // Step 2: Show pending (Wait 2s)
    // Step 3: Blockchain listener detects event (Wait 2s)
    // Step 4: Update UI (Wait 2s)
    // Step 5: Notify user (Wait 1.5s)
    setTimeout(() => {
      setStatusStep(2); // Pending
    }, 2000);

    setTimeout(() => {
      setStatusStep(3); // Blockchain listener detect event
    }, 4500);

    setTimeout(() => {
      setStatusStep(4); // Update UI
    }, 7000);

    setTimeout(() => {
      setStatusStep(5); // Complete / Notify
      setIsSimulatingStatus(false);
      // Trigger Website Notification Banner
      setNotification({
        show: true,
        text: lang === 'VN' ? "🔔 Smart Contract Event Detected!" : "🔔 Smart Contract Event Detected!",
        subText: lang === 'VN' 
          ? "Giao dịch #ESC-2025-000123 đã được xác nhận. Escrow chính thức được khóa." 
          : "Transaction #ESC-2025-000123 confirmed. Escrow officially locked."
      });
      // Clear notification after 4s
      setTimeout(() => setNotification(null), 5000);
    }, 9000);
  };

  // Trigger simulated Withdraw Stake Flow for Screen 4
  const handleWithdrawStake = () => {
    if (withdrawState !== 'idle' || isWithdrawn) return;
    setWithdrawState('signing');

    // Simulate flow:
    // 1. Signing (wallet approve)
    // 2. Mining (broadcasting to Avalanche Fuji)
    // 3. Success (balance added, withdraw success)
    setTimeout(() => {
      setWithdrawState('mining');
      const hash = '0x' + Array.from({ length: 40 }, () => 
        Math.floor(Math.random() * 16).toString(16)
      ).join('');
      setWithdrawTxHash(hash);
    }, 2000);

    setTimeout(() => {
      setWithdrawState('success');
      setIsWithdrawn(true);
      setNotification({
        show: true,
        text: lang === 'VN' ? "🎉 Rút stake thành công!" : "🎉 Stake Withdrawn Successfully!",
        subText: lang === 'VN'
          ? "1.2479 ETH đã được chuyển trực tiếp về ví của bạn trên Avalanche."
          : "1.2479 ETH transferred directly to your wallet on Avalanche Fuji."
      });
      setTimeout(() => setNotification(null), 5000);
    }, 4500);
  };

  // Download Simulated file
  const handleDownloadFile = () => {
    const fileContent = "This is a simulated high-fidelity master track masterfile for 'Lo-Fi Chill Beat #32' purchased on Prova.";
    const blob = new Blob([fileContent], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", "lofi-chill-beat-32-master.zip");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    setNotification({
      show: true,
      text: lang === 'VN' ? "📥 Bắt đầu tải file..." : "📥 Starting file download...",
      subText: "lofi-chill-beat-32-master.zip (24.6 MB)"
    });
    setTimeout(() => setNotification(null), 4000);
  };

  return (
    <div className={`w-full text-slate-800 dark:text-slate-100 flex flex-col font-sans transition-all duration-300 relative ${
      hideHeaderAndSidebar ? 'min-h-0 bg-transparent' : 'min-h-[92dvh] bg-[#F7F9FC] dark:bg-[#0A0E17]'
    }`}>
      
      {/* GLOBAL WEBPAGE NOTIFICATION HEADER POPUP */}
      <AnimatePresence>
        {notification && (
          <motion.div 
            initial={{ opacity: 0, y: -50, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -50, scale: 0.95 }}
            className="fixed top-24 left-1/2 -translate-x-1/2 z-50 w-full max-w-lg px-4"
          >
            <div className="bg-blue-600 text-white rounded-2xl p-4 shadow-xl flex items-center gap-3 border border-blue-500">
              <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center shrink-0">
                <Bell className="w-5 h-5 text-white animate-bounce" />
              </div>
              <div className="flex-1">
                <p className="text-xs font-extrabold uppercase tracking-wider">{notification.text}</p>
                {notification.subText && <p className="text-[11px] opacity-90 mt-0.5">{notification.subText}</p>}
              </div>
              <button 
                onClick={() => setNotification(null)}
                className="text-white/80 hover:text-white text-xs font-bold px-2 py-1 bg-white/10 rounded-lg cursor-pointer"
              >
                ✕
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ---------------- INTERACTIVE SELECTOR HEADER BAR ---------------- */}
      {!hideHeaderAndSidebar && (
        <div className="w-full bg-white dark:bg-[#121824] border-b border-slate-200 dark:border-slate-800/80 p-4 sticky top-0 z-30 shadow-sm">
          <div className="max-w-[1360px] mx-auto flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-xl bg-blue-600/10 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0 border border-blue-500/10">
                <Sparkles className="w-4 h-4 animate-pulse" />
              </div>
              <div>
                <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-900 dark:text-white leading-tight">
                  {lang === 'VN' ? "QUY TRÌNH DEFI ESCROW & BLOCKCHAIN SMART CONTRACT" : "DEFI ESCROW & BLOCKCHAIN SMART CONTRACT FLOWS"}
                </h2>
                <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                  {lang === 'VN' ? "Xem trực tiếp 4 màn hình quy trình chuẩn theo hình mẫu thiết kế" : "Toggle between the 4 exact process screen designs in the mockup image"}
                </p>
              </div>
            </div>

            {/* Screen selector pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0 scrollbar-thin">
              <button 
                onClick={() => setActiveTab('status')}
                className={`px-3 py-2 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer border flex items-center gap-1.5 ${
                  activeTab === 'status' 
                    ? 'bg-blue-600 text-white border-blue-600 shadow-md shadow-blue-500/15' 
                    : 'bg-slate-50 dark:bg-[#1E2640]/30 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-[#1E2640]/60'
                }`}
              >
                <div className="w-4 h-4 rounded-full bg-black/10 dark:bg-white/10 text-[9px] flex items-center justify-center font-bold">1</div>
                <span>{lang === 'VN' ? "Trạng thái Realtime" : "Realtime Status"}</span>
              </button>

              <button 
                onClick={() => setActiveTab('history')}
                className={`px-3 py-2 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer border flex items-center gap-1.5 ${
                  activeTab === 'history' 
                    ? 'bg-blue-600 text-white border-blue-600 shadow-md shadow-blue-500/15' 
                    : 'bg-slate-50 dark:bg-[#1E2640]/30 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-[#1E2640]/60'
                }`}
              >
                <div className="w-4 h-4 rounded-full bg-black/10 dark:bg-white/10 text-[9px] flex items-center justify-center font-bold">2</div>
                <span>{lang === 'VN' ? "Lịch sử giao dịch" : "Tx History"}</span>
              </button>

              <button 
                onClick={() => setActiveTab('download')}
                className={`px-3 py-2 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer border flex items-center gap-1.5 ${
                  activeTab === 'download' 
                    ? 'bg-blue-600 text-white border-blue-600 shadow-md shadow-blue-500/15' 
                    : 'bg-slate-50 dark:bg-[#1E2640]/30 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-[#1E2640]/60'
                }`}
              >
                <div className="w-4 h-4 rounded-full bg-black/10 dark:bg-white/10 text-[9px] flex items-center justify-center font-bold">3</div>
                <span>{lang === 'VN' ? "Download sau khi mua" : "Download File"}</span>
              </button>

              <button 
                onClick={() => setActiveTab('withdraw')}
                className={`px-3 py-2 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer border flex items-center gap-1.5 ${
                  activeTab === 'withdraw' 
                    ? 'bg-blue-600 text-white border-blue-600 shadow-md shadow-blue-500/15' 
                    : 'bg-slate-50 dark:bg-[#1E2640]/30 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-[#1E2640]/60'
                }`}
              >
                <div className="w-4 h-4 rounded-full bg-black/10 dark:bg-white/10 text-[9px] flex items-center justify-center font-bold">4</div>
                <span>{lang === 'VN' ? "Rút stake (Withdraw)" : "Withdraw Stake"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ---------------- MAIN CONTAINER STRUCTURE ---------------- */}
      <div className="flex-1 w-full flex overflow-hidden">
        
        {/* SIDEBAR COMPONENT (Exactly matching layout & branding style of mockup) */}
        {!hideHeaderAndSidebar && (
          <aside className="w-64 hidden xl:flex flex-col bg-white dark:bg-[#121824] border-r border-slate-200 dark:border-slate-800/80 transition-all duration-300 select-none">
            <div className="p-6 border-b border-slate-100 dark:border-slate-800/40 flex items-center gap-3">
              <div className="w-8 h-8 rounded-xl bg-blue-600 flex items-center justify-center text-white shadow-md shadow-blue-500/20">
                <ShieldCheck className="w-5 h-5 stroke-[2]" />
              </div>
              <span className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white font-heading">
                Prova
              </span>
            </div>

            <div className="px-5 pt-4">
              <span className="text-[9px] font-bold text-slate-400 dark:text-slate-500 tracking-widest uppercase">
                {activeTab === 'withdraw' ? 'FREELANCER' : 'CLIENT'}
              </span>
            </div>

            {/* Sidebar Navigation Options */}
            <nav className="flex-1 px-4 py-3 space-y-1">
              {[
                { id: 'dashboard', label: lang === 'VN' ? "Dashboard" : "Dashboard", icon: LayoutGrid },
                { id: 'my-jobs', label: lang === 'VN' ? "Job của tôi" : "My Jobs", icon: Briefcase },
                { id: 'post-job', label: lang === 'VN' ? "Đăng Job mới" : "Post New Job", icon: PlusCircle },
                { 
                  id: 'escrow', 
                  label: activeTab === 'withdraw' ? (lang === 'VN' ? "Escrow đang xử lý" : "Active Escrows") : (lang === 'VN' ? "Escrow của tôi" : "My Escrows"), 
                  icon: Lock, 
                  badge: activeTab === 'status' ? "Realtime" : "Active" 
                },
                { id: 'purchased-assets', label: activeTab === 'withdraw' ? (lang === 'VN' ? "Asset của tôi" : "My Assets") : (lang === 'VN' ? "Asset đã mua" : "Purchased Assets"), icon: Calendar },
                { id: 'my-wallet', label: activeTab === 'withdraw' ? (lang === 'VN' ? "Doanh thu" : "Earnings") : (lang === 'VN' ? "Ví của tôi" : "My Wallet"), icon: Wallet },
                { id: 'settings', label: lang === 'VN' ? "Cài đặt" : "Settings", icon: Settings }
              ].map((item) => {
                const isActive = item.id === 'escrow';
                const Icon = item.icon;
                return (
                  <div
                    key={item.id}
                    className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all ${
                      isActive 
                        ? 'bg-blue-600/10 text-blue-600 dark:text-blue-400' 
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <Icon className={`w-4.5 h-4.5 ${isActive ? 'text-blue-600 dark:text-blue-400' : 'text-slate-400 dark:text-slate-500'}`} />
                      <span>{item.label}</span>
                    </div>
                    {item.badge && (
                      <span className="px-1.5 py-0.5 rounded-md text-[8px] font-extrabold uppercase tracking-wider bg-blue-600 text-white">
                        {item.badge}
                      </span>
                    )}
                  </div>
                );
              })}
            </nav>

            {/* User profile box in sidebar bottom */}
            <div className="p-4 border-t border-slate-100 dark:border-slate-800/40">
              <div className="flex items-center gap-2.5 p-2 rounded-xl bg-slate-50 dark:bg-slate-900/30 border border-slate-100 dark:border-slate-800 text-left">
                <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-blue-500 to-indigo-600 text-white font-extrabold text-xs flex items-center justify-center shrink-0">
                  {activeTab === 'withdraw' ? 'NH' : 'MA'}
                </div>
                <div className="text-left overflow-hidden">
                  <p className="text-xs font-bold text-slate-800 dark:text-white truncate">
                    {activeTab === 'withdraw' ? 'Nguyễn Hoàng' : 'Minh Anh'}
                  </p>
                  <p className="text-[9px] font-semibold text-slate-400 dark:text-slate-500 truncate">
                    {activeTab === 'withdraw' ? 'Freelancer' : 'Client'}
                  </p>
                </div>
              </div>
            </div>
          </aside>
        )}

        {/* MAIN RENDERING CONTENT CONTAINER */}
        <div className={`flex-1 flex flex-col justify-between ${
          hideHeaderAndSidebar ? 'p-0 bg-transparent' : 'overflow-y-auto bg-slate-50 dark:bg-[#080B11] p-4 md:p-6 lg:p-8'
        }`}>
          <div className="max-w-[1240px] w-full mx-auto space-y-6">

            {hideHeaderAndSidebar && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800/60">
                <div>
                  <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-900 dark:text-white leading-tight">
                    {lang === 'VN' ? "QUY TRÌNH DEFI ESCROW & BLOCKCHAIN" : "DEFI ESCROW & BLOCKCHAIN FLOWS"}
                  </h2>
                  <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 mt-1">
                    {lang === 'VN' ? "Chuyển đổi giữa 4 màn hình quy trình giao dịch bảo chứng" : "Toggle between the 4 escrow process screens"}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 scrollbar-thin">
                  <button 
                    onClick={() => setActiveTab('status')}
                    className={`px-3 py-2 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer border flex items-center gap-1.5 ${
                      activeTab === 'status' 
                        ? 'bg-blue-600 text-white border-blue-600 shadow-md shadow-blue-500/15' 
                        : 'bg-slate-50 dark:bg-[#1E2640]/30 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-[#1E2640]/60'
                    }`}
                  >
                    <div className="w-4 h-4 rounded-full bg-black/10 dark:bg-white/10 text-[9px] flex items-center justify-center font-bold">1</div>
                    <span>{lang === 'VN' ? "Trạng thái Realtime" : "Realtime Status"}</span>
                  </button>

                  <button 
                    onClick={() => setActiveTab('history')}
                    className={`px-3 py-2 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer border flex items-center gap-1.5 ${
                      activeTab === 'history' 
                        ? 'bg-blue-600 text-white border-blue-600 shadow-md shadow-blue-500/15' 
                        : 'bg-slate-50 dark:bg-[#1E2640]/30 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-[#1E2640]/60'
                    }`}
                  >
                    <div className="w-4 h-4 rounded-full bg-black/10 dark:bg-white/10 text-[9px] flex items-center justify-center font-bold">2</div>
                    <span>{lang === 'VN' ? "Lịch sử giao dịch" : "Tx History"}</span>
                  </button>

                  <button 
                    onClick={() => setActiveTab('download')}
                    className={`px-3 py-2 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer border flex items-center gap-1.5 ${
                      activeTab === 'download' 
                        ? 'bg-blue-600 text-white border-blue-600 shadow-md shadow-blue-500/15' 
                        : 'bg-slate-50 dark:bg-[#1E2640]/30 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-[#1E2640]/60'
                    }`}
                  >
                    <div className="w-4 h-4 rounded-full bg-black/10 dark:bg-white/10 text-[9px] flex items-center justify-center font-bold">3</div>
                    <span>{lang === 'VN' ? "Download sau khi mua" : "Download File"}</span>
                  </button>

                  <button 
                    onClick={() => setActiveTab('withdraw')}
                    className={`px-3 py-2 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer border flex items-center gap-1.5 ${
                      activeTab === 'withdraw' 
                        ? 'bg-blue-600 text-white border-blue-600 shadow-md shadow-blue-500/15' 
                        : 'bg-slate-50 dark:bg-[#1E2640]/30 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-[#1E2640]/60'
                    }`}
                  >
                    <div className="w-4 h-4 rounded-full bg-black/10 dark:bg-white/10 text-[9px] flex items-center justify-center font-bold">4</div>
                    <span>{lang === 'VN' ? "Rút stake (Withdraw)" : "Withdraw Stake"}</span>
                  </button>
                </div>
              </div>
            )}

            {/* ========================================================================= */}
            {/* VIEW 1: TRANSACTION STATUS REALTIME                                        */}
            {/* ========================================================================= */}
            {activeTab === 'status' && (
              <div className="space-y-6">
                
                {/* Heading & Upper Realtime Timeline Flow */}
                <div className="border-b border-slate-200 dark:border-slate-800/60 pb-5">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                      <span className="text-[9px] font-extrabold tracking-widest text-blue-600 uppercase">CLIENT</span>
                      <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight font-heading mt-0.5">
                        Transaction Status Realtime
                      </h1>
                      <p className="text-xs text-slate-500 dark:text-slate-400 font-semibold mt-1">
                        Theo dõi trạng thái giao dịch escrow theo thời gian thực
                      </p>
                    </div>
                    
                    {/* Action Simulator Controller */}
                    <button 
                      onClick={runRealtimeFlowSimulation}
                      disabled={isSimulatingStatus}
                      className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white text-xs font-extrabold uppercase tracking-wider rounded-xl transition-all shadow-md shadow-blue-500/10 cursor-pointer flex items-center gap-2 shrink-0 active:scale-95"
                    >
                      {isSimulatingStatus ? (
                        <>
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          <span>Mô phỏng đang chạy...</span>
                        </>
                      ) : (
                        <>
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>Chạy thử Flow: Submit → Notify</span>
                        </>
                      )}
                    </button>
                  </div>

                  {/* Flow Map Section (Submit tx -> Notify) */}
                  <div className="grid grid-cols-5 gap-2 mt-6 p-4 bg-white dark:bg-[#121824] rounded-2xl border border-slate-200/60 dark:border-slate-800/60 shadow-xs">
                    {[
                      { step: 1, label: lang === 'VN' ? "Submit tx" : "Submit tx", sub: lang === 'VN' ? "Gửi giao dịch" : "Send transaction" },
                      { step: 2, label: lang === 'VN' ? "Show pending" : "Show pending", sub: lang === 'VN' ? "Đang xử lý" : "Processing" },
                      { step: 3, label: lang === 'VN' ? "Blockchain listener" : "Blockchain listener", sub: lang === 'VN' ? "Phát hiện sự kiện" : "Event detected" },
                      { step: 4, label: lang === 'VN' ? "Update UI" : "Update UI", sub: lang === 'VN' ? "Cập nhật giao diện" : "Interface update" },
                      { step: 5, label: lang === 'VN' ? "Notify" : "Notify", sub: lang === 'VN' ? "Thông báo" : "Notification" }
                    ].map((item, idx) => {
                      const isCurrent = statusStep === item.step;
                      const isDone = statusStep > item.step;
                      return (
                        <div key={item.step} className="flex items-center gap-2">
                          <div className="flex-1 flex flex-col items-center text-center">
                            <div className={`w-10 h-10 rounded-full flex items-center justify-center transition-all ${
                              isCurrent 
                                ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/25 scale-110 animate-pulse' 
                                : isDone 
                                ? 'bg-emerald-500 text-white' 
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-600'
                            }`}>
                              {isDone ? (
                                <Check className="w-5 h-5 stroke-[3]" />
                              ) : (
                                <span className="text-xs font-extrabold">{item.step}</span>
                              )}
                            </div>
                            <span className="text-[10px] font-extrabold text-slate-900 dark:text-slate-200 mt-2 block">{item.label}</span>
                            <span className="text-[8px] font-semibold text-slate-400 block mt-0.5">{item.sub}</span>
                          </div>
                          {idx < 4 && (
                            <ChevronRight className={`w-4 h-4 shrink-0 mt-[-16px] hidden sm:block ${
                              statusStep > item.step ? 'text-emerald-500' : 'text-slate-300'
                            }`} />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Sub-Layout: Chi tiết, Trạng thái, Thông tin */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  
                  {/* Left Block: Chi tiết giao dịch */}
                  <div className="lg:col-span-4 bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800/80 rounded-[2rem] p-6 shadow-sm">
                    <h3 className="text-[11px] font-extrabold text-slate-400 dark:text-slate-500 tracking-wider uppercase mb-4">
                      Chi tiết giao dịch
                    </h3>

                    <div className="space-y-4">
                      <div>
                        <span className="text-[10px] font-semibold text-slate-400 uppercase">ID Escrow</span>
                        <p className="text-sm font-extrabold text-slate-900 dark:text-white mt-0.5">#ESC-2025-000123</p>
                      </div>

                      <div>
                        <span className="text-[10px] font-semibold text-slate-400 uppercase">Asset</span>
                        <div className="flex items-center gap-3 mt-1.5 p-3 rounded-2xl bg-[#0F1324] text-white">
                          <div className="w-11 h-11 rounded-lg bg-indigo-600 flex items-center justify-center text-white shrink-0 shadow-inner">
                            <span className="text-sm font-extrabold">🎵</span>
                          </div>
                          <div className="overflow-hidden">
                            <h4 className="text-xs font-extrabold truncate">Lo-Fi Chill Beat #32</h4>
                            <span className="text-[8px] font-extrabold uppercase text-pink-400 bg-pink-500/10 border border-pink-500/20 px-1.5 py-0.5 rounded-md mt-1 inline-block">Music</span>
                          </div>
                        </div>
                      </div>

                      <div className="pt-2">
                        <span className="text-[10px] font-semibold text-slate-400 uppercase">Seller</span>
                        <div className="flex items-center gap-2 mt-2">
                          <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center font-extrabold text-xs text-slate-700">
                            NH
                          </div>
                          <div>
                            <div className="flex items-center gap-1">
                              <span className="text-xs font-bold text-slate-900 dark:text-white">Nguyễn Hoàng</span>
                              <div className="w-3 h-3 rounded-full bg-blue-500 text-white flex items-center justify-center text-[7px] font-bold">✓</div>
                            </div>
                            <span className="text-[9px] text-slate-400 block font-semibold">Verified Creator</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Center Block: Trạng thái giao dịch */}
                  <div className="lg:col-span-4 bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800/80 rounded-[2rem] p-6 shadow-sm">
                    <h3 className="text-[11px] font-extrabold text-slate-400 dark:text-slate-500 tracking-wider uppercase mb-5">
                      Trạng thái giao dịch
                    </h3>

                    {/* Sequential Progress list */}
                    <div className="space-y-4 relative pl-5 before:content-[''] before:absolute before:left-1.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200 dark:before:bg-slate-800">
                      
                      {/* Step 1 */}
                      <div className="relative">
                        <div className={`absolute left-[-21px] top-1 w-3 h-3 rounded-full border-2 border-white dark:border-[#121824] ${
                          statusStep >= 1 ? 'bg-emerald-500' : 'bg-slate-300'
                        }`} />
                        <div>
                          <div className="flex items-center gap-2">
                            <span className={`text-xs font-extrabold ${statusStep >= 1 ? 'text-slate-950 dark:text-white' : 'text-slate-400'}`}>Giao dịch đã được tạo</span>
                            {statusStep >= 1 && <span className="text-[8px] text-emerald-500 font-bold bg-emerald-500/10 px-1.5 py-0.2 rounded">✓ Done</span>}
                          </div>
                          <span className="text-[9px] font-semibold text-slate-400 block">20/05/2025 14:25:30</span>
                        </div>
                      </div>

                      {/* Step 2 */}
                      <div className="relative">
                        <div className={`absolute left-[-21px] top-1 w-3 h-3 rounded-full border-2 border-white dark:border-[#121824] ${
                          statusStep === 2 
                            ? 'bg-blue-600 ring-4 ring-blue-500/25 animate-pulse' 
                            : statusStep > 2 
                            ? 'bg-emerald-500' 
                            : 'bg-slate-300'
                        }`} />
                        <div>
                          <div className="flex items-center gap-2">
                            <span className={`text-xs font-extrabold ${statusStep >= 2 ? 'text-slate-950 dark:text-white' : 'text-slate-400'}`}>Đang chờ xác nhận trên blockchain</span>
                            {statusStep === 2 && <span className="text-[8px] text-blue-500 font-extrabold animate-pulse">Detecting...</span>}
                          </div>
                          <span className="text-[9px] font-semibold text-slate-400 block">20/05/2025 14:25:31</span>
                        </div>
                      </div>

                      {/* Step 3 */}
                      <div className="relative">
                        <div className={`absolute left-[-21px] top-1 w-3 h-3 rounded-full border-2 border-white dark:border-[#121824] ${
                          statusStep === 3 
                            ? 'bg-blue-600 ring-4 ring-blue-500/25 animate-pulse' 
                            : statusStep > 3 
                            ? 'bg-emerald-500' 
                            : 'bg-slate-300'
                        }`} />
                        <div>
                          <span className={`text-xs font-extrabold block ${statusStep >= 3 ? 'text-slate-950 dark:text-white' : 'text-slate-400'}`}>Escrow đã được lock</span>
                          <span className="text-[9px] font-semibold text-slate-400 block">{statusStep >= 3 ? "20/05/2025 14:25:40" : "Đang chờ"}</span>
                        </div>
                      </div>

                      {/* Step 4 */}
                      <div className="relative">
                        <div className={`absolute left-[-21px] top-1 w-3 h-3 rounded-full border-2 border-white dark:border-[#121824] ${
                          statusStep === 4 
                            ? 'bg-blue-600 ring-4 ring-blue-500/25 animate-pulse' 
                            : statusStep > 4 
                            ? 'bg-emerald-500' 
                            : 'bg-slate-300'
                        }`} />
                        <div>
                          <span className={`text-xs font-extrabold block ${statusStep >= 4 ? 'text-slate-950 dark:text-white' : 'text-slate-400'}`}>Đã giao hàng</span>
                          <span className="text-[9px] font-semibold text-slate-400 block">{statusStep >= 4 ? "20/05/2025 14:27:15" : "Đang chờ"}</span>
                        </div>
                      </div>

                      {/* Step 5 */}
                      <div className="relative">
                        <div className={`absolute left-[-21px] top-1 w-3 h-3 rounded-full border-2 border-white dark:border-[#121824] ${
                          statusStep >= 5 ? 'bg-emerald-500' : 'bg-slate-300'
                        }`} />
                        <div>
                          <span className={`text-xs font-extrabold block ${statusStep >= 5 ? 'text-slate-950 dark:text-white' : 'text-slate-400'}`}>Đã xác nhận hoàn tất</span>
                          <span className="text-[9px] font-semibold text-slate-400 block">{statusStep >= 5 ? "20/05/2025 14:30:00" : "Đang chờ"}</span>
                        </div>
                      </div>

                    </div>

                    {/* Pending Information Card */}
                    <div className="mt-6 p-4 bg-blue-50/50 dark:bg-blue-950/20 rounded-2xl border border-blue-100/60 dark:border-blue-900/40">
                      <div className="flex gap-2.5">
                        <div className="w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center shrink-0">
                          <span className="text-[10px] font-extrabold">ℹ</span>
                        </div>
                        <div>
                          <h4 className="text-xs font-extrabold text-slate-900 dark:text-blue-300">
                            {statusStep < 3 ? "Đang chờ xác nhận" : "Xác nhận thành công!"}
                          </h4>
                          <p className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold mt-1 leading-snug">
                            {statusStep < 3 
                              ? "Giao dịch của bạn đang được xử lý trên blockchain. Vui lòng không đóng trình duyệt."
                              : "Hợp đồng Escrow của bạn đã hoàn thành xử lý trên Avalanche Fuji testnet."}
                          </p>
                        </div>
                      </div>

                      {/* Web App Notification Toggle */}
                      <div className="mt-4 flex justify-between items-center pt-3 border-t border-blue-100/60 dark:border-blue-900/30">
                        <button 
                          onClick={() => {
                            setIsSubscribed(!isSubscribed);
                            setNotification({
                              show: true,
                              text: !isSubscribed ? "🔔 Đã đăng ký thông báo" : "🔕 Đã hủy thông báo",
                              subText: !isSubscribed ? "Bạn sẽ nhận được alert ngay khi blockchain event emit." : "Sẽ không gửi cảnh báo âm thanh và pop-up."
                            });
                            setTimeout(() => setNotification(null), 3000);
                          }}
                          className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-[10px] font-bold transition-all cursor-pointer ${
                            isSubscribed 
                              ? 'bg-slate-200 text-slate-700' 
                              : 'bg-blue-600 text-white shadow-sm'
                          }`}
                        >
                          <Bell className="w-3 h-3" />
                          <span>{isSubscribed ? "Hủy thông báo" : "Bật thông báo"}</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Right Block: Thông tin giao dịch */}
                  <div className="lg:col-span-4 bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800/80 rounded-[2rem] p-6 shadow-sm">
                    <h3 className="text-[11px] font-extrabold text-slate-400 dark:text-slate-500 tracking-wider uppercase mb-5">
                      Thông tin giao dịch
                    </h3>

                    <div className="space-y-4">
                      <div>
                        <span className="text-[10px] font-semibold text-slate-400 block">Số tiền</span>
                        <div className="flex items-baseline gap-2 mt-1">
                          <span className="text-xl font-extrabold text-slate-950 dark:text-white">0.45 ETH</span>
                          <span className="text-xs text-slate-400 font-bold">~ $860</span>
                        </div>
                      </div>

                      <div>
                        <span className="text-[10px] font-semibold text-slate-400 block">Mạng lưới</span>
                        <div className="flex items-center gap-1.5 mt-1">
                          <div className="w-2.5 h-2.5 rounded-full bg-red-500" />
                          <span className="text-xs font-bold text-slate-900 dark:text-slate-200">Avalanche Fuji</span>
                        </div>
                      </div>

                      <div>
                        <span className="text-[10px] font-semibold text-slate-400 block">Tx Hash</span>
                        <div className="flex items-center gap-2 mt-1.5 p-2 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-800/80">
                          <span className="text-[10px] font-mono font-bold text-slate-600 dark:text-slate-400 truncate flex-1">
                            0x7fa3b9c2d1e0f3a4b5c6d7e8f9a0b1c2d3e4f52c
                          </span>
                          <button 
                            onClick={() => handleCopy('0x7fa3b9c2d1e0f3a4b5c6d7e8f9a0b1c2d3e4f52c', setIsCopiedTx)}
                            className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer shrink-0"
                          >
                            {isCopiedTx ? <span className="text-[8px] font-bold text-emerald-500">Copied!</span> : <Copy className="w-3 h-3" />}
                          </button>
                        </div>
                        <a 
                          href="https://testnet.snowtrace.io/" 
                          target="_blank" 
                          rel="noreferrer"
                          className="text-[9px] font-extrabold text-blue-600 hover:underline mt-1.5 inline-flex items-center gap-1"
                        >
                          <span>Xem trên Avalanche Explorer</span>
                          <ArrowUpRight className="w-2.5 h-2.5" />
                        </a>
                      </div>

                      <div className="pt-2">
                        <span className="text-[10px] font-semibold text-slate-400 block">Thời gian tạo</span>
                        <span className="text-xs font-bold text-slate-800 dark:text-slate-300 mt-1 block">
                          20/05/2025 14:25:30
                        </span>
                      </div>
                    </div>
                  </div>

                </div>

              </div>
            )}

            {/* ========================================================================= */}
            {/* VIEW 2: LỊCH SỬ GIAO DỊCH (TRANSACTION HISTORY)                            */}
            {/* ========================================================================= */}
            {activeTab === 'history' && (
              <div className="space-y-6">
                
                {/* Heading info */}
                <div className="border-b border-slate-200 dark:border-slate-800/60 pb-5">
                  <span className="text-[9px] font-extrabold tracking-widest text-blue-600 uppercase">FREELANCER & CLIENT</span>
                  <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight font-heading mt-0.5">
                    Lịch sử giao dịch
                  </h1>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-semibold mt-1">
                    Danh sách tất cả giao dịch escrow của bạn
                  </p>
                </div>

                {/* Filters Row */}
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white dark:bg-[#121824] p-4 rounded-2xl border border-slate-200/60 dark:border-slate-800/80 shadow-xs">
                  <div className="flex flex-wrap items-center gap-3">
                    
                    {/* Select Status */}
                    <div className="relative">
                      <select 
                        value={statusFilter}
                        onChange={(e) => setStatusFilter(e.target.value)}
                        className="appearance-none bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-bold px-4 py-2.5 pr-8 rounded-xl focus:outline-none focus:ring-1 focus:ring-blue-600 cursor-pointer"
                      >
                        <option>Tất cả trạng thái</option>
                        <option>Hoàn tất</option>
                        <option>Đã giao hàng</option>
                        <option>Đang xử lý</option>
                        <option>Đã hủy</option>
                      </select>
                      <ChevronDown className="w-3 h-3 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>

                    {/* Date picker */}
                    <div className="flex items-center gap-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3 py-2 rounded-xl text-xs font-bold">
                      <Calendar className="w-3.5 h-3.5 text-slate-400" />
                      <input 
                        type="text" 
                        value={dateRange}
                        onChange={(e) => setDateRange(e.target.value)}
                        className="bg-transparent border-none text-slate-700 dark:text-slate-200 focus:outline-none w-44"
                      />
                    </div>

                    {/* Search Field */}
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input 
                        type="text" 
                        placeholder="Tìm theo ID escrow, asset, seller..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-bold pl-9 pr-4 py-2.5 rounded-xl focus:outline-none focus:ring-1 focus:ring-blue-600 w-64"
                      />
                    </div>

                  </div>

                  {/* Export CSV button */}
                  <button 
                    onClick={() => {
                      // Trigger mock export
                      setNotification({
                        show: true,
                        text: lang === 'VN' ? "📊 Đang xuất báo cáo..." : "📊 Exporting report...",
                        subText: `Đã kết xuất ${txList.length} giao dịch ra tệp CSV.`
                      });
                      setTimeout(() => setNotification(null), 3000);
                    }}
                    className="flex items-center gap-2 px-4 py-2.5 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-900 text-xs font-extrabold text-slate-800 dark:text-slate-200 rounded-xl cursor-pointer shrink-0 transition-all active:scale-95"
                  >
                    <FileDown className="w-3.5 h-3.5 text-slate-500" />
                    <span>Xuất CSV</span>
                  </button>
                </div>

                {/* Table Data Grid */}
                <div className="bg-white dark:bg-[#121824] rounded-2xl border border-slate-200/60 dark:border-slate-800/80 overflow-hidden shadow-xs">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-50/50 dark:bg-slate-900/50 border-b border-slate-100 dark:border-slate-800/80">
                          <th className="p-4 text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">ID Escrow</th>
                          <th className="p-4 text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">Asset</th>
                          <th className="p-4 text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">Vai trò</th>
                          <th className="p-4 text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">Số tiền</th>
                          <th className="p-4 text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">Trạng thái</th>
                          <th className="p-4 text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">Tx Hash</th>
                          <th className="p-4 text-[10px] font-extrabold text-slate-400 uppercase tracking-wider text-center">Block Explorer</th>
                          <th className="p-4 text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">Thời gian</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                        {txList.length === 0 ? (
                          <tr>
                            <td colSpan={8} className="p-8 text-center text-xs font-bold text-slate-400 dark:text-slate-500">
                              Không tìm thấy kết quả nào trùng khớp.
                            </td>
                          </tr>
                        ) : (
                          txList.map((tx) => (
                            <tr key={tx.id} className="hover:bg-slate-50/40 dark:hover:bg-slate-900/20 text-xs transition-colors">
                              <td className="p-4 font-mono font-bold text-slate-900 dark:text-white">{tx.id}</td>
                              <td className="p-4 font-bold text-slate-800 dark:text-slate-200">
                                <div className="flex items-center gap-2">
                                  <span className="text-[10px] font-extrabold uppercase text-pink-400 bg-pink-500/10 px-1.5 py-0.2 rounded shrink-0">
                                    {tx.type}
                                  </span>
                                  <span className="truncate max-w-[150px]">{tx.asset}</span>
                                </div>
                              </td>
                              <td className="p-4 font-extrabold">
                                <span className={tx.role === 'Seller' ? 'text-violet-500' : 'text-blue-500'}>
                                  {tx.role}
                                </span>
                              </td>
                              <td className="p-4 font-bold font-mono text-slate-900 dark:text-white">{tx.amount}</td>
                              <td className="p-4">
                                <span className={`px-2.5 py-1 rounded-full text-[9px] font-extrabold uppercase tracking-wider inline-block ${
                                  tx.status === 'Hoàn tất' 
                                    ? 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20' 
                                    : tx.status === 'Đã giao hàng' 
                                    ? 'bg-blue-500/10 text-blue-500 border border-blue-500/20' 
                                    : tx.status === 'Đang xử lý' 
                                    ? 'bg-amber-500/10 text-amber-500 border border-amber-500/20' 
                                    : 'bg-rose-500/10 text-rose-500 border border-rose-500/20'
                                }`}>
                                  {tx.status}
                                </span>
                              </td>
                              <td className="p-4 font-mono text-slate-400 dark:text-slate-500">
                                {`${tx.txHash.slice(0, 6)}...${tx.txHash.slice(-4)}`}
                              </td>
                              <td className="p-4 text-center">
                                <a 
                                  href={`https://testnet.snowtrace.io/tx/${tx.txHash}`} 
                                  target="_blank" 
                                  rel="noreferrer"
                                  className="text-blue-600 hover:text-blue-700 p-1 rounded-lg hover:bg-blue-50 dark:hover:bg-blue-950 inline-block"
                                >
                                  <ArrowUpRight className="w-3.5 h-3.5" />
                                </a>
                              </td>
                              <td className="p-4 text-slate-400 dark:text-slate-500 font-bold">{tx.time}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>

                  {/* Pagination Footer */}
                  <div className="p-4 border-t border-slate-100 dark:border-slate-800/80 bg-slate-50/50 dark:bg-slate-900/20 flex items-center justify-between">
                    <span className="text-[10px] font-bold text-slate-400">
                      Hiển thị 1 - {txList.length} trên tổng {INITIAL_TRANSACTIONS.length} giao dịch
                    </span>
                    
                    <div className="flex items-center gap-1 text-[11px] font-bold">
                      <button className="px-2 py-1 text-slate-400 hover:text-slate-600">‹</button>
                      <button className="px-2 py-1.5 rounded-lg bg-blue-600 text-white font-extrabold">1</button>
                      <button className="px-2 py-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">2</button>
                      <button className="px-2 py-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">3</button>
                      <span className="text-slate-400 px-1">...</span>
                      <button className="px-2 py-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">10</button>
                      <button className="px-2 py-1 text-slate-400 hover:text-slate-600">›</button>
                    </div>
                  </div>
                </div>

              </div>
            )}

            {/* ========================================================================= */}
            {/* VIEW 3: DOWNLOAD FILE SAU KHI MUA                                          */}
            {/* ========================================================================= */}
            {activeTab === 'download' && (
              <div className="space-y-6">
                
                {/* Heading details */}
                <div className="border-b border-slate-200 dark:border-slate-800/60 pb-5">
                  <span className="text-[9px] font-extrabold tracking-widest text-blue-600 uppercase">CLIENT</span>
                  <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight font-heading mt-0.5">
                    Download file sau khi mua
                  </h1>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-semibold mt-1">
                    Tải file tài sản sau khi giao dịch được xác nhận hoàn tất
                  </p>
                </div>

                {/* Main 2-Column Grid */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  
                  {/* Left Column: Purchase Info */}
                  <div className="lg:col-span-5 bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800/80 rounded-[2rem] p-6 shadow-sm space-y-4">
                    <h3 className="text-[11px] font-extrabold text-slate-400 dark:text-slate-500 tracking-wider uppercase">
                      Thông tin giao dịch
                    </h3>

                    <div className="space-y-3.5">
                      <div>
                        <span className="text-[10px] font-semibold text-slate-400 uppercase">ID Escrow</span>
                        <p className="text-xs font-extrabold text-slate-900 dark:text-white">#ESC-2025-000123</p>
                      </div>

                      <div>
                        <span className="text-[10px] font-semibold text-slate-400 uppercase">Asset đã mua</span>
                        <div className="flex items-center gap-3 mt-1.5 p-3 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-100 dark:border-slate-800">
                          <div className="w-10 h-10 rounded-lg bg-pink-500 flex items-center justify-center text-white text-sm shrink-0">
                            🎵
                          </div>
                          <div>
                            <h4 className="text-xs font-extrabold text-slate-900 dark:text-white">Lo-Fi Chill Beat #32</h4>
                            <span className="text-[8px] font-extrabold uppercase text-pink-500 block mt-0.5">Music</span>
                          </div>
                        </div>
                      </div>

                      <div>
                        <span className="text-[10px] font-semibold text-slate-400 uppercase">Seller</span>
                        <div className="flex items-center gap-2 mt-1.5">
                          <div className="w-7 h-7 rounded-full bg-slate-100 flex items-center justify-center font-extrabold text-[10px]">
                            NH
                          </div>
                          <span className="text-xs font-bold text-slate-900 dark:text-slate-100">Nguyễn Hoàng ✓</span>
                        </div>
                      </div>

                      <div>
                        <span className="text-[10px] font-semibold text-slate-400 uppercase">Số tiền đã trả</span>
                        <p className="text-sm font-extrabold text-slate-900 dark:text-white">0.45 ETH (~ $860)</p>
                      </div>

                      <div>
                        <span className="text-[10px] font-semibold text-slate-400 uppercase">Thời gian xác nhận</span>
                        <p className="text-xs font-bold text-slate-700 dark:text-slate-300">20/05/2025 14:30</p>
                      </div>
                    </div>
                  </div>

                  {/* Right Column: Signed Download Interface */}
                  <div className="lg:col-span-7 bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800/80 rounded-[2rem] p-6 shadow-sm space-y-6">
                    
                    {/* Expiration Banner with Countdown */}
                    <div className="p-4 bg-emerald-500/10 rounded-2xl border border-emerald-500/20 text-emerald-600 dark:text-emerald-400">
                      <div className="flex items-center gap-2.5">
                        <Check className="w-5 h-5 text-emerald-500 shrink-0" />
                        <div>
                          <h4 className="text-xs font-extrabold uppercase">Giao dịch đã hoàn tất!</h4>
                          <p className="text-[11px] font-bold text-emerald-600/80 mt-0.5">
                            Bạn có thể tải file về. Link tải sẽ hết hạn sau:
                          </p>
                        </div>
                      </div>

                      {/* Realtime Countdown UI */}
                      <div className="flex justify-center gap-6 mt-4 py-2 bg-white/50 dark:bg-white/5 rounded-xl border border-emerald-500/10">
                        <div className="text-center">
                          <span className="text-2xl font-bold block font-mono">
                            {String(countdown.hours).padStart(2, '0')}
                          </span>
                          <span className="text-[8px] uppercase font-extrabold tracking-widest text-emerald-500/80 block mt-0.5">Giờ</span>
                        </div>
                        <span className="text-2xl font-extrabold text-emerald-500/80 animate-pulse">:</span>
                        <div className="text-center">
                          <span className="text-2xl font-bold block font-mono">
                            {String(countdown.minutes).padStart(2, '0')}
                          </span>
                          <span className="text-[8px] uppercase font-extrabold tracking-widest text-emerald-500/80 block mt-0.5">Phút</span>
                        </div>
                        <span className="text-2xl font-extrabold text-emerald-500/80 animate-pulse">:</span>
                        <div className="text-center">
                          <span className="text-2xl font-bold block font-mono">
                            {String(countdown.seconds).padStart(2, '0')}
                          </span>
                          <span className="text-[8px] uppercase font-extrabold tracking-widest text-emerald-500/80 block mt-0.5">Giây</span>
                        </div>
                      </div>
                    </div>

                    {/* File Box Area */}
                    <div>
                      <h4 className="text-[11px] font-extrabold text-slate-400 uppercase tracking-wider mb-2.5">File của bạn</h4>
                      <div className="p-4 bg-slate-50 dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-xl bg-blue-600/10 text-blue-600 flex items-center justify-center text-lg">
                            📦
                          </div>
                          <div>
                            <h5 className="text-xs font-extrabold text-slate-900 dark:text-white">lofi-chill-beat-32-master.zip</h5>
                            <span className="text-[9px] font-bold text-slate-400 block mt-0.5">24.6 MB</span>
                          </div>
                        </div>
                        <button 
                          onClick={handleDownloadFile}
                          className="p-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl transition-all shadow-sm shadow-blue-500/10 cursor-pointer active:scale-95"
                          title="Tải file"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* IPFS Signed URL Details */}
                    <div className="space-y-4 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <div>
                        <span className="text-[10px] font-semibold text-slate-400 block">Link tải (hiệu lực 24h)</span>
                        <div className="flex items-center gap-2 mt-1.5 p-2 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-800/80">
                          <span className="text-[10px] font-mono font-bold text-slate-500 dark:text-slate-400 truncate flex-1 select-all">
                            {`https://prova.network/ipfs/QmX7asGdh26bV789Bcsg...download?token=${downloadToken}`}
                          </span>
                          <button 
                            onClick={() => handleCopy(`https://prova.network/ipfs/QmX7asGdh26bV789Bcsg...download?token=${downloadToken}`, setIsCopiedLink)}
                            className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer shrink-0"
                          >
                            {isCopiedLink ? <span className="text-[8px] font-bold text-emerald-500">Copied!</span> : <Copy className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                        <div className="flex justify-between items-center mt-1.5">
                          <span className="text-[9px] font-bold text-slate-400">Hết hạn lúc: 21/05/2025 14:30:00</span>
                          <button 
                            onClick={() => {
                              const newToken = Array.from({ length: 12 }, () => 
                                Math.floor(Math.random() * 36).toString(36)
                              ).join('');
                              setDownloadToken(newToken);
                              setNotification({
                                show: true,
                                text: "🔑 Link Refreshed!",
                                subText: "Một chuỗi mã Token chữ ký mới có hiệu lực 24h đã được tạo."
                              });
                              setTimeout(() => setNotification(null), 3000);
                            }}
                            className="text-[9px] font-extrabold text-blue-600 hover:underline cursor-pointer"
                          >
                            Làm mới Token chữ ký
                          </button>
                        </div>
                      </div>

                      {/* Warning box */}
                      <div className="p-3 bg-blue-50/40 dark:bg-blue-950/20 rounded-xl border border-blue-100/60 dark:border-blue-900/40 text-left flex gap-2.5 items-start">
                        <AlertCircle className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                        <span className="text-[10px] text-blue-700 dark:text-blue-400 font-semibold leading-relaxed">
                          Lưu ý: Link tải này chỉ có hiệu lực trong 24 giờ và chỉ dùng được 1 lần.
                        </span>
                      </div>

                      {/* Big CTA Download button */}
                      <button 
                        onClick={handleDownloadFile}
                        className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold uppercase tracking-wider rounded-2xl transition-all shadow-md shadow-blue-500/15 cursor-pointer text-center block active:scale-95"
                      >
                        Tải file về ngay
                      </button>
                    </div>

                  </div>

                </div>

              </div>
            )}

            {/* ========================================================================= */}
            {/* VIEW 4: WITHDRAW STAKE (RÚT STAKE)                                         */}
            {/* ========================================================================= */}
            {activeTab === 'withdraw' && (
              <div className="space-y-6">
                
                {/* Heading detail */}
                <div className="border-b border-slate-200 dark:border-slate-800/60 pb-5">
                  <span className="text-[9px] font-extrabold tracking-widest text-blue-600 uppercase">FREELANCER</span>
                  <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight font-heading mt-0.5">
                    Withdraw Stake (Rút stake)
                  </h1>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-semibold mt-1">
                    Rút stake về ví sau khi asset đã bán xong hoặc delist
                  </p>
                </div>

                {/* Main 2-Column Layout */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  
                  {/* Left Column: Asset status information */}
                  <div className="lg:col-span-5 bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800/80 rounded-[2rem] p-6 shadow-sm space-y-4">
                    <h3 className="text-[11px] font-extrabold text-slate-400 dark:text-slate-500 tracking-wider uppercase">
                      Thông tin asset
                    </h3>

                    <div className="p-4 rounded-2xl bg-slate-900/10 dark:bg-slate-950/40 border border-slate-100 dark:border-slate-900/60">
                      <div className="aspect-video w-full rounded-xl bg-gradient-to-tr from-violet-900 to-slate-950 flex flex-col justify-between p-4 relative overflow-hidden shadow-inner">
                        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,_var(--tw-gradient-stops))] from-indigo-500/20 via-transparent to-transparent opacity-60" />
                        <div className="flex justify-between items-start z-10">
                          <span className="px-2 py-0.5 rounded-full text-[8px] font-extrabold uppercase tracking-wider bg-violet-500/20 text-violet-400 border border-violet-500/30">
                            Design
                          </span>
                          <span className="text-[9px] font-bold text-slate-400">#AST-2025-000456</span>
                        </div>
                        <div className="z-10">
                          <h4 className="text-sm font-extrabold text-white">DeFi Dashboard UI Kit</h4>
                          <p className="text-[9px] text-slate-400 mt-0.5">Premium React Web App Assets</p>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-3.5 pt-2">
                      <div>
                        <span className="text-[10px] font-semibold text-slate-400 uppercase block">Trạng thái</span>
                        <div className="flex items-center gap-1.5 mt-1">
                          <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                          <span className="text-xs font-bold text-emerald-500">Đã bán xong</span>
                        </div>
                      </div>

                      <div>
                        <span className="text-[10px] font-semibold text-slate-400 uppercase block">ID Asset</span>
                        <p className="text-xs font-extrabold text-slate-900 dark:text-white">#AST-2025-000456</p>
                      </div>

                      <div>
                        <span className="text-[10px] font-semibold text-slate-400 uppercase block">Ngày bán</span>
                        <p className="text-xs font-bold text-slate-700 dark:text-slate-300">20/05/2025 14:30</p>
                      </div>

                      {/* Info alert success */}
                      <div className="p-3.5 bg-emerald-500/5 dark:bg-emerald-500/10 rounded-2xl border border-emerald-500/20">
                        <p className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold leading-relaxed">
                          Asset đã bán xong. Bạn có thể rút stake về ví của mình.
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Right Column: Withdraw Action Block */}
                  <div className="lg:col-span-7 bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800/80 rounded-[2rem] p-6 shadow-sm space-y-6">
                    
                    <h3 className="text-[11px] font-extrabold text-slate-400 dark:text-slate-500 tracking-wider uppercase">
                      Thông tin stake
                    </h3>

                    {/* Financial details */}
                    <div className="space-y-4">
                      <div>
                        <span className="text-[10px] font-semibold text-slate-400 block">Số stake</span>
                        <div className="flex items-baseline gap-2 mt-1">
                          <span className="text-2xl font-extrabold text-slate-950 dark:text-white">1.25 ETH</span>
                          <span className="text-xs text-slate-400 font-bold">~ $2,450</span>
                        </div>
                      </div>

                      <div>
                        <span className="text-[10px] font-semibold text-slate-400 block">Địa chỉ nhận</span>
                        <div className="flex items-center gap-2 mt-1.5 p-2 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-800/80">
                          <span className="text-[10px] font-mono font-bold text-slate-600 dark:text-slate-400 truncate flex-1">
                            0x7a3b9c2d1e0f3a4b5c6d7e8f9a0b1c2d3e4f52c
                          </span>
                          <span className="px-2 py-0.5 rounded-md text-[8px] font-extrabold bg-purple-600 text-white shrink-0">
                            Avalanche Fuji
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-4 pt-2">
                        <div>
                          <span className="text-[10px] font-semibold text-slate-400 block">Phí gas ước tính</span>
                          <p className="text-xs font-bold text-slate-900 dark:text-white mt-1">
                            0.0021 AVAX <span className="text-slate-400 text-[10px] font-semibold">~ $0.05</span>
                          </p>
                        </div>
                        <div>
                          <span className="text-[10px] font-semibold text-slate-400 block">Bạn sẽ nhận được</span>
                          <p className="text-xs font-extrabold text-slate-900 dark:text-white mt-1">
                            1.2479 ETH <span className="text-slate-400 text-[10px] font-semibold">~ $2,447.55</span>
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Checklist info safety */}
                    <div className="space-y-2.5 pt-4 border-t border-slate-100 dark:border-slate-800">
                      {[
                        "Stake được lock trong smart contract.",
                        "Sau khi rút, số stake sẽ được chuyển về ví của bạn trên Avalanche.",
                        "Giao dịch không thể hoàn tác."
                      ].map((text, index) => (
                        <div key={index} className="flex gap-2.5 items-center">
                          <Check className="w-4 h-4 text-purple-600 shrink-0" />
                          <span className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold">{text}</span>
                        </div>
                      ))}
                    </div>

                    {/* Interactive state machine for withdrawStake() */}
                    <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-4">
                      
                      {withdrawState === 'idle' && (
                        <button 
                          disabled={isWithdrawn}
                          onClick={handleWithdrawStake}
                          className="w-full py-3 bg-purple-600 hover:bg-purple-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-extrabold uppercase tracking-wider rounded-2xl transition-all shadow-md shadow-purple-500/15 cursor-pointer text-center block active:scale-95"
                        >
                          {isWithdrawn ? "Đã rút stake thành công" : "Rút stake về ví"}
                        </button>
                      )}

                      {withdrawState === 'signing' && (
                        <div className="p-4 bg-purple-50 dark:bg-purple-950/20 rounded-2xl border border-purple-100 text-center space-y-2">
                          <RefreshCw className="w-6 h-6 text-purple-600 animate-spin mx-auto" />
                          <h4 className="text-xs font-extrabold uppercase text-purple-700 dark:text-purple-400">Đang chờ ký chữ ký ví</h4>
                          <p className="text-[10px] text-slate-400">Vui lòng ký xác nhận yêu cầu rút stake trên ví Web3 (Metamask) của bạn...</p>
                        </div>
                      )}

                      {withdrawState === 'mining' && (
                        <div className="p-4 bg-purple-50 dark:bg-purple-950/20 rounded-2xl border border-purple-100 text-center space-y-2">
                          <RefreshCw className="w-6 h-6 text-purple-600 animate-spin mx-auto" />
                          <h4 className="text-xs font-extrabold uppercase text-purple-700 dark:text-purple-400">Broadcasting withdrawStake()</h4>
                          <p className="text-[10px] text-slate-500">Đang nén khối và chờ xác thực trạng thái Avalanche Fuji Smart Contract...</p>
                          <div className="text-[9px] font-mono font-bold bg-white dark:bg-slate-900 px-3 py-1.5 rounded-lg border border-slate-100 dark:border-slate-800 truncate">
                            TX: {withdrawTxHash}
                          </div>
                        </div>
                      )}

                      {withdrawState === 'success' && (
                        <div className="p-4 bg-emerald-500/10 rounded-2xl border border-emerald-500/20 text-center space-y-2.5">
                          <div className="w-8 h-8 rounded-full bg-emerald-500 text-white flex items-center justify-center text-sm mx-auto shadow-sm">✓</div>
                          <h4 className="text-xs font-extrabold uppercase text-emerald-600">Stake rút thành công!</h4>
                          <p className="text-[10px] text-slate-500">Số dư stake đã được cộng vào số dư ví Avalanche Fuji chính của bạn.</p>
                          <div className="text-[9px] font-mono font-bold bg-white/50 dark:bg-slate-900/50 px-3 py-1.5 rounded-lg border border-emerald-500/10 truncate">
                            TX: {withdrawTxHash}
                          </div>
                        </div>
                      )}

                    </div>

                  </div>

                </div>

              </div>
            )}

          </div>

          {/* Footer of the simulation page */}
          <div className="max-w-[1240px] w-full mx-auto mt-12 border-t border-slate-200 dark:border-slate-800/60 pt-4 flex flex-col sm:flex-row items-center justify-between gap-4">
            <span className="text-[10px] font-bold text-slate-400">
              © 2026 Prova Platforms. All Rights Reserved. Fully Encrypted Escrow.
            </span>
            <div className="flex items-center gap-4 text-[10px] font-bold text-slate-400">
              <a href="#rules" className="hover:underline">On-chain Rules</a>
              <span>•</span>
              <a href="#audit" className="hover:underline">Audited by CertiK</a>
            </div>
          </div>
        </div>

      </div>

    </div>
  );
}
