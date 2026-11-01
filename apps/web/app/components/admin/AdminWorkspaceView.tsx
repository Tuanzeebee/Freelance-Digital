import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import UserManagementView from './UserManagementView';
import KycReviewView from './KycReviewView';
import {  
  ShieldAlert, 
  Brain, 
  LayoutGrid, 
  FolderGit, 
  Wallet, 
  Award, 
  Settings, 
  User, 
  TrendingUp, 
  FileText, 
  CheckCircle, 
  ArrowLeft, 
  Check, 
  ExternalLink, 
  Shield, 
  RefreshCw, 
  AlertCircle,
  Download,
  Flame,
  ArrowRight,
  Copy,
  Gavel,
} from 'lucide-react';

interface AdminWorkspaceViewProps {
  lang: 'VN' | 'EN';
  theme: 'light' | 'dark';
  setTheme?: (theme: 'light' | 'dark') => void;
  onBack?: () => void;
}

export default function AdminWorkspaceView({ lang, theme, onBack }: AdminWorkspaceViewProps) {
  // Current active sub-flow: 'verify' | 'slash' | 'reject' | 'dispute' | 'users' | 'kyc'
  const [activeFlow, setActiveFlow] = useState<'verify' | 'slash' | 'reject' | 'dispute' | 'users' | 'kyc'>('verify');
  
  // Custom states for interactivity
  const [rejectReason, setRejectReason] = useState<string>('Bằng chứng không đủ thuyết phục');
  const [rejectNotes, setRejectNotes] = useState<string>('File đối chiếu không khớp về key và tempo. Không đủ cơ sở để xác định vi phạm.');
  const [reportedStatus, setReportedStatus] = useState<'frozen' | 'unfrozen'>('frozen');
  
  // Smart Contract Transaction States
  const [isSimulatingTx, setIsSimulatingTx] = useState<boolean>(false);
  const [txSuccessReceipt, setTxSuccessReceipt] = useState<{
    txHash: string;
    blockNumber: number;
    gasUsed: string;
    method: string;
  } | null>(null);

  // Clipboard copy helper
  const [, setCopiedText] = useState<string | null>(null);
  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedText(text);
    setTimeout(() => setCopiedText(null), 2000);
  };

  // Run simulated Smart Contract transaction
  const executeSimulatedTx = (methodName: string, successCallback: () => void) => {
    setIsSimulatingTx(true);
    setTxSuccessReceipt(null);
    
    setTimeout(() => {
      const hash = '0x' + Array.from({ length: 64 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
      const block = Math.floor(56780000 + Math.random() * 10000);
      const gas = (Math.floor(80000 + Math.random() * 40000)).toLocaleString();
      
      setTxSuccessReceipt({
        txHash: hash,
        blockNumber: block,
        gasUsed: gas,
        method: methodName,
      });
      setIsSimulatingTx(false);
      successCallback();
    }, 1800);
  };

  const resetTxReceipt = () => {
    setTxSuccessReceipt(null);
  };

  return (
    <div id="admin-workspace-root" className={`w-full min-h-screen bg-[#F4F6F9] dark:bg-[#0D111A] text-text-primary font-sans ${theme === 'dark' ? 'dark' : ''}`}>
      
      {/* Simulation Banner & Sub-Header switcher */}
      <div className="bg-white dark:bg-[#121824] border-b border-border-primary/40 px-6 py-4 flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-2xl bg-red-500/10 text-red-500">
            <Shield className="w-5 h-5 stroke-[2.5]" />
          </div>
          <div>
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-text-primary flex items-center gap-2">
              <span>{lang === 'VN' ? 'Vùng Kiểm duyệt & Admin Smart Contracts' : 'Moderator & Admin Smart Contract Suite'}</span>
              <span className="px-2 py-0.5 rounded-full text-[9px] font-extrabold bg-red-100 text-red-700 dark:bg-red-950/40 dark:text-red-400">ADMIN</span>
            </h2>
            <p className="text-[10px] text-text-muted mt-0.5">
              {lang === 'VN' 
                ? 'Phân tích Similarity score, thực thi slashSeller() & rejectViolation() Smart Contracts trên Avalanche Fuji' 
                : 'Analyze Similarity scores, invoke slashSeller() & rejectViolation() Smart Contracts on Avalanche Fuji'}
            </p>
          </div>
        </div>

        {/* Quick Tabs switcher matching the 4 Flows from mockup */}
        <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 dark:bg-slate-900/60 p-1 rounded-xl">
          <button
            onClick={() => { setActiveFlow('verify'); resetTxReceipt(); }}
            className={`px-3 py-1.5 rounded-lg text-[10px] font-extrabold uppercase tracking-wider transition-all cursor-pointer ${
              activeFlow === 'verify' 
                ? 'bg-blue-600 text-white shadow-sm' 
                : 'text-text-muted hover:text-text-primary'
            }`}
          >
            1. AI Verify
          </button>
          <button
            onClick={() => { setActiveFlow('slash'); resetTxReceipt(); }}
            className={`px-3 py-1.5 rounded-lg text-[10px] font-extrabold uppercase tracking-wider transition-all cursor-pointer ${
              activeFlow === 'slash' 
                ? 'bg-red-600 text-white shadow-sm' 
                : 'text-text-muted hover:text-text-primary'
            }`}
          >
            2. Slash Seller
          </button>
          <button
            onClick={() => { setActiveFlow('reject'); resetTxReceipt(); }}
            className={`px-3 py-1.5 rounded-lg text-[10px] font-extrabold uppercase tracking-wider transition-all cursor-pointer ${
              activeFlow === 'reject' 
                ? 'bg-emerald-600 text-white shadow-sm' 
                : 'text-text-muted hover:text-text-primary'
            }`}
          >
            3. Reject Report
          </button>
          <button
            onClick={() => { setActiveFlow('dispute'); resetTxReceipt(); }}
            className={`px-3 py-1.5 rounded-lg text-[10px] font-extrabold uppercase tracking-wider transition-all cursor-pointer ${
              activeFlow === 'dispute' 
                ? 'bg-purple-600 text-white shadow-sm' 
                : 'text-text-muted hover:text-text-primary'
            }`}
          >
            4. Dispute Timeline
          </button>
          <button
            onClick={() => { setActiveFlow('users'); resetTxReceipt(); }}
            className={`px-3 py-1.5 rounded-lg text-[10px] font-extrabold uppercase tracking-wider transition-all cursor-pointer ${
              activeFlow === 'users' 
                ? 'bg-blue-600 text-white shadow-sm' 
                : 'text-text-muted hover:text-text-primary'
            }`}
          >
            5. User Management
          </button>
        </div>
      </div>

      {/* Main Grid: Left Navigation Rail & Right Dashboard Workspace */}
      <div className="max-w-[1600px] mx-auto grid grid-cols-1 lg:grid-cols-12 min-h-[calc(100vh-70px)]">
        
        {/* SIDEBAR NAVIGATION RAIL (Exactly as in Mockup) */}
        <aside className="lg:col-span-2 bg-white dark:bg-[#121824] border-r border-border-primary/40 px-4 py-6 flex flex-col justify-between">
          <div className="space-y-6">
            <div className="text-[10px] font-extrabold uppercase text-slate-400 tracking-widest px-3 flex items-center justify-between">
              <span>ADMIN WORKSPACE</span>
            </div>

            {onBack && (
              <div className="px-3">
                <button
                  onClick={onBack}
                  className="w-full flex items-center justify-center gap-1.5 py-2 px-3 text-[10px] font-extrabold uppercase tracking-wider bg-slate-100 dark:bg-slate-800 text-text-muted hover:text-text-primary rounded-xl cursor-pointer transition-all border border-border-primary/20"
                >
                  <ArrowLeft className="w-3 h-3" />
                  <span>{lang === 'VN' ? 'Về Client Mode' : 'Client Mode'}</span>
                </button>
              </div>
            )}

            <nav className="space-y-1">
              {[
                { id: 'dashboard', label: lang === 'VN' ? 'Dashboard' : 'Dashboard', icon: LayoutGrid, disabled: true },
                { id: 'reports', label: lang === 'VN' ? 'Reports' : 'Reports', icon: ShieldAlert, badge: '12', disabled: true },
                { id: 'verify', label: lang === 'VN' ? 'AI Verify Vi phạm' : 'AI Verify Vi phạm', icon: Brain, flowId: 'verify' },
                { id: 'disputes', label: lang === 'VN' ? 'Tranh chấp' : 'Tranh chấp', icon: Gavel, flowId: 'dispute' },
                { id: 'users', label: lang === 'VN' ? 'Quản lý người dùng' : 'User Management', icon: User, flowId: 'users' },
                { id: 'kyc', label: lang === 'VN' ? 'Duyệt KYC' : 'KYC Review', icon: Shield, flowId: 'kyc' },
                { id: 'assets', label: lang === 'VN' ? 'Quản lý Asset' : 'Quản lý Asset', icon: FolderGit, disabled: true },
                { id: 'escrow', label: lang === 'VN' ? 'Quản lý Escrow' : 'Quản lý Escrow', icon: Wallet, disabled: true },
                { id: 'reports-stat', label: lang === 'VN' ? 'Báo cáo' : 'Báo cáo', icon: TrendingUp, disabled: true },
                { id: 'settings', label: lang === 'VN' ? 'Cài đặt' : 'Cài đặt', icon: Settings, disabled: true }
              ].map((item, index) => {
                const Icon = item.icon;
                // Active calculation based on current active simulated sub-flow
                const isItemActive = 
                  (item.flowId === 'verify' && activeFlow === 'verify') || 
                  (item.flowId === 'dispute' && ['slash', 'reject', 'dispute'].includes(activeFlow)) ||
                  (item.flowId === 'users' && activeFlow === 'users') ||
                  (item.flowId === 'kyc' && activeFlow === 'kyc');
                
                return (
                  <button
                    key={index}
                    disabled={item.disabled}
                    onClick={() => {
                      if (item.flowId) {
                        setActiveFlow(item.flowId as typeof activeFlow);
                        resetTxReceipt();
                      }
                    }}
                    className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-extrabold transition-all cursor-pointer text-left ${
                      item.disabled ? 'opacity-40 cursor-not-allowed' : ''
                    } ${
                      isItemActive 
                        ? 'bg-blue-600 text-white shadow-sm' 
                        : 'text-text-muted hover:text-text-primary hover:bg-slate-100 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <Icon className={`w-4 h-4 ${isItemActive ? 'text-white' : 'text-text-muted'}`} />
                      <span>{item.label}</span>
                    </div>
                    {item.badge && (
                      <span className={`px-1.5 py-0.5 rounded-full text-[9px] font-extrabold ${
                        isItemActive ? 'bg-white text-blue-600' : 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-400'
                      }`}>
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Admin Avatar Footer (as in mockup) */}
          <div className="pt-4 border-t border-border-primary/40 flex items-center gap-3">
            <div className="relative">
              <div className="w-10 h-10 rounded-full bg-blue-600 text-white font-extrabold text-xs flex items-center justify-center border-2 border-white dark:border-slate-800 shadow-sm">
                AD
              </div>
              <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-green-500 border-2 border-white dark:border-slate-800"></span>
            </div>
            <div className="min-w-0">
              <h4 className="text-xs font-extrabold text-text-primary truncate">Admin Prova</h4>
              <p className="text-[10px] text-text-muted truncate">Administrator</p>
            </div>
          </div>
        </aside>

        {/* WORKSPACE AREA */}
        <main className="lg:col-span-10 p-6 md:p-8 space-y-6 overflow-y-auto">
          
          {/* Smart Contract Execution Toast/Banner */}
          <AnimatePresence>
            {isSimulatingTx && (
              <motion.div 
                initial={{ opacity: 0, y: -20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -20 }}
                className="bg-blue-600 text-white rounded-2xl p-4 flex items-center justify-between shadow-lg shadow-blue-500/10 border border-blue-500"
              >
                <div className="flex items-center gap-3">
                  <RefreshCw className="w-5 h-5 animate-spin" />
                  <div>
                    <h5 className="text-xs font-extrabold uppercase tracking-wider">{lang === 'VN' ? 'ĐANG GỬI GIAO DỊCH SMART CONTRACT' : 'BROADCASTING SMART CONTRACT TRANSACTION'}</h5>
                    <p className="text-[10px] opacity-85 mt-0.5">{lang === 'VN' ? 'Đang gửi mã băm lên Avalanche Fuji Testnet...' : 'Broadcasting payload to Avalanche Fuji Testnet network...'}</p>
                  </div>
                </div>
              </motion.div>
            )}

            {txSuccessReceipt && (
              <motion.div 
                initial={{ opacity: 0, y: -20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -20 }}
                className="bg-emerald-600 text-white rounded-2xl p-5 shadow-lg shadow-emerald-500/10 border border-emerald-500 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <CheckCircle className="w-6 h-6 shrink-0" />
                    <div>
                      <h5 className="text-xs font-extrabold uppercase tracking-wider">{lang === 'VN' ? 'GIAO DỊCH ĐÃ ĐƯỢC XÁC MINH ON-CHAIN!' : 'TRANSACTION CONFIRMED ON-CHAIN!'}</h5>
                      <p className="text-[10px] opacity-85 mt-0.5">
                        {lang === 'VN' ? `Hàm ${txSuccessReceipt.method} thực thi thành công.` : `Function ${txSuccessReceipt.method} executed successfully.`}
                      </p>
                    </div>
                  </div>
                  <button 
                    onClick={resetTxReceipt}
                    className="text-[10px] font-extrabold uppercase tracking-wider bg-white/20 hover:bg-white/30 px-3 py-1 rounded-lg"
                  >
                    {lang === 'VN' ? 'Đóng' : 'Dismiss'}
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-white/20 text-[10px] font-mono">
                  <div>
                    <span className="opacity-70 block">TX HASH</span>
                    <span className="font-extrabold flex items-center gap-1 mt-0.5 truncate">
                      {txSuccessReceipt.txHash.slice(0, 16)}...
                      <button onClick={() => handleCopy(txSuccessReceipt.txHash)} className="hover:text-amber-300">
                        <Copy className="w-3 h-3" />
                      </button>
                    </span>
                  </div>
                  <div>
                    <span className="opacity-70 block">BLOCK CONFIRMED</span>
                    <span className="font-extrabold block mt-0.5">{txSuccessReceipt.blockNumber}</span>
                  </div>
                  <div>
                    <span className="opacity-70 block">GAS LIMIT CONSUMED</span>
                    <span className="font-extrabold block mt-0.5">{txSuccessReceipt.gasUsed} gwei</span>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <AnimatePresence mode="wait">
            {/* FLOW 1: AI Verify Vi phạm (Admin) */}
            {activeFlow === 'verify' && (
              <motion.div
                key="flow-verify"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                className="space-y-6"
              >
                {/* Title header block */}
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-[#121824] p-6 rounded-[2rem] border border-border-primary/40">
                  <div>
                    <h1 className="text-2xl font-extrabold text-text-primary tracking-tight font-heading">
                      AI Verify Vi phạm (Admin)
                    </h1>
                    <p className="text-xs text-text-muted mt-1">
                      {lang === 'VN' ? 'AI phân tích và xác minh báo cáo vi phạm bản quyền' : 'AI analyzes and verifies copyright infringement reports'}
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="text-left md:text-right">
                      <span className="text-[10px] font-bold text-text-muted uppercase font-mono">ID Report: </span>
                      <span className="text-xs font-extrabold text-text-primary">#VR-2025-00089</span>
                      <span className="text-[10px] text-text-muted font-mono block mt-0.5">{lang === 'VN' ? 'Tạo lúc' : 'Created at'}: 20/05/2025 14:25</span>
                    </div>
                    <span className="px-3 py-1.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-amber-50 text-amber-700 border border-amber-200/50 dark:bg-amber-950/40 dark:text-amber-400">
                      {lang === 'VN' ? 'Đang phân tích' : 'Analyzing'}
                    </span>
                  </div>
                </div>

                {/* 3 Column layout of top-left image */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  
                  {/* Left Column: Thông tin báo cáo */}
                  <div className="lg:col-span-4 bg-white dark:bg-[#121824] border border-border-primary/40 p-6 rounded-[2rem] space-y-5">
                    <h3 className="text-xs font-extrabold text-text-primary uppercase tracking-wider border-b border-border-primary/40 pb-3 flex items-center gap-2">
                      <ShieldAlert className="w-4 h-4 text-amber-500" />
                      {lang === 'VN' ? 'Thông tin báo cáo' : 'Report Details'}
                    </h3>

                    <div className="space-y-4">
                      {/* Asset */}
                      <div className="space-y-1.5">
                        <span className="text-[10px] font-bold text-text-muted uppercase font-mono">{lang === 'VN' ? 'Asset bị báo cáo' : 'Reported Asset'}</span>
                        <div className="flex items-center gap-3 bg-slate-50 dark:bg-slate-900/60 p-3 rounded-xl border border-border-primary/40">
                          <div className="w-10 h-10 rounded-lg bg-indigo-500/10 text-indigo-500 flex items-center justify-center font-extrabold">
                            🎵
                          </div>
                          <div>
                            <h4 className="text-xs font-extrabold text-text-primary">Lo-Fi Chill Beat #32</h4>
                            <span className="inline-block px-2 py-0.5 rounded-full text-[9px] font-extrabold bg-indigo-50 text-indigo-600 dark:bg-indigo-950/40 dark:text-indigo-400 mt-1">
                              Music
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Seller */}
                      <div className="pt-2 border-t border-border-primary/20">
                        <span className="text-[10px] font-bold text-text-muted uppercase font-mono">Seller</span>
                        <div className="flex items-center gap-2.5 mt-1.5">
                          <div className="w-7 h-7 rounded-full bg-slate-200 text-slate-800 font-bold text-xs flex items-center justify-center">
                            NH
                          </div>
                          <span className="text-xs font-extrabold text-text-primary">Nguyễn Hoàng</span>
                          <span className="text-blue-500 text-xs">✓</span>
                        </div>
                      </div>

                      {/* Reporter */}
                      <div className="pt-2 border-t border-border-primary/20">
                        <span className="text-[10px] font-bold text-text-muted uppercase font-mono">Reporter</span>
                        <div className="flex items-center gap-2.5 mt-1.5">
                          <div className="w-7 h-7 rounded-full bg-slate-200 text-slate-800 font-bold text-xs flex items-center justify-center">
                            VN
                          </div>
                          <span className="text-xs font-extrabold text-text-primary">Trần Văn Nam</span>
                        </div>
                      </div>

                      {/* Date */}
                      <div className="pt-2 border-t border-border-primary/20 space-y-1">
                        <span className="text-[10px] font-bold text-text-muted uppercase font-mono">{lang === 'VN' ? 'Ngày tạo báo cáo' : 'Report Date'}</span>
                        <p className="text-xs font-extrabold text-text-primary">20/05/2025 14:20</p>
                      </div>

                      {/* Status badge */}
                      <div className="pt-2 border-t border-border-primary/20 space-y-1">
                        <span className="text-[10px] font-bold text-text-muted uppercase font-mono">{lang === 'VN' ? 'Trạng thái' : 'Status'}</span>
                        <div className="flex items-center gap-1.5 text-xs font-extrabold text-amber-500">
                          <span className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-pulse"></span>
                          <span>{lang === 'VN' ? 'Đang phân tích' : 'Analyzing'}</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Middle Column: Tài liệu bằng chứng */}
                  <div className="lg:col-span-4 bg-white dark:bg-[#121824] border border-border-primary/40 p-6 rounded-[2rem] space-y-5">
                    <h3 className="text-xs font-extrabold text-text-primary uppercase tracking-wider border-b border-border-primary/40 pb-3 flex items-center gap-2">
                      <FileText className="w-4 h-4 text-blue-500" />
                      {lang === 'VN' ? 'Tài liệu bằng chứng' : 'Evidence Documents'}
                    </h3>

                    {/* Files list */}
                    <div className="space-y-2.5">
                      {[
                        { name: 'original_track.mp3', size: '5.2 MB' },
                        { name: 'similar_track.mp3', size: '5.1 MB' },
                        { name: 'screenshot_proof.png', size: '1.8 MB' }
                      ].map((file, i) => (
                        <div 
                          key={i} 
                          className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-border-primary/40 hover:border-blue-500/50 transition-colors"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="text-base">📁</span>
                            <div className="truncate">
                              <p className="text-xs font-extrabold text-text-primary truncate">{file.name}</p>
                              <span className="text-[9px] text-text-muted font-mono">{file.size}</span>
                            </div>
                          </div>
                          <button 
                            onClick={() => alert(`Simulated download of: ${file.name}`)}
                            className="p-1.5 text-text-muted hover:text-blue-500 rounded-lg cursor-pointer transition-colors"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>

                    {/* Description of reporter */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-bold text-text-muted uppercase font-mono">{lang === 'VN' ? 'Mô tả của reporter' : 'Reporter Description'}</span>
                        <span className="text-[9px] text-text-muted font-mono">52/500</span>
                      </div>
                      <div className="p-3 bg-slate-50 dark:bg-slate-900/60 rounded-xl border border-border-primary/40 min-h-[90px] text-xs font-bold leading-relaxed text-text-primary">
                        {lang === 'VN' ? 'Nội dung và beat gần như giống hệt với track này.' : 'The melody and beat are almost identical to this track.'}
                      </div>
                    </div>
                  </div>

                  {/* Right Column: Kết quả AI Similarity */}
                  <div className="lg:col-span-4 bg-white dark:bg-[#121824] border border-border-primary/40 p-6 rounded-[2rem] flex flex-col justify-between gap-6">
                    <div>
                      <h3 className="text-xs font-extrabold text-text-primary uppercase tracking-wider border-b border-border-primary/40 pb-3 flex items-center gap-2">
                        <Brain className="w-4 h-4 text-purple-500" />
                        {lang === 'VN' ? 'Kết quả AI Similarity' : 'AI Similarity Verdict'}
                      </h3>

                      {/* Donut chart element built purely from Tailwind & absolute layout */}
                      <div className="flex flex-col items-center justify-center py-6">
                        <div className="relative w-28 h-28 flex items-center justify-center">
                          {/* Circle background svg */}
                          <svg className="absolute w-full h-full -rotate-90" viewBox="0 0 36 36">
                            <path
                              className="text-slate-100 dark:text-slate-800"
                              strokeWidth="3.5"
                              stroke="currentColor"
                              fill="none"
                              d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                            />
                            <path
                              className="text-blue-600 dark:text-blue-500"
                              strokeDasharray="92, 100"
                              strokeWidth="3.5"
                              strokeLinecap="round"
                              stroke="currentColor"
                              fill="none"
                              d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                            />
                          </svg>
                          <div className="text-center z-10">
                            <span className="text-2xl font-extrabold text-text-primary font-heading">92%</span>
                            <span className="text-[9px] text-text-muted block font-mono uppercase tracking-wider mt-0.5">Similarity</span>
                          </div>
                        </div>
                      </div>

                      {/* AI Conclusion light green box */}
                      <div className="bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-100 dark:border-emerald-900/30 rounded-2xl p-3 text-center">
                        <p className="text-xs font-extrabold text-emerald-700 dark:text-emerald-400">
                          {lang === 'VN' ? 'Kết luận AI: Có dấu hiệu vi phạm bản quyền' : 'AI Conclusion: Clear evidence of copyright infringement'}
                        </p>
                      </div>
                    </div>

                    {/* Propose suggestions */}
                    <div className="bg-slate-50 dark:bg-slate-900/40 border border-border-primary/40 rounded-2xl p-4 space-y-2 text-xs">
                      <span className="text-[10px] font-bold text-text-muted uppercase tracking-wider block font-mono">{lang === 'VN' ? 'Đề xuất của AI' : 'AI Proposal Actions'}</span>
                      <ul className="space-y-1.5 font-bold text-text-primary">
                        <li className="flex items-center gap-1.5 text-red-600 dark:text-red-400">
                          <Check className="w-3.5 h-3.5" />
                          <span>Slash Seller</span>
                        </li>
                        <li className="flex items-center gap-1.5 text-text-primary/80">
                          <Check className="w-3.5 h-3.5" />
                          <span>Burn NFT</span>
                        </li>
                        <li className="flex items-center gap-1.5 text-text-primary/80">
                          <Check className="w-3.5 h-3.5" />
                          <span>Slash stake</span>
                        </li>
                        <li className="flex items-center gap-1.5 text-text-primary/80">
                          <Check className="w-3.5 h-3.5" />
                          <span>Thưởng reporter 10%</span>
                        </li>
                      </ul>
                    </div>

                  </div>
                </div>

                {/* Detail analysis progress bars & Admin review button */}
                <div className="bg-white dark:bg-[#121824] border border-border-primary/40 p-6 rounded-[2rem] flex flex-col md:flex-row items-center justify-between gap-6">
                  <div className="flex-1 w-full space-y-4">
                    <h3 className="text-xs font-extrabold text-text-primary uppercase tracking-wider font-heading">{lang === 'VN' ? 'Phân tích chi tiết' : 'Detailed Fingerprint Analysis'}</h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-3 text-xs">
                      {/* Audio Fingerprint */}
                      <div className="space-y-1">
                        <div className="flex justify-between items-center text-[11px] font-bold">
                          <span className="text-text-muted">{lang === 'VN' ? 'Âm thanh (Audio Fingerprint)' : 'Audio Fingerprint'}</span>
                          <span className="font-extrabold">95%</span>
                        </div>
                        <div className="h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                          <div className="h-full bg-blue-600 rounded-full" style={{ width: '95%' }}></div>
                        </div>
                      </div>

                      {/* Rhythm Pattern */}
                      <div className="space-y-1">
                        <div className="flex justify-between items-center text-[11px] font-bold">
                          <span className="text-text-muted">{lang === 'VN' ? 'Nhịp điệu (Rhythm Pattern)' : 'Rhythm Pattern'}</span>
                          <span className="font-extrabold">89%</span>
                        </div>
                        <div className="h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                          <div className="h-full bg-blue-600 rounded-full" style={{ width: '89%' }}></div>
                        </div>
                      </div>

                      {/* Structure */}
                      <div className="space-y-1">
                        <div className="flex justify-between items-center text-[11px] font-bold">
                          <span className="text-text-muted">{lang === 'VN' ? 'Cấu trúc (Structure)' : 'Structural Architecture'}</span>
                          <span className="font-extrabold">91%</span>
                        </div>
                        <div className="h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                          <div className="h-full bg-blue-600 rounded-full" style={{ width: '91%' }}></div>
                        </div>
                      </div>

                      {/* Overall Similarity */}
                      <div className="space-y-1">
                        <div className="flex justify-between items-center text-[11px] font-bold">
                          <span className="text-text-muted">{lang === 'VN' ? 'Tổng thể (Overall Similarity)' : 'Overall Similarity Metric'}</span>
                          <span className="font-extrabold text-blue-600 dark:text-blue-400">92%</span>
                        </div>
                        <div className="h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                          <div className="h-full bg-blue-600 rounded-full" style={{ width: '92%' }}></div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Button Chuyển đến Admin Review */}
                  <div className="shrink-0 w-full md:w-auto text-right">
                    <button
                      onClick={() => { setActiveFlow('slash'); }}
                      className="w-full md:w-auto px-6 py-3 bg-[#4F46E5] text-white hover:bg-[#4338CA] text-xs font-extrabold uppercase tracking-widest rounded-xl transition-all shadow-md shadow-[#4F46E5]/10 flex items-center justify-center gap-2 cursor-pointer group"
                    >
                      <span>{lang === 'VN' ? 'Chuyển đến Admin Review' : 'Transition to Admin Review'}</span>
                      <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                    </button>
                  </div>
                </div>

              </motion.div>
            )}

            {/* FLOW 2: Slash Seller (Admin) */}
            {activeFlow === 'slash' && (
              <motion.div
                key="flow-slash"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                className="space-y-6"
              >
                {/* Header block with 3 stage Stepper */}
                <div className="bg-white dark:bg-[#121824] p-6 rounded-[2rem] border border-border-primary/40 flex flex-col md:flex-row items-center justify-between gap-6">
                  <div>
                    <h1 className="text-2xl font-extrabold text-text-primary tracking-tight font-heading">
                      Slash Seller (Admin)
                    </h1>
                    <p className="text-xs text-text-muted mt-1">
                      {lang === 'VN' ? 'Xác nhận vi phạm và thực thi hình phạt' : 'Approve violation claim and trigger on-chain slashing procedures'}
                    </p>
                  </div>

                  {/* Interactive Stepper component */}
                  <div className="flex items-center gap-3 bg-slate-50 dark:bg-slate-900 p-2 rounded-xl border border-border-primary/40">
                    <div className="flex items-center gap-1 text-[10px] font-bold uppercase font-mono text-blue-600">
                      <span className="w-4 h-4 rounded-full bg-blue-600 text-white flex items-center justify-center text-[8px]">1</span>
                      <span>{lang === 'VN' ? 'Xác nhận' : 'Confirm'}</span>
                    </div>
                    <span className="text-text-muted text-[10px]">→</span>
                    <div className="flex items-center gap-1 text-[10px] font-bold uppercase font-mono text-text-muted">
                      <span className="w-4 h-4 rounded-full bg-slate-200 dark:bg-slate-800 text-text-muted flex items-center justify-center text-[8px]">2</span>
                      <span>{lang === 'VN' ? 'Thực thi' : 'Execute'}</span>
                    </div>
                    <span className="text-text-muted text-[10px]">→</span>
                    <div className="flex items-center gap-1 text-[10px] font-bold uppercase font-mono text-text-muted">
                      <span className="w-4 h-4 rounded-full bg-slate-200 dark:bg-slate-800 text-text-muted flex items-center justify-center text-[8px]">3</span>
                      <span>{lang === 'VN' ? 'Hoàn tất' : 'Complete'}</span>
                    </div>
                  </div>
                </div>

                {/* 3 Columns as in mockup */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  
                  {/* Column 1: Thông tin vi phạm */}
                  <div className="lg:col-span-4 bg-white dark:bg-[#121824] border border-border-primary/40 p-6 rounded-[2rem] space-y-4">
                    <h3 className="text-xs font-extrabold text-text-primary uppercase tracking-wider border-b border-border-primary/40 pb-3">
                      {lang === 'VN' ? 'Thông tin vi phạm' : 'Violation Record'}
                    </h3>

                    <div className="space-y-4">
                      <div>
                        <span className="text-[10px] font-bold text-text-muted uppercase font-mono">ID Report</span>
                        <div className="flex items-center gap-2 mt-1">
                          <span className="text-xs font-extrabold text-text-primary">#VR-2025-00089</span>
                          <span className="px-2 py-0.5 rounded-full text-[9px] font-extrabold bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400 border border-emerald-100">
                            {lang === 'VN' ? 'Đã xác minh' : 'Verified'}
                          </span>
                        </div>
                      </div>

                      <div className="pt-2 border-t border-border-primary/20">
                        <span className="text-[10px] font-bold text-text-muted uppercase font-mono">{lang === 'VN' ? 'Sản phẩm vi phạm' : 'Violated Product'}</span>
                        <div className="flex items-center gap-3 bg-slate-50 dark:bg-slate-900/60 p-3 rounded-xl border border-border-primary/40 mt-1">
                          <div className="w-8 h-8 rounded-lg bg-indigo-500/10 text-indigo-500 flex items-center justify-center">
                            🎵
                          </div>
                          <div>
                            <h4 className="text-xs font-extrabold text-text-primary">Lo-Fi Chill Beat #32</h4>
                            <span className="text-[9px] text-text-muted">Music category</span>
                          </div>
                        </div>
                      </div>

                      <div className="pt-2 border-t border-border-primary/20">
                        <span className="text-[10px] font-bold text-text-muted uppercase font-mono">Seller</span>
                        <p className="text-xs font-extrabold text-text-primary mt-1">Nguyễn Hoàng ✓</p>
                      </div>

                      <div className="pt-2 border-t border-border-primary/20">
                        <span className="text-[10px] font-bold text-text-muted uppercase font-mono">Reporter</span>
                        <p className="text-xs font-extrabold text-text-primary mt-1">Trần Văn Nam</p>
                      </div>

                      <div className="pt-2 border-t border-border-primary/20">
                        <span className="text-[10px] font-bold text-text-muted uppercase font-mono">Similarity Score</span>
                        <p className="text-sm font-extrabold text-red-600 dark:text-red-400 mt-1">92% ({lang === 'VN' ? 'Rất cao' : 'Critical'})</p>
                      </div>

                      <div className="pt-2 border-t border-border-primary/20">
                        <span className="text-[10px] font-bold text-text-muted uppercase font-mono">{lang === 'VN' ? 'Ngày báo cáo' : 'Report Logged Date'}</span>
                        <p className="text-xs font-extrabold text-text-primary mt-1">20/05/2025 14:20</p>
                      </div>
                    </div>
                  </div>

                  {/* Column 2: Hình phạt sẽ áp dụng */}
                  <div className="lg:col-span-4 bg-white dark:bg-[#121824] border border-border-primary/40 p-6 rounded-[2rem] flex flex-col justify-between gap-6">
                    <div className="space-y-4">
                      <h3 className="text-xs font-extrabold text-text-primary uppercase tracking-wider border-b border-border-primary/40 pb-3">
                        {lang === 'VN' ? 'Hình phạt sẽ áp dụng' : 'Smart Penalties Queue'}
                      </h3>

                      <div className="space-y-3">
                        {/* Burn NFT */}
                        <div className="flex items-start gap-3 bg-red-50/50 dark:bg-red-950/10 p-3 rounded-xl border border-red-100 dark:border-red-900/30">
                          <div className="p-1.5 bg-red-100 dark:bg-red-950 text-red-600 rounded-lg shrink-0">
                            <Flame className="w-4 h-4" />
                          </div>
                          <div>
                            <h4 className="text-xs font-extrabold text-red-700 dark:text-red-400">Burn NFT</h4>
                            <p className="text-[10px] text-text-muted mt-0.5">{lang === 'VN' ? 'Đốt NFT của asset vĩnh viễn' : 'Irreversibly burn violation product NFT'}</p>
                          </div>
                        </div>

                        {/* Slash Stake */}
                        <div className="flex items-start gap-3 bg-amber-50/50 dark:bg-amber-950/10 p-3 rounded-xl border border-amber-100 dark:border-amber-900/30">
                          <div className="p-1.5 bg-amber-100 dark:bg-amber-950 text-amber-600 rounded-lg shrink-0">
                            <Gavel className="w-4 h-4" />
                          </div>
                          <div>
                            <h4 className="text-xs font-extrabold text-amber-700 dark:text-amber-400">Slash Stake</h4>
                            <p className="text-[10px] text-text-muted mt-0.5">{lang === 'VN' ? 'Cắt 1.25 ETH từ stake của seller' : 'Deduct 1.25 ETH from seller deposit'}</p>
                          </div>
                        </div>

                        {/* Thưởng reporter */}
                        <div className="flex items-start gap-3 bg-emerald-50/50 dark:bg-emerald-950/10 p-3 rounded-xl border border-emerald-100 dark:border-emerald-900/30">
                          <div className="p-1.5 bg-emerald-100 dark:bg-emerald-950 text-emerald-600 rounded-lg shrink-0">
                            <Award className="w-4 h-4" />
                          </div>
                          <div>
                            <h4 className="text-xs font-extrabold text-emerald-700 dark:text-emerald-400">{lang === 'VN' ? 'Thưởng Reporter' : 'Reporter Reward'}</h4>
                            <p className="text-[10px] text-text-muted mt-0.5">{lang === 'VN' ? 'Chuyển 0.125 ETH (10%) cho reporter' : 'Reward reporter with 0.125 ETH (10%)'}</p>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Giao dịch Smart Contract block */}
                    <div className="bg-slate-50 dark:bg-slate-900 p-4 rounded-2xl border border-border-primary/40 space-y-2">
                      <span className="text-[10px] font-bold text-text-muted uppercase tracking-wider block font-mono">Giao dịch Smart Contract</span>
                      <div className="space-y-1.5 font-mono text-[10px]">
                        <div>
                          <span className="text-text-muted block uppercase">{lang === 'VN' ? 'Hàm sẽ thực thi:' : 'EVM ABI Call:'}</span>
                          <span className="text-blue-600 dark:text-blue-400 font-bold break-all">slashSeller(address seller, uint256 reportId)</span>
                        </div>
                        <div>
                          <span className="text-text-muted block uppercase">{lang === 'VN' ? 'Mạng:' : 'Target EVM:'}</span>
                          <span className="text-text-primary font-bold">Avalanche Fuji Testnet</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Column 3: Tóm tắt hình phạt */}
                  <div className="lg:col-span-4 bg-white dark:bg-[#121824] border border-border-primary/40 p-6 rounded-[2rem] flex flex-col justify-between gap-6">
                    <div className="space-y-5">
                      <h3 className="text-xs font-extrabold text-text-primary uppercase tracking-wider border-b border-border-primary/40 pb-3">
                        {lang === 'VN' ? 'Tóm tắt hình phạt' : 'Penalization Invoice'}
                      </h3>

                      <div className="space-y-4">
                        {/* Stake slashed */}
                        <div>
                          <span className="text-[10px] font-bold text-text-muted uppercase font-mono">{lang === 'VN' ? 'Tổng stake bị slash' : 'Total Stake Slashed'}</span>
                          <p className="text-2xl font-extrabold text-red-600 dark:text-red-400 mt-1">1.25 ETH</p>
                          <span className="text-[10px] text-text-muted">~ $2,450 USD</span>
                        </div>

                        {/* Reward reporter */}
                        <div className="pt-2 border-t border-border-primary/20">
                          <span className="text-[10px] font-bold text-text-muted uppercase font-mono">{lang === 'VN' ? 'Thưởng reporter (10%)' : 'Reporter Reward (10%)'}</span>
                          <p className="text-sm font-extrabold text-emerald-600 dark:text-emerald-400 mt-1">0.125 ETH</p>
                          <span className="text-[10px] text-text-muted">~ $245 USD</span>
                        </div>

                        {/* NFT */}
                        <div className="pt-2 border-t border-border-primary/20">
                          <span className="text-[10px] font-bold text-text-muted uppercase font-mono">NFT Status</span>
                          <p className="text-xs font-extrabold text-red-600 dark:text-red-400 mt-1">{lang === 'VN' ? 'Burn vĩnh viễn' : 'Permanently Burned'}</p>
                        </div>
                      </div>
                    </div>

                    {/* Warning text box & bottom action buttons */}
                    <div className="space-y-4">
                      <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-200/50 text-amber-800 dark:text-amber-400 rounded-xl p-3.5 flex gap-2.5 items-start text-[11px] font-bold">
                        <AlertCircle className="w-4 h-4 shrink-0 text-amber-600" />
                        <div>
                          <p className="font-extrabold text-amber-700 dark:text-amber-300">{lang === 'VN' ? 'Lưu ý quan trọng' : 'Disclaimer Action'}</p>
                          <p className="text-[10px] opacity-90 mt-0.5">{lang === 'VN' ? 'Hành động này không thể hoàn tác.' : 'Slashing execution can NOT be rolled back on mainnet.'}</p>
                        </div>
                      </div>

                      <div className="flex gap-2 justify-end">
                        <button
                          onClick={() => { setActiveFlow('verify'); resetTxReceipt(); }}
                          className="px-4 py-2.5 rounded-xl border border-border-primary hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-extrabold text-text-muted transition-colors cursor-pointer"
                        >
                          {lang === 'VN' ? 'Hủy bỏ' : 'Cancel'}
                        </button>
                        <button
                          onClick={() => {
                            executeSimulatedTx('slashSeller(0x7c...9d, 89)', () => {
                              // success callback
                              setActiveFlow('dispute');
                            });
                          }}
                          className="px-5 py-2.5 bg-red-600 hover:bg-red-700 text-white text-xs font-extrabold rounded-xl shadow-md transition-colors cursor-pointer"
                        >
                          {lang === 'VN' ? 'Xác nhận Slash Seller' : 'Confirm & Slash Seller'}
                        </button>
                      </div>
                    </div>
                  </div>

                </div>
              </motion.div>
            )}

            {/* FLOW 3: Reject Report (Unfreeze) (Moderator, Admin) */}
            {activeFlow === 'reject' && (
              <motion.div
                key="flow-reject"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                className="space-y-6"
              >
                {/* Header block with 3 stage Stepper */}
                <div className="bg-white dark:bg-[#121824] p-6 rounded-[2rem] border border-border-primary/40 flex flex-col md:flex-row items-center justify-between gap-6">
                  <div>
                    <h1 className="text-2xl font-extrabold text-text-primary tracking-tight font-heading">
                      Reject Report (Unfreeze) (Moderator, Admin)
                    </h1>
                    <p className="text-xs text-text-muted mt-1">
                      {lang === 'VN' ? 'Báo cáo không hợp lệ - Hủy vi phạm và gỡ khóa asset' : 'Decline dispute report, unfreeze asset and release escrow funds back'}
                    </p>
                  </div>

                  {/* Stepper block */}
                  <div className="flex items-center gap-3 bg-slate-50 dark:bg-slate-900 p-2 rounded-xl border border-border-primary/40">
                    <div className="flex items-center gap-1 text-[10px] font-bold uppercase font-mono text-emerald-600">
                      <span className="w-4 h-4 rounded-full bg-emerald-600 text-white flex items-center justify-center text-[8px]">1</span>
                      <span>{lang === 'VN' ? 'Xem xét' : 'Review'}</span>
                    </div>
                    <span className="text-text-muted text-[10px]">→</span>
                    <div className="flex items-center gap-1 text-[10px] font-bold uppercase font-mono text-text-muted">
                      <span className="w-4 h-4 rounded-full bg-slate-200 dark:bg-slate-800 text-text-muted flex items-center justify-center text-[8px]">2</span>
                      <span>{lang === 'VN' ? 'Hủy vi phạm' : 'Decline'}</span>
                    </div>
                    <span className="text-text-muted text-[10px]">→</span>
                    <div className="flex items-center gap-1 text-[10px] font-bold uppercase font-mono text-text-muted">
                      <span className="w-4 h-4 rounded-full bg-slate-200 dark:bg-slate-800 text-text-muted flex items-center justify-center text-[8px]">3</span>
                      <span>{lang === 'VN' ? 'Hoàn tất' : 'Done'}</span>
                    </div>
                  </div>
                </div>

                {/* 3 Columns block */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  
                  {/* Column 1: Thông tin báo cáo */}
                  <div className="lg:col-span-4 bg-white dark:bg-[#121824] border border-border-primary/40 p-6 rounded-[2rem] space-y-4">
                    <h3 className="text-xs font-extrabold text-text-primary uppercase tracking-wider border-b border-border-primary/40 pb-3">
                      {lang === 'VN' ? 'Thông tin báo cáo' : 'Report Context'}
                    </h3>

                    <div className="space-y-4">
                      <div>
                        <span className="text-[10px] font-bold text-text-muted uppercase font-mono">ID Report</span>
                        <div className="flex items-center gap-2 mt-1">
                          <span className="text-xs font-extrabold text-text-primary">#VR-2025-00089</span>
                          <span className="px-2 py-0.5 rounded-full text-[9px] font-extrabold bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400 border border-amber-200/50">
                            {lang === 'VN' ? 'Không hợp lệ' : 'Invalid Report'}
                          </span>
                        </div>
                      </div>

                      <div className="pt-2 border-t border-border-primary/20">
                        <span className="text-[10px] font-bold text-text-muted uppercase font-mono">{lang === 'VN' ? 'Asset đang bị khóa' : 'Locked Product'}</span>
                        <div className="flex items-center gap-3 bg-slate-50 dark:bg-slate-900/60 p-3 rounded-xl border border-border-primary/40 mt-1">
                          <div className="w-8 h-8 rounded-lg bg-indigo-500/10 text-indigo-500 flex items-center justify-center">
                            🎵
                          </div>
                          <div>
                            <h4 className="text-xs font-extrabold text-text-primary">Lo-Fi Chill Beat #32</h4>
                            <span className="text-[9px] text-text-muted">Music category</span>
                          </div>
                        </div>
                      </div>

                      <div className="pt-2 border-t border-border-primary/20">
                        <span className="text-[10px] font-bold text-text-muted uppercase font-mono">Seller</span>
                        <p className="text-xs font-extrabold text-text-primary mt-1">Nguyễn Hoàng ✓</p>
                      </div>

                      <div className="pt-2 border-t border-border-primary/20">
                        <span className="text-[10px] font-bold text-text-muted uppercase font-mono">Reporter</span>
                        <p className="text-xs font-extrabold text-text-primary mt-1">Trần Văn Nam</p>
                      </div>

                      <div className="pt-2 border-t border-border-primary/20">
                        <span className="text-[10px] font-bold text-text-muted uppercase font-mono">{lang === 'VN' ? 'Ngày báo cáo' : 'Report Date'}</span>
                        <p className="text-xs font-extrabold text-text-primary mt-1">20/05/2025 14:20</p>
                      </div>

                      <div className="pt-2 border-t border-border-primary/20">
                        <span className="text-[10px] font-bold text-text-muted uppercase font-mono">{lang === 'VN' ? 'Trạng thái hiện tại' : 'Current Registry Status'}</span>
                        <p className="text-xs font-extrabold text-red-600 dark:text-red-400 mt-1 flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-red-600"></span>
                          <span>{reportedStatus === 'frozen' ? (lang === 'VN' ? 'Asset đã bị khóa' : 'Asset is Locked') : (lang === 'VN' ? 'Asset đã mở khóa' : 'Asset Unlocked')}</span>
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Column 2: Lý do reject & Hành động */}
                  <div className="lg:col-span-4 bg-white dark:bg-[#121824] border border-border-primary/40 p-6 rounded-[2rem] space-y-4">
                    <h3 className="text-xs font-extrabold text-text-primary uppercase tracking-wider border-b border-border-primary/40 pb-3">
                      {lang === 'VN' ? 'Lý do reject' : 'Rejection Verdict Reason'}
                    </h3>

                    {/* Reason Selector Dropdown */}
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-text-muted uppercase font-mono block">{lang === 'VN' ? 'Chọn lý do' : 'Dropdown Reason'}</label>
                      <select 
                        value={rejectReason}
                        onChange={(e) => setRejectReason(e.target.value)}
                        className="w-full bg-slate-50 dark:bg-slate-900 border border-border-primary p-2.5 rounded-xl text-xs font-bold focus:outline-none focus:border-emerald-500 cursor-pointer text-text-primary"
                      >
                        <option value="Bằng chứng không đủ thuyết phục">{lang === 'VN' ? 'Bằng chứng không đủ thuyết phục' : 'Insufficient / weak evidence'}</option>
                        <option value="Tài liệu bị trùng lặp hoặc sai sót">{lang === 'VN' ? 'Tài liệu bị trùng lặp hoặc sai sót' : 'Duplicate or faulty report files'}</option>
                        <option value="Không có dấu hiệu vi phạm bản quyền">{lang === 'VN' ? 'Không có dấu hiệu vi phạm bản quyền' : 'Zero trace of copyright violation'}</option>
                      </select>
                    </div>

                    {/* Notes Character counter */}
                    <div className="space-y-1 pt-1">
                      <div className="flex justify-between items-center text-[10px] font-bold text-text-muted uppercase font-mono">
                        <span>{lang === 'VN' ? 'Ghi chú (Không bắt buộc)' : 'Staff Notes (Optional)'}</span>
                        <span>{rejectNotes.length}/500</span>
                      </div>
                      <textarea
                        rows={3}
                        value={rejectNotes}
                        onChange={(e) => setRejectNotes(e.target.value)}
                        className="w-full bg-slate-50 dark:bg-slate-900 border border-border-primary p-3 rounded-xl text-xs font-bold focus:outline-none focus:border-emerald-500 resize-none text-text-primary placeholder:text-text-muted"
                        placeholder={lang === 'VN' ? 'Ghi chú thêm...' : 'Add custom internal review notes...'}
                      />
                    </div>

                    {/* Hành động sẽ thực hiện */}
                    <div className="pt-3 border-t border-border-primary/20 space-y-2.5">
                      <span className="text-[10px] font-bold text-text-muted uppercase tracking-wider block font-mono">{lang === 'VN' ? 'Hành động sẽ thực hiện' : 'Post-Trigger Actions'}</span>
                      <ul className="space-y-2 text-xs font-bold">
                        <li className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
                          <span className="w-4 h-4 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 flex items-center justify-center text-[10px]">✓</span>
                          <span>{lang === 'VN' ? 'Unfreeze Asset (Gỡ khóa, cho phép GD)' : 'Unfreeze Asset & Resume trading'}</span>
                        </li>
                        <li className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
                          <span className="w-4 h-4 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 flex items-center justify-center text-[10px]">✓</span>
                          <span>{lang === 'VN' ? 'Notify Reporter (Gửi thông báo kết quả)' : 'Notify Reporter on verdict feedback'}</span>
                        </li>
                      </ul>
                    </div>
                  </div>

                  {/* Column 3: Smart Contract & Preview */}
                  <div className="lg:col-span-4 bg-white dark:bg-[#121824] border border-border-primary/40 p-6 rounded-[2rem] flex flex-col justify-between gap-6">
                    <div className="space-y-5">
                      <h3 className="text-xs font-extrabold text-text-primary uppercase tracking-wider border-b border-border-primary/40 pb-3">
                        {lang === 'VN' ? 'Smart Contract & Thông báo' : 'Smart Contract Parameters'}
                      </h3>

                      {/* Smart Contract Block */}
                      <div className="bg-slate-50 dark:bg-slate-900 p-4 rounded-2xl border border-border-primary/40 space-y-2 text-xs">
                        <span className="text-[10px] font-bold text-text-muted uppercase tracking-wider block font-mono">Smart Contract Call</span>
                        <div className="space-y-1.5 font-mono text-[10px]">
                          <div>
                            <span className="text-text-muted block uppercase">{lang === 'VN' ? 'Hàm thực thi:' : 'EVM Method:'}</span>
                            <span className="text-emerald-600 dark:text-emerald-400 font-bold break-all">rejectViolation(uint256 reportId)</span>
                          </div>
                          <div>
                            <span className="text-text-muted block uppercase">{lang === 'VN' ? 'Mạng:' : 'Target EVM:'}</span>
                            <span className="text-text-primary font-bold">Avalanche Fuji Testnet</span>
                          </div>
                        </div>
                      </div>

                      {/* Thông báo cho reporter preview */}
                      <div className="space-y-1.5">
                        <span className="text-[10px] font-bold text-text-muted uppercase font-mono block">{lang === 'VN' ? 'Thông báo cho reporter' : 'Reporter Message Preview'}</span>
                        <div className="bg-slate-50 dark:bg-slate-900 p-3.5 rounded-xl border border-border-primary/40 text-xs font-bold text-text-muted leading-relaxed">
                          {lang === 'VN' 
                            ? 'Báo cáo của bạn đã được xem xét và không đủ căn cứ xác minh vi phạm. Cảm ơn bạn đã đóng góp cho cộng đồng.' 
                            : 'Your claim report has been reviewed and deemed to have insufficient basis. Thank you for contributing to our marketplace trust.'}
                        </div>
                      </div>
                    </div>

                    {/* Bottom actions buttons */}
                    <div className="flex gap-2 justify-end">
                      <button
                        onClick={() => { setActiveFlow('verify'); resetTxReceipt(); }}
                        className="px-4 py-2.5 rounded-xl border border-border-primary hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-extrabold text-text-muted transition-colors cursor-pointer"
                      >
                        {lang === 'VN' ? 'Hủy bỏ' : 'Cancel'}
                      </button>
                      <button
                        onClick={() => {
                          executeSimulatedTx('rejectViolation(89)', () => {
                            setReportedStatus('unfrozen');
                            setActiveFlow('dispute');
                          });
                        }}
                        className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold rounded-xl shadow-md transition-colors cursor-pointer"
                      >
                        {lang === 'VN' ? 'Xác nhận Reject & Unfreeze' : 'Confirm & Reject violation'}
                      </button>
                    </div>
                  </div>

                </div>
              </motion.div>
            )}

            {/* FLOW 4: Dispute History & Timeline (Freelancer, Client, Moderator, Admin) */}
            {activeFlow === 'dispute' && (
              <motion.div
                key="flow-dispute"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                className="space-y-6"
              >
                {/* Title block */}
                <div className="bg-white dark:bg-[#121824] p-6 rounded-[2rem] border border-border-primary/40">
                  <h1 className="text-2xl font-extrabold text-text-primary tracking-tight font-heading">
                    Dispute History & Timeline
                  </h1>
                  <p className="text-xs text-text-muted mt-1">
                    {lang === 'VN' ? 'Lịch sử và tiến trình xử lý tranh chấp / báo cáo' : 'Historical immutable timeline and on-chain dispute outcomes'}
                  </p>
                </div>

                {/* 3 Columns block */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  
                  {/* Column 1: Thông tin tổng quan */}
                  <div className="lg:col-span-3 bg-white dark:bg-[#121824] border border-border-primary/40 p-6 rounded-[2rem] space-y-4">
                    <h3 className="text-xs font-extrabold text-text-primary uppercase tracking-wider border-b border-border-primary/40 pb-3">
                      {lang === 'VN' ? 'Thông tin tổng quan' : 'Dispute Ledger Context'}
                    </h3>

                    <div className="space-y-4">
                      <div>
                        <span className="text-[10px] font-bold text-text-muted uppercase font-mono">ID Dispute</span>
                        <div className="flex items-center gap-2 mt-1">
                          <span className="text-xs font-extrabold text-text-primary">#DSP-2025-00045</span>
                          <span className="px-2 py-0.5 rounded-full text-[9px] font-extrabold bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400 border border-emerald-100">
                            {lang === 'VN' ? 'Đã giải quyết' : 'Resolved'}
                          </span>
                        </div>
                      </div>

                      <div className="pt-2 border-t border-border-primary/20">
                        <span className="text-[10px] font-bold text-text-muted uppercase font-mono">Asset</span>
                        <div className="flex items-center gap-3 bg-slate-50 dark:bg-slate-900/60 p-3 rounded-xl border border-border-primary/40 mt-1">
                          <div className="w-8 h-8 rounded-lg bg-indigo-500/10 text-indigo-500 flex items-center justify-center">
                            🎵
                          </div>
                          <div>
                            <h4 className="text-xs font-extrabold text-text-primary">Lo-Fi Chill Beat #32</h4>
                            <span className="text-[9px] text-text-muted">Music category</span>
                          </div>
                        </div>
                      </div>

                      <div className="pt-2 border-t border-border-primary/20 space-y-2">
                        <span className="text-[10px] font-bold text-text-muted uppercase font-mono">{lang === 'VN' ? 'Bên liên quan' : 'Involved Parties'}</span>
                        <div className="space-y-2 text-xs font-bold">
                          <div className="flex items-center gap-2">
                            <div className="w-6 h-6 rounded-full bg-slate-100 text-slate-700 font-bold flex items-center justify-center text-[10px]">MA</div>
                            <span className="text-text-muted">Buyer:</span>
                            <span className="text-text-primary">Minh Anh</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <div className="w-6 h-6 rounded-full bg-slate-100 text-slate-700 font-bold flex items-center justify-center text-[10px]">NH</div>
                            <span className="text-text-muted">Seller:</span>
                            <span className="text-text-primary">Nguyễn Hoàng ✓</span>
                          </div>
                        </div>
                      </div>

                      <div className="pt-2 border-t border-border-primary/20">
                        <span className="text-[10px] font-bold text-text-muted uppercase font-mono">{lang === 'VN' ? 'Phân loại' : 'Dispute Class'}</span>
                        <p className="text-xs font-extrabold text-text-primary mt-1">{lang === 'VN' ? 'Tranh chấp thanh toán' : 'Payment Escrow Dispute'}</p>
                      </div>

                      <div className="pt-2 border-t border-border-primary/20">
                        <span className="text-[10px] font-bold text-text-muted uppercase font-mono">{lang === 'VN' ? 'Ngày tạo' : 'Initiation Date'}</span>
                        <p className="text-xs font-extrabold text-text-primary mt-1">18/05/2025 16:40</p>
                      </div>

                      <div className="pt-2 border-t border-border-primary/20">
                        <span className="text-[10px] font-bold text-text-muted uppercase font-mono">{lang === 'VN' ? 'Ngày resolved' : 'Execution Date'}</span>
                        <p className="text-xs font-extrabold text-text-primary mt-1">20/05/2025 15:25</p>
                      </div>
                    </div>
                  </div>

                  {/* Column 2: Timeline tiến trình */}
                  <div className="lg:col-span-5 bg-white dark:bg-[#121824] border border-border-primary/40 p-6 rounded-[2rem] space-y-4">
                    <h3 className="text-xs font-extrabold text-text-primary uppercase tracking-wider border-b border-border-primary/40 pb-3">
                      {lang === 'VN' ? 'Timeline tiến trình' : 'On-Chain Execution Timeline'}
                    </h3>

                    {/* Interactive vertical timeline */}
                    <div className="relative pl-6 border-l border-slate-150 dark:border-slate-800 space-y-6">
                      
                      {/* Step 1 */}
                      <div className="relative">
                        <span className="absolute -left-[30px] top-1.5 w-4 h-4 rounded-full bg-blue-500 border-2 border-white dark:border-slate-800 z-10"></span>
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px] font-bold">
                            <h4 className="text-text-primary font-extrabold uppercase tracking-wider">Reported</h4>
                            <span className="text-text-muted font-mono">18/05/2025 16:40</span>
                          </div>
                          <p className="text-xs text-text-muted leading-relaxed font-semibold">
                            {lang === 'VN' ? 'Buyer đã tạo tranh chấp. Lý do: File giao không đúng mô tả.' : 'Buyer filed escrow dispute request. Reason: Delivered source assets do not match catalog specs.'}
                          </p>
                          <span className="inline-flex items-center gap-1 font-mono text-[9px] text-blue-500 hover:underline">
                            Tx: 0x7f3a...bf2e <ExternalLink className="w-2.5 h-2.5" />
                          </span>
                        </div>
                      </div>

                      {/* Step 2 */}
                      <div className="relative">
                        <span className="absolute -left-[30px] top-1.5 w-4 h-4 rounded-full bg-blue-500 border-2 border-white dark:border-slate-800 z-10"></span>
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-[11px] font-bold">
                            <h4 className="text-text-primary font-extrabold uppercase tracking-wider">AI Analyzed</h4>
                            <span className="text-text-muted font-mono">19/05/2025 10:30</span>
                          </div>
                          <p className="text-xs text-text-muted leading-relaxed font-semibold">
                            {lang === 'VN' ? 'AI đã phân tích bằng chứng và đưa ra khuyến nghị.' : 'Smart AI model evaluated uploaded documents and recommended action.'}
                          </p>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="inline-flex items-center gap-1 font-mono text-[9px] text-blue-500 hover:underline">
                              Tx: 0x91c2...3d45 <ExternalLink className="w-2.5 h-2.5" />
                            </span>
                            <span className="px-1.5 py-0.5 rounded text-[8px] font-extrabold bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400 border border-emerald-100">
                              Confidence: 92%
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Step 3 */}
                      <div className="relative">
                        <span className="absolute -left-[30px] top-1.5 w-4 h-4 rounded-full bg-blue-500 border-2 border-white dark:border-slate-800 z-10"></span>
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px] font-bold">
                            <h4 className="text-text-primary font-extrabold uppercase tracking-wider">Admin Review</h4>
                            <span className="text-text-muted font-mono">19/05/2025 17:05</span>
                          </div>
                          <p className="text-xs text-text-muted leading-relaxed font-semibold">
                            {lang === 'VN' ? 'Admin đã xem xét và đồng ý với khuyến nghị của AI.' : 'Human admin auditor reviewed AI confidence logs and confirmed verdict proposal.'}
                          </p>
                          <span className="inline-flex items-center gap-1 font-mono text-[9px] text-blue-500 hover:underline">
                            Tx: 0xabc8...a12f <ExternalLink className="w-2.5 h-2.5" />
                          </span>
                        </div>
                      </div>

                      {/* Step 4 */}
                      <div className="relative">
                        <span className="absolute -left-[30px] top-1.5 w-4 h-4 rounded-full bg-blue-500 border-2 border-white dark:border-slate-800 z-10"></span>
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px] font-bold">
                            <h4 className="text-text-primary font-extrabold uppercase tracking-wider">Resolved</h4>
                            <span className="text-text-muted font-mono">20/05/2025 10:35</span>
                          </div>
                          <p className="text-xs text-text-muted leading-relaxed font-semibold">
                            {lang === 'VN' ? 'Tranh chấp được giải quyết. Quyết định: Favor Buyer.' : 'Dispute resolved successfully. Outcome: Favor Buyer claim.'}
                          </p>
                          <span className="inline-flex items-center gap-1 font-mono text-[9px] text-blue-500 hover:underline">
                            Tx: 0xd8ef...45c6 <ExternalLink className="w-2.5 h-2.5" />
                          </span>
                        </div>
                      </div>

                      {/* Step 5 */}
                      <div className="relative">
                        <span className="absolute -left-[30px] top-1.5 w-4 h-4 rounded-full bg-emerald-500 border-2 border-white dark:border-slate-800 z-10"></span>
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px] font-bold">
                            <h4 className="text-emerald-600 dark:text-emerald-400 font-extrabold uppercase tracking-wider">On-chain Executed</h4>
                            <span className="text-text-muted font-mono">20/05/2025 15:25</span>
                          </div>
                          <p className="text-xs text-text-muted leading-relaxed font-semibold">
                            {lang === 'VN' ? 'Smart Contract đã thực thi và hoàn tất phân xử.' : 'Smart contract completed and dispatched funds safely.'}
                          </p>
                          <span className="inline-flex items-center gap-1 font-mono text-[9px] text-emerald-500 hover:underline">
                            Tx: 0xee12...9f01 <ExternalLink className="w-2.5 h-2.5" />
                          </span>
                        </div>
                      </div>

                    </div>
                  </div>

                  {/* Column 3: Bằng chứng on-chain & Kết quả */}
                  <div className="lg:col-span-4 bg-white dark:bg-[#121824] border border-border-primary/40 p-6 rounded-[2rem] flex flex-col justify-between gap-6">
                    <div className="space-y-5">
                      <h3 className="text-xs font-extrabold text-text-primary uppercase tracking-wider border-b border-border-primary/40 pb-3">
                        {lang === 'VN' ? 'Bằng chứng on-chain' : 'On-Chain Proof Records'}
                      </h3>

                      {/* Proof parameters list */}
                      <div className="space-y-3.5 text-xs">
                        <div>
                          <span className="text-[10px] font-bold text-text-muted uppercase font-mono block">Escrow Tx</span>
                          <span className="font-mono text-xs font-bold text-blue-600 dark:text-blue-400 break-all flex items-center gap-1 mt-0.5">
                            0x5ac27a5f30cb00123...7e8d1
                            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                          </span>
                        </div>

                        <div className="pt-2 border-t border-border-primary/20">
                          <span className="text-[10px] font-bold text-text-muted uppercase font-mono block">Resolve Tx</span>
                          <span className="font-mono text-xs font-bold text-blue-600 dark:text-blue-400 break-all flex items-center gap-1 mt-0.5">
                            0xee1290bbfa739ff91c0...9f01
                            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                          </span>
                        </div>

                        <div className="pt-2 border-t border-border-primary/20">
                          <span className="text-[10px] font-bold text-text-muted uppercase font-mono block">Block Number</span>
                          <span className="font-extrabold text-text-primary block mt-0.5">56789012</span>
                        </div>

                        <div className="pt-2.5">
                          <a 
                            href="https://subnets.avax.network/fuji" 
                            target="_blank" 
                            rel="noopener noreferrer"
                            className="w-full py-2.5 rounded-xl border border-border-primary flex items-center justify-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-text-primary bg-slate-50 dark:bg-slate-900 hover:border-blue-500 transition-colors"
                          >
                            <span>{lang === 'VN' ? 'Xem trên AvalancheScan' : 'View on AvalancheScan'}</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        </div>
                      </div>
                    </div>

                    {/* Kết quả cuối cùng green card */}
                    <div className="bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-100 dark:border-emerald-900/30 rounded-2xl p-5 space-y-3">
                      <span className="text-[10px] font-bold text-emerald-800 dark:text-emerald-400 uppercase tracking-widest block font-mono">{lang === 'VN' ? 'Kết quả cuối cùng' : 'Final Resolution Verdict'}</span>
                      
                      <div className="space-y-1">
                        <h4 className="text-sm font-extrabold text-emerald-800 dark:text-emerald-400 flex items-center gap-1.5">
                          <CheckCircle className="w-4 h-4" />
                          <span>Favor Buyer</span>
                        </h4>
                        <p className="text-[11px] text-text-muted leading-relaxed font-semibold">
                          {lang === 'VN' ? 'Hoàn tiền cho buyer từ escrow.' : 'Escrow locked collateral refunded back to buyer balance.'}
                        </p>
                      </div>

                      <div className="pt-2 border-t border-emerald-200/50 dark:border-emerald-900/30">
                        <span className="text-[10px] text-text-muted block uppercase font-mono">Refunded Amount</span>
                        <p className="text-xl font-extrabold text-emerald-700 dark:text-emerald-400 mt-0.5">0.45 ETH</p>
                        <span className="text-[10px] text-text-muted font-mono block">~ $860 USD</span>
                      </div>
                    </div>
                  </div>

                </div>
              </motion.div>
            )}

            {/* FLOW 5: USER MANAGEMENT */}
            {activeFlow === 'users' && (
              <motion.div
                key="flow-users"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                className="space-y-6"
              >
                <UserManagementView 
                  lang={lang} 
                  theme={theme} 
                />
              </motion.div>
            )}

            {activeFlow === 'kyc' && (
              <motion.div key="flow-kyc" initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -15 }}>
                <KycReviewView lang={lang} />
              </motion.div>
            )}
          </AnimatePresence>

        </main>

      </div>

    </div>
  );
}
