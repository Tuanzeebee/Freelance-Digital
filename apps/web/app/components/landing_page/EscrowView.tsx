"use client";

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  ShieldCheck, 
  Lock, 
  FileText, 
  CheckCircle, 
  Coins, 
  ArrowRight, 
  CheckCircle2, 
  Sparkles, 
  Database, 
  ChevronRight, 
  HelpCircle,
  TrendingUp,
  Wallet
} from 'lucide-react';

interface EscrowViewProps {
  lang: 'VN' | 'EN';
  onStartProject?: () => void;
  theme: 'light' | 'dark';
}

export default function EscrowView({ lang, onStartProject, theme }: EscrowViewProps) {
  const [activeMenu, setActiveMenu] = useState('projects');
  const [selectedCycleStep, setSelectedCycleStep] = useState(1);
  const [isEscrowModalOpen, setIsEscrowModalOpen] = useState(false);
  const [isSubmittingEscrow, setIsSubmittingEscrow] = useState(false);
  const [lockedAmount, setLockedAmount] = useState('150');
  const [totalLockedVal, setTotalLockedVal] = useState(12450);
  const [successLockMessage, setSuccessLockMessage] = useState(false);

  // Handle mock escrow smart contract transaction
  const handleLockEscrow = (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmittingEscrow(true);
    
    // Simulating blockchain mining block confirmations
    setTimeout(() => {
      setIsSubmittingEscrow(false);
      setSuccessLockMessage(true);
      const added = parseFloat(lockedAmount);
      if (!isNaN(added)) {
        setTotalLockedVal(prev => prev + added);
      }
      setTimeout(() => {
        setIsEscrowModalOpen(false);
        setSuccessLockMessage(false);
      }, 2000);
    }, 2200);
  };

  // Translations
  const t = {
    VN: {
      discover: "Khám phá",
      aiMatching: "AI Matching",
      projects: "Dự án",
      nft: "NFT",
      dashboard: "Bảng điều khiển",
      postProject: "Đăng dự án",
      breadcrumb: "Dịch vụ / Smart Contract Escrow",
      title: "Smart Contract Escrow",
      subtitle: "Thanh toán an toàn, minh bạch, không cần tin tưởng",
      description: "Tiền của bạn được khóa trong smart contract và chỉ được giải phóng khi công việc hoàn thành và cả hai bên xác nhận.",
      check1: "Lock tiền an toàn trên blockchain",
      check2: "Tự động giải phóng khi hoàn thành",
      check3: "Minh bạch, không thể thay đổi",
      check4: "Không cần bên thứ ba trung gian",
      stat1Val: "2,450+",
      stat1Lbl: "Giao dịch thành công",
      stat2Val: "99.8%",
      stat2Lbl: "Dự án hoàn thành",
      stat3Val: "Tổng giá trị khóa",
      stat4Val: "0",
      stat4Lbl: "Tranh chấp chưa giải quyết",
      ctaBtn: "Bắt đầu dự án ngay",
      step1Title: "1. Client lock tiền",
      step1Desc: "Client chuyển khoản tiền bảo chứng và khóa an toàn trong hợp đồng thông minh Avalanche.",
      step2Title: "2. Freelancer giao file",
      step2Desc: "Freelancer thực hiện công việc và tải sản phẩm trực tiếp lên hệ thống bảo mật.",
      step3Title: "3. Client xác nhận",
      step3Desc: "Client kiểm tra kết quả công việc và ký mã khóa giao dịch phê duyệt chất lượng.",
      step4Title: "4. Tự động giải phóng",
      step4Desc: "Hợp đồng thông minh tự động giải phóng tiền thanh toán cho Freelancer ngay tức thì.",
      escrowModalTitle: "Khởi tạo Hợp đồng Bảo chứng",
      projectTitle: "Tên dự án",
      freelancerAddress: "Địa chỉ ví Freelancer",
      depositAmount: "Số tiền bảo chứng (USDC)",
      lockSuccess: "Khóa tiền bảo chứng thành công!",
      txMining: "Đang ký giao dịch bảo mật & nén khối...",
      lockConfirmBtn: "Ký và khóa bảo chứng",
      cancel: "Hủy",
      interactiveLabel: "Nhấp vào các bước trong sơ đồ để xem chi tiết vận hành:"
    },
    EN: {
      discover: "Explore",
      aiMatching: "AI Matching",
      projects: "Projects",
      nft: "NFT",
      dashboard: "Dashboard",
      postProject: "Post Project",
      breadcrumb: "Services / Smart Contract Escrow",
      title: "Smart Contract Escrow",
      subtitle: "Secure, Transparent, and fully Trustless Payments",
      description: "Your funds are securely escrowed in an immutable smart contract and only disbursed to the provider once the deliverables are finalized and approved by both parties.",
      check1: "Securely lock escrow funds on-chain",
      check2: "Automated instant payouts upon completion",
      check3: "Transparent ledger, 100% immutable history",
      check4: "Eliminate expensive intermediate brokers",
      stat1Val: "2,450+",
      stat1Lbl: "Successful escrow deals",
      stat2Val: "99.8%",
      stat2Lbl: "Finished projects",
      stat3Val: "Total Value Locked",
      stat4Val: "0",
      stat4Lbl: "Unresolved disputes",
      ctaBtn: "Initiate Escrow Now",
      step1Title: "1. Client locks payment",
      step1Desc: "The client deposits the contract funds into the secure, audited Avalanche smart contract.",
      step2Title: "2. Freelancer delivers",
      step2Desc: "The specialist finishes requested scopes and submits finalized files directly on-chain.",
      step3Title: "3. Client approves",
      step3Desc: "The client inspects the deliverables and signs off with a cryptographic approval.",
      step4Title: "4. Automated release",
      step4Desc: "The smart contract instantly transfers locked funds directly to the freelancer's wallet address.",
      escrowModalTitle: "Initiate Escrow Smart Contract",
      projectTitle: "Project Title",
      freelancerAddress: "Freelancer Wallet Address",
      depositAmount: "Escrow Deposit Amount (USDC)",
      lockSuccess: "Escrow funds locked successfully!",
      txMining: "Signing cryptoledger tx & mining block...",
      lockConfirmBtn: "Sign and Lock Funds",
      cancel: "Cancel",
      interactiveLabel: "Click on any phase in the diagram to inspect the mechanism:"
    }
  }[lang];

  return (
    <div className="w-full min-h-[90dvh] bg-bg-primary text-text-primary flex flex-col font-sans transition-colors duration-300 select-none">
      
      {/* Main Container */}
      <div className="max-w-[1280px] w-full mx-auto px-4 sm:px-6 md:px-8 py-10 flex-1 flex flex-col gap-12">
        
        {/* Breadcrumb path */}
        <div className="text-xs font-bold text-text-muted flex items-center gap-1.5">
          <span>{t.breadcrumb}</span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          
          {/* Left Text & Features - 6 Columns */}
          <div className="lg:col-span-6 flex flex-col items-start gap-6">
            <div className="flex flex-col gap-4">
              <h1 className="text-4xl sm:text-5xl font-black text-text-primary tracking-tight font-heading leading-tight">
                {t.title}
              </h1>
              <h2 className="text-lg sm:text-xl font-bold text-brand-cobalt">
                {t.subtitle}
              </h2>
              <p className="text-sm text-text-muted leading-relaxed font-semibold">
                {t.description}
              </p>
            </div>

            {/* Checkmark List */}
            <div className="flex flex-col gap-3 w-full">
              {[t.check1, t.check2, t.check3, t.check4].map((check, i) => (
                <div key={i} className="flex items-center gap-3 text-xs font-bold text-text-primary">
                  <div className="w-5 h-5 rounded-full bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  </div>
                  <span>{check}</span>
                </div>
              ))}
            </div>

            {/* Core Stats Row */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 w-full pt-4">
              <div className="bg-bg-card border border-border-primary rounded-2xl p-4 shadow-[0_8px_16px_-4px_rgba(0,0,0,0.01)] text-center sm:text-left">
                <div className="text-base sm:text-lg font-black text-text-primary tracking-tight">{t.stat1Val}</div>
                <div className="text-[10px] font-bold text-text-muted mt-1 leading-snug">{t.stat1Lbl}</div>
              </div>

              <div className="bg-bg-card border border-border-primary rounded-2xl p-4 shadow-[0_8px_16px_-4px_rgba(0,0,0,0.01)] text-center sm:text-left">
                <div className="text-base sm:text-lg font-black text-text-primary tracking-tight">{t.stat2Val}</div>
                <div className="text-[10px] font-bold text-text-muted mt-1 leading-snug">{t.stat2Lbl}</div>
              </div>

              <div className="bg-bg-card border border-border-primary rounded-2xl p-4 shadow-[0_8px_16px_-4px_rgba(0,0,0,0.01)] text-center sm:text-left">
                <div className="text-base sm:text-lg font-black text-brand-cobalt tracking-tight">฿ {totalLockedVal.toLocaleString()}+</div>
                <div className="text-[10px] font-bold text-text-muted mt-1 leading-snug">{t.stat3Val}</div>
              </div>

              <div className="bg-bg-card border border-border-primary rounded-2xl p-4 shadow-[0_8px_16px_-4px_rgba(0,0,0,0.01)] text-center sm:text-left">
                <div className="text-base sm:text-lg font-black text-text-primary tracking-tight">{t.stat4Val}</div>
                <div className="text-[10px] font-bold text-text-muted mt-1 leading-snug">{t.stat4Lbl}</div>
              </div>
            </div>

            {/* Initiate Button */}
            <button
              onClick={() => setIsEscrowModalOpen(true)}
              className="px-8 py-4 bg-brand-cobalt hover:bg-[#0042D0] text-white text-xs font-black tracking-wider rounded-2xl shadow-lg shadow-brand-cobalt/15 transition-all duration-200 active:scale-95 cursor-pointer mt-4"
            >
              {t.ctaBtn}
            </button>
          </div>

          {/* Right Diagram Column - 6 Columns */}
          <div className="lg:col-span-6 flex flex-col items-center justify-center gap-8 relative py-6">
            
            <div className="text-center">
              <span className="text-[11px] font-bold text-text-muted/75 italic">
                {t.interactiveLabel}
              </span>
            </div>

            {/* Circular Cycle Diagram */}
            <div className="w-[320px] h-[320px] sm:w-[380px] sm:h-[380px] relative flex items-center justify-center rounded-full border border-dashed border-border-primary/60">
              
              {/* Spinning circular guide path background */}
              <motion.div 
                animate={{ rotate: 360 }}
                transition={{ repeat: Infinity, duration: 40, ease: "linear" }}
                className="absolute inset-2 sm:inset-4 rounded-full border border-brand-cobalt/5 border-t-brand-cobalt/25"
              />

              {/* Central Cryptographic Prism/Crystal */}
              <div className="absolute w-24 h-24 sm:w-28 sm:h-28 rounded-3xl bg-bg-card border border-border-primary/80 shadow-[0_16px_32px_-12px_rgba(0,82,255,0.08)] flex items-center justify-center p-3 z-10">
                <motion.div
                  animate={{ y: [-5, 5], rotateY: [0, 360] }}
                  transition={{ 
                    y: { repeat: Infinity, repeatType: "reverse", duration: 3, ease: "easeInOut" },
                    rotateY: { repeat: Infinity, duration: 15, ease: "linear" }
                  }}
                  className="w-14 h-14 bg-gradient-to-tr from-brand-cobalt to-indigo-500 rounded-2xl flex items-center justify-center text-white shadow-md shadow-brand-cobalt/25"
                >
                  <Database className="w-7 h-7" />
                </motion.div>
              </div>

              {/* Step 1: Client Lock - Top (0 deg) */}
              <button
                onClick={() => setSelectedCycleStep(1)}
                className={`absolute top-0 flex flex-col items-center cursor-pointer transition-all duration-300 z-20 ${
                  selectedCycleStep === 1 ? 'scale-110' : 'opacity-70 hover:opacity-95'
                }`}
                style={{ transform: 'translateY(-50%)' }}
              >
                <div className={`w-11 h-11 rounded-2xl flex items-center justify-center border transition-all ${
                  selectedCycleStep === 1 
                    ? 'bg-brand-cobalt text-white border-brand-cobalt shadow-md shadow-brand-cobalt/20' 
                    : 'bg-bg-card text-text-primary border-border-primary shadow-sm'
                }`}>
                  <Wallet className="w-4.5 h-4.5" />
                </div>
                <span className="text-[9px] font-black uppercase mt-1.5 px-2 py-0.5 rounded bg-bg-card border border-border-secondary shadow-sm text-text-primary">
                  1. Lock
                </span>
              </button>

              {/* Step 2: Freelancer Delivers - Right (90 deg) */}
              <button
                onClick={() => setSelectedCycleStep(2)}
                className={`absolute right-0 flex flex-col items-center cursor-pointer transition-all duration-300 z-20 ${
                  selectedCycleStep === 2 ? 'scale-110' : 'opacity-70 hover:opacity-95'
                }`}
                style={{ transform: 'translateX(50%)' }}
              >
                <div className={`w-11 h-11 rounded-2xl flex items-center justify-center border transition-all ${
                  selectedCycleStep === 2 
                    ? 'bg-brand-cobalt text-white border-brand-cobalt shadow-md shadow-brand-cobalt/20' 
                    : 'bg-bg-card text-text-primary border-border-primary shadow-sm'
                }`}>
                  <FileText className="w-4.5 h-4.5" />
                </div>
                <span className="text-[9px] font-black uppercase mt-1.5 px-2 py-0.5 rounded bg-bg-card border border-border-secondary shadow-sm text-text-primary">
                  2. Deliver
                </span>
              </button>

              {/* Step 3: Client Approves - Bottom (180 deg) */}
              <button
                onClick={() => setSelectedCycleStep(3)}
                className={`absolute bottom-0 flex flex-col items-center cursor-pointer transition-all duration-300 z-20 ${
                  selectedCycleStep === 3 ? 'scale-110' : 'opacity-70 hover:opacity-95'
                }`}
                style={{ transform: 'translateY(50%)' }}
              >
                <div className={`w-11 h-11 rounded-2xl flex items-center justify-center border transition-all ${
                  selectedCycleStep === 3 
                    ? 'bg-brand-cobalt text-white border-brand-cobalt shadow-md shadow-brand-cobalt/20' 
                    : 'bg-bg-card text-text-primary border-border-primary shadow-sm'
                }`}>
                  <ShieldCheck className="w-4.5 h-4.5" />
                </div>
                <span className="text-[9px] font-black uppercase mt-1.5 px-2 py-0.5 rounded bg-bg-card border border-border-secondary shadow-sm text-text-primary">
                  3. Approve
                </span>
              </button>

              {/* Step 4: Disburse - Left (270 deg) */}
              <button
                onClick={() => setSelectedCycleStep(4)}
                className={`absolute left-0 flex flex-col items-center cursor-pointer transition-all duration-300 z-20 ${
                  selectedCycleStep === 4 ? 'scale-110' : 'opacity-70 hover:opacity-95'
                }`}
                style={{ transform: 'translateX(-50%)' }}
              >
                <div className={`w-11 h-11 rounded-2xl flex items-center justify-center border transition-all ${
                  selectedCycleStep === 4 
                    ? 'bg-brand-cobalt text-white border-brand-cobalt shadow-md shadow-brand-cobalt/20' 
                    : 'bg-bg-card text-text-primary border-border-primary shadow-sm'
                }`}>
                  <Coins className="w-4.5 h-4.5" />
                </div>
                <span className="text-[9px] font-black uppercase mt-1.5 px-2 py-0.5 rounded bg-bg-card border border-border-secondary shadow-sm text-text-primary">
                  4. Release
                </span>
              </button>

            </div>

            {/* Informational description panel below the diagram */}
            <motion.div 
              layout
              className="w-full max-w-sm bg-bg-card border border-border-primary rounded-3xl p-5 shadow-[0_12px_24px_rgba(0,0,0,0.015)] relative overflow-hidden text-center"
            >
              <div className="absolute top-0 left-0 w-1.5 h-full bg-brand-cobalt" />
              
              <AnimatePresence mode="wait">
                <motion.div
                  key={selectedCycleStep}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.2 }}
                  className="space-y-1.5"
                >
                  <h4 className="text-xs font-black text-text-primary uppercase tracking-wider">
                    {selectedCycleStep === 1 && t.step1Title}
                    {selectedCycleStep === 2 && t.step2Title}
                    {selectedCycleStep === 3 && t.step3Title}
                    {selectedCycleStep === 4 && t.step4Title}
                  </h4>
                  
                  <p className="text-xs text-text-muted leading-relaxed font-semibold">
                    {selectedCycleStep === 1 && t.step1Desc}
                    {selectedCycleStep === 2 && t.step2Desc}
                    {selectedCycleStep === 3 && t.step3Desc}
                    {selectedCycleStep === 4 && t.step4Desc}
                  </p>
                </motion.div>
              </AnimatePresence>
            </motion.div>

          </div>

        </div>

      </div>

      {/* Escrow Modal dialog */}
      <AnimatePresence>
        {isEscrowModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 select-none">
            {/* Overlay */}
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-[#0A2540]/50 backdrop-blur-sm"
              onClick={() => { if(!isSubmittingEscrow) setIsEscrowModalOpen(false); }}
            />

            {/* Modal Box */}
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              className="bg-bg-card border border-border-primary rounded-3xl p-6 w-full max-w-md relative z-10 shadow-2xl"
            >
              <h3 className="text-lg font-black text-text-primary mb-5 font-heading">
                {t.escrowModalTitle}
              </h3>

              {successLockMessage ? (
                <div className="flex flex-col items-center py-8 text-center gap-4">
                  <div className="w-14 h-14 rounded-full bg-emerald-500/15 border border-emerald-500/20 flex items-center justify-center text-emerald-500 animate-bounce">
                    <ShieldCheck className="w-8 h-8" />
                  </div>
                  <p className="text-sm font-black text-emerald-600 dark:text-emerald-400">
                    {t.lockSuccess}
                  </p>
                  <p className="text-xs text-text-muted font-bold">
                    +฿ {parseFloat(lockedAmount).toLocaleString()} TVL Locked
                  </p>
                </div>
              ) : isSubmittingEscrow ? (
                <div className="flex flex-col items-center py-8 text-center gap-4">
                  <Coins className="w-10 h-10 text-brand-cobalt animate-spin" />
                  <p className="text-xs font-black text-brand-cobalt">
                    {t.txMining}
                  </p>
                </div>
              ) : (
                <form onSubmit={handleLockEscrow} className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-text-muted mb-1">{t.projectTitle}</label>
                    <input 
                      type="text" 
                      defaultValue="Landing Page Design" 
                      disabled
                      className="w-full px-4 py-2.5 rounded-xl border border-border-primary bg-bg-secondary text-xs font-bold text-text-muted outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-text-muted mb-1">{t.freelancerAddress}</label>
                    <input 
                      type="text" 
                      defaultValue="0x71C8e21DED3eB985F85851DE904719280dE4a89F" 
                      disabled
                      className="w-full px-4 py-2.5 rounded-xl border border-border-primary bg-bg-secondary text-xs font-mono font-bold text-text-muted outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-text-muted mb-1">{t.depositAmount}</label>
                    <input 
                      type="number" 
                      value={lockedAmount} 
                      onChange={e => setLockedAmount(e.target.value)}
                      className="w-full px-4 py-2.5 rounded-xl border border-border-primary bg-bg-secondary text-xs font-bold text-text-primary focus:outline-none focus:border-brand-cobalt/50"
                      min="1"
                      required
                    />
                  </div>

                  <div className="flex gap-3 justify-end pt-2">
                    <button 
                      type="button" 
                      onClick={() => setIsEscrowModalOpen(false)}
                      className="px-4 py-2.5 rounded-xl bg-bg-secondary text-xs font-bold text-text-primary hover:bg-border-primary/20 cursor-pointer"
                    >
                      {t.cancel}
                    </button>
                    <button 
                      type="submit" 
                      className="px-4 py-2.5 rounded-xl bg-brand-cobalt text-xs font-bold text-white hover:bg-brand-cobalt/90 cursor-pointer shadow-md shadow-brand-cobalt/10"
                    >
                      {t.lockConfirmBtn}
                    </button>
                  </div>
                </form>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

    </div>
  );
}
