import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  ChevronDown, 
  FileText, 
  CheckCircle2, 
  Clock, 
  Trash2, 
  UploadCloud, 
  Send, 
  Check, 
  AlertCircle, 
  ExternalLink, 
  Lock, 
  Scale, 
  Brain, 
  Image as ImageIcon, 
  Music, 
  Shield,
  CornerDownRight,
  Sparkles,
  RefreshCw,
  FolderLock
} from 'lucide-react';

// Shared Interface Types
interface UploadedFile {
  id: string;
  name: string;
  size: string;
}

interface Dispute {
  id: string;
  escrowId: string;
  assetName: string;
  assetCategory: string;
  amount: string;
  buyer: string;
  seller: string;
  status: 'Đang phân tích' | 'Chờ xử lý' | 'Đã giải quyết (Auto)' | 'Đã giải quyết (Admin)';
  date: string;
  reason: string;
  description: string;
  confidenceScore: number;
  aiRecommendation: string;
  evidenceFiles: string[];
}

export default function DisputeView({ lang }: { lang: 'VN' | 'EN'; theme: 'light' | 'dark' }) {
  // Primary Workflow Tab State matching the 4 flows in mockup:
  // 'raise' | 'ai-analyze' | 'admin-resolve' | 'report-violation'
  const [currentFlow, setCurrentFlow] = useState<'raise' | 'ai-analyze' | 'admin-resolve' | 'report-violation'>('raise');

  // Interactive Global State representing simulated blockchain / database state
  const [disputes, setDisputes] = useState<Dispute[]>([
    {
      id: '#DSP-2025-00045',
      escrowId: '#ESC-2025-000123',
      assetName: 'Lo-Fi Chill Beat #32',
      assetCategory: 'Music',
      amount: '0.45 ETH',
      buyer: 'Minh Anh',
      seller: 'Nguyễn Hoàng',
      status: 'Chờ xử lý',
      date: '20/05/2025 14:25',
      reason: 'Sản phẩm không đúng mô tả',
      description: 'Sản phẩm giao không đúng với mô tả ban đầu. Chất lượng file thấp và thiếu các thành phần đã cam kết.',
      confidenceScore: 92,
      aiRecommendation: 'Nghiêng về Buyer',
      evidenceFiles: ['screenshot_chat.png', 'file_not_as_described.mp4']
    }
  ]);

  // Report Violation State
  const [reportedAssets, setReportedAssets] = useState<{ id: string; name: string; category: string; seller: string; status: 'Active' | 'Frozen'; proofUrl: string; reason: string }[]>([
    {
      id: '#AST-2025-000456',
      name: 'DeFi Dashboard UI Kit',
      category: 'Design',
      seller: 'Trần Văn Nam',
      status: 'Active',
      proofUrl: '',
      reason: ''
    }
  ]);

  // Web Notification System for Moderator Alerts
  const [webNotifications, setWebNotifications] = useState<{ id: string; text: string; subText: string; time: string; type: 'info' | 'warning' | 'success' | 'error' }[]>([]);

  // Simulation Logs (Terminal/Smart Contract Activity)
  const [contractLogs, setContractLogs] = useState<{ id: string; method: string; status: 'pending' | 'success'; txHash: string; details: string }[]>([]);

  // Raise Dispute Form State
  const [selectedEscrowId] = useState('#ESC-2025-000123');
  const [disputeReason, setDisputeReason] = useState('Sản phẩm không đúng mô tả');
  const [disputeDescription, setDisputeDescription] = useState('Sản phẩm giao không đúng với mô tả ban đầu. Chất lượng file thấp và thiếu các thành phần đã cam kết.');
  const [raiseStep] = useState(3); // Default at step 3 as shown in the mockup
  const [raiseFiles, setRaiseFiles] = useState<UploadedFile[]>([
    { id: '1', name: 'screenshot_chat.png', size: '1.2 MB' },
    { id: '2', name: 'file_not_as_described.mp4', size: '12.5 MB' }
  ]);

  // Report Violation Form State
  const [reportFiles, setReportFiles] = useState<UploadedFile[]>([
    { id: 'r1', name: 'original_work.jpg', size: '2.1 MB' },
    { id: 'r2', name: 'similarity_comparison.png', size: '1.8 MB' }
  ]);
  const [violationType, setViolationType] = useState('Sao chép nội dung');
  const [violationDescription, setViolationDescription] = useState('Asset này sao chép hoàn toàn thiết kế từ dự án của tôi mà không có sự cho phép.');
  const [violationProofUrl, setViolationProofUrl] = useState('https://example.com/proof');
  const [reportStep] = useState(2); // Default at step 2 as shown in the mockup

  // AI Auto-Analyze Live Processing State
  const [aiProgress, setAiProgress] = useState(0);
  const [aiAnalysisStep, setAiAnalysisStep] = useState<number>(0); // 0: Gather, 1: Analyze, 2: Evaluate, 3: Recommend, 4: Done
  const [isAiAnalyzing, setIsAiAnalyzing] = useState(false);

  // Admin Resolve Form State
  const [adminNotes, setAdminNotes] = useState('');
  const [resolvedStatus, setResolvedStatus] = useState<string | null>(null);

  // General Status Modal & Toast Feedback
  const [toast, setToast] = useState<{ show: boolean; title: string; message: string; type: 'success' | 'info' | 'error' } | null>(null);

  const showToast = (title: string, message: string, type: 'success' | 'info' | 'error' = 'success') => {
    setToast({ show: true, title, message, type });
    setTimeout(() => {
      setToast(null);
    }, 4500);
  };

  // Trigger simulated Smart Contract: raiseDispute()
  const handleRaiseDispute = () => {
    const txHash = '0x' + Array.from({length: 40}, () => Math.floor(Math.random()*16).toString(16)).join('');
    
    // 1. Add contract logs
    const logId = Date.now().toString();
    const newLog = {
      id: logId,
      method: 'raiseDispute(escrowId: "#ESC-2025-000123", reason: "Sản phẩm không đúng mô tả")',
      status: 'pending' as const,
      txHash,
      details: 'Broadcasting to EVM Smart Contract...'
    };
    
    setContractLogs(prev => [newLog, ...prev]);
    showToast(
      lang === 'VN' ? "Đang gọi Smart Contract..." : "Calling Smart Contract...",
      `raiseDispute() - Tx: ${txHash.slice(0, 10)}...`,
      'info'
    );

    setTimeout(() => {
      // Complete transaction
      setContractLogs(prev => prev.map(log => log.id === logId ? { ...log, status: 'success' as const, details: 'Successfully logged dispute on blockchain.' } : log));
      
      // Add new Dispute to simulated list
      const newDispute: Dispute = {
        id: `#DSP-2025-000${Math.floor(10 + Math.random() * 89)}`,
        escrowId: selectedEscrowId,
        assetName: 'Lo-Fi Chill Beat #32',
        assetCategory: 'Music',
        amount: '0.45 ETH',
        buyer: 'Minh Anh',
        seller: 'Nguyễn Hoàng',
        status: 'Đang phân tích', // starts in auto-analyzing mode
        date: new Date().toLocaleString(),
        reason: disputeReason,
        description: disputeDescription,
        confidenceScore: 92,
        aiRecommendation: 'Nghiêng về Buyer',
        evidenceFiles: raiseFiles.map(f => f.name)
      };

      setDisputes(prev => [newDispute, ...prev]);

      // Add Moderator Notification
      const modNotification = {
        id: Date.now().toString(),
        text: `Tranh chấp mới ${newDispute.id} đã được tạo!`,
        subText: `Escrow ${newDispute.escrowId} - Asset: ${newDispute.assetName}. Hệ thống AI đang tiến hành phân tích tự động.`,
        time: 'Vừa xong',
        type: 'warning' as const
      };
      setWebNotifications(prev => [modNotification, ...prev]);

      // Transition to AI Analyze tab automatically to show off the flow!
      setCurrentFlow('ai-analyze');
      setIsAiAnalyzing(true);
      setAiProgress(0);
      setAiAnalysisStep(0);

      showToast(
        lang === 'VN' ? "Tranh chấp đã được tạo thành công!" : "Dispute Created Successfully!",
        lang === 'VN' ? "Đã gọi Smart Contract raiseDispute() & thông báo cho Moderator." : "Smart Contract raiseDispute() triggered & moderator notified.",
        'success'
      );
    }, 2000);
  };

  // AI Auto-Analyze Live ticks effect
  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (isAiAnalyzing) {
      interval = setInterval(() => {
        setAiProgress(prev => {
          const next = prev + 5;
          if (next >= 100) {
            setIsAiAnalyzing(false);
            setAiAnalysisStep(4);
            // Auto resolve if confidence score is >= 85%
            // In our mockup, the dispute has 92% confidence
            setDisputes(prevDisputes => prevDisputes.map(d => {
              if (d.status === 'Đang phân tích' && d.confidenceScore >= 85) {
                // Add moderator log
                const autoTxHash = '0x' + Array.from({length: 40}, () => Math.floor(Math.random()*16).toString(16)).join('');
                setContractLogs(logs => [{
                  id: Date.now().toString(),
                  method: `autoResolveDispute(disputeId: "${d.id}", outcome: "Favor Buyer")`,
                  status: 'success',
                  txHash: autoTxHash,
                  details: `AI Auto-Resolved with 92% confidence. Refund dispatched to Buyer (${d.buyer}).`
                }, ...logs]);

                // Create a notification
                setWebNotifications(notifications => [{
                  id: Date.now().toString(),
                  text: `🤖 AI Tự động giải quyết Tranh chấp ${d.id}`,
                  subText: `Độ tin cậy đạt 92% >= 85%. Đã hoàn trả 0.45 ETH cho Buyer ${d.buyer}.`,
                  time: 'Vừa xong',
                  type: 'success'
                }, ...notifications]);

                return { ...d, status: 'Đã giải quyết (Auto)' };
              }
              return d;
            }));
            
            showToast(
              lang === 'VN' ? "AI đã hoàn tất phân tích!" : "AI Analysis Completed!",
              lang === 'VN' ? "Độ tin cậy 92% >= 85%. Tranh chấp đã tự động giải quyết!" : "Confidence score 92% >= 85%. Dispute has been automatically resolved!",
              'success'
            );
            return 100;
          }
          
          // Update steps based on progress percent
          if (next > 80) setAiAnalysisStep(3);
          else if (next > 50) setAiAnalysisStep(2);
          else if (next > 20) setAiAnalysisStep(1);

          return next;
        });
      }, 150);
    }
    return () => clearInterval(interval);
  }, [isAiAnalyzing, lang]);

  // Handle Admin Resolution: resolveDispute()
  const handleAdminResolve = (outcome: 'Buyer' | 'Seller') => {
    const txHash = '0x' + Array.from({length: 40}, () => Math.floor(Math.random()*16).toString(16)).join('');
    const logId = Date.now().toString();

    const newLog = {
      id: logId,
      method: `resolveDispute(disputeId: "#DSP-2025-00045", favor: "${outcome}")`,
      status: 'pending' as const,
      txHash,
      details: `Admin executing resolveDispute(). Selected Outcome: Favor ${outcome}.`
    };

    setContractLogs(prev => [newLog, ...prev]);
    showToast(
      lang === 'VN' ? "Đang gửi quyết định..." : "Submitting Decision...",
      `resolveDispute() - Dispatching transaction to blockchain...`,
      'info'
    );

    setTimeout(() => {
      setContractLogs(prev => prev.map(log => log.id === logId ? { ...log, status: 'success' as const, details: `Successfully resolved dispute. Sent funds to ${outcome === 'Buyer' ? 'Buyer (Minh Anh)' : 'Seller (Nguyễn Hoàng)'}.` } : log));
      
      setDisputes(prev => prev.map(d => d.id === '#DSP-2025-00045' ? { ...d, status: 'Đã giải quyết (Admin)' } : d));
      setResolvedStatus(outcome);

      // Add notification
      setWebNotifications(prev => [{
        id: Date.now().toString(),
        text: `⚖️ Admin giải quyết Tranh chấp #DSP-2025-00045`,
        subText: `Quyết định nghiêng về phía ${outcome === 'Buyer' ? 'Buyer (Minh Anh)' : 'Seller (Nguyễn Hoàng)'}. Giao dịch hoàn tất.`,
        time: 'Vừa xong',
        type: 'success'
      }, ...prev]);

      showToast(
        lang === 'VN' ? "Giải quyết tranh chấp thành công!" : "Dispute Resolved Successfully!",
        lang === 'VN' ? `Quyết định nghiêng về phía ${outcome}. Trạng thái đã được cập nhật.` : `Resolution in favor of ${outcome} updated in smart contract.`,
        'success'
      );
    }, 2000);
  };

  // Trigger simulated Smart Contract: reportViolation()
  const handleReportViolation = () => {
    const txHash = '0x' + Array.from({length: 40}, () => Math.floor(Math.random()*16).toString(16)).join('');
    const logId = Date.now().toString();

    const newLog = {
      id: logId,
      method: `reportViolation(assetId: "#AST-2025-000456", proof: "similarity_comparison.png")`,
      status: 'pending' as const,
      txHash,
      details: `Calling reportViolation(). Asset status changing to Frozen on blockchain.`
    };

    setContractLogs(prev => [newLog, ...prev]);
    showToast(
      lang === 'VN' ? "Đang gửi báo cáo vi phạm..." : "Submitting Violation Report...",
      `Calling reportViolation() Smart Contract...`,
      'info'
    );

    setTimeout(() => {
      setContractLogs(prev => prev.map(log => log.id === logId ? { ...log, status: 'success' as const, details: 'Violation verified. Asset locked and status set to Frozen.' } : log));
      
      setReportedAssets(prev => prev.map(asset => asset.id === '#AST-2025-000456' ? { ...asset, status: 'Frozen', proofUrl: violationProofUrl, reason: violationDescription } : asset));
      
      // Moderator alert
      setWebNotifications(prev => [{
        id: Date.now().toString(),
        text: `🔒 Tạm khóa Asset #AST-2025-000456 do báo cáo bản quyền`,
        subText: `Báo cáo bởi user. Trạng thái asset chuyển sang FREEZED trên Smart Contract.`,
        time: 'Vừa xong',
        type: 'error'
      }, ...prev]);

      showToast(
        lang === 'VN' ? "Báo cáo bản quyền thành công!" : "Copyright Violation Logged!",
        lang === 'VN' ? "Asset #AST-2025-000456 đã bị tạm khóa (FREEZE) thành công." : "Asset #AST-2025-000456 has been frozen on-chain.",
        'success'
      );
    }, 2000);
  };

  // Delete a raise file
  const handleRemoveRaiseFile = (id: string) => {
    setRaiseFiles(prev => prev.filter(f => f.id !== id));
  };

  // Delete a report file
  const handleRemoveReportFile = (id: string) => {
    setReportFiles(prev => prev.filter(f => f.id !== id));
  };

  // Simulation controls to add sample files
  const handleAddRaiseFile = () => {
    const names = ['evidence_screenshot_3.png', 'chat_logs_final.pdf', 'rendered_output_diff.zip'];
    const randomName = names[Math.floor(Math.random() * names.length)];
    const randomSize = (Math.random() * 5 + 1).toFixed(1) + ' MB';
    setRaiseFiles(prev => [...prev, { id: Date.now().toString(), name: randomName, size: randomSize }]);
    showToast(lang === 'VN' ? "Đã thêm file bằng chứng" : "Added evidence file", randomName, 'info');
  };

  const handleAddReportFile = () => {
    const names = ['dmca_takedown_notice.pdf', 'original_author_copyright.jpg', 'source_code_compare.zip'];
    const randomName = names[Math.floor(Math.random() * names.length)];
    const randomSize = (Math.random() * 5 + 1).toFixed(1) + ' MB';
    setReportFiles(prev => [...prev, { id: Date.now().toString(), name: randomName, size: randomSize }]);
    showToast(lang === 'VN' ? "Đã thêm tài liệu vi phạm" : "Added violation document", randomName, 'info');
  };

  return (
    <div id="dispute-main-workspace" className="max-w-[1400px] mx-auto p-4 md:p-8 space-y-8 font-sans">
      
      {/* 4 Mockup Navigation Tabs */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-4 rounded-[2rem] bg-white dark:bg-[#0c1017] border border-slate-100 dark:border-slate-800/80 shadow-[0_8px_30px_rgb(0,0,0,0.02)]">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-2xl bg-brand-cobalt/10 text-brand-cobalt">
            <Scale className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-extrabold text-text-primary uppercase tracking-wider">
              {lang === 'VN' ? "Hệ thống Tranh chấp & Bản quyền" : "Dispute & Copyright Engine"}
            </h2>
            <p className="text-[10px] text-text-muted">
              {lang === 'VN' ? "Quản lý Escrow Dispute, AI Auto-Analyze, Admin Resolve & Asset Freeze" : "Manage Escrow Disputes, AI Auto-Analyze, Admin Resolution & Asset Freeze"}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {[
            { id: 'raise', label: lang === 'VN' ? "1. Tạo tranh chấp (Client)" : "1. Raise Dispute (Client)", color: 'hover:bg-amber-50 hover:text-amber-600 dark:hover:bg-amber-950/20' },
            { id: 'ai-analyze', label: lang === 'VN' ? "2. AI Auto-Analyze" : "2. AI Auto-Analyze", color: 'hover:bg-blue-50 hover:text-blue-600 dark:hover:bg-blue-950/20' },
            { id: 'admin-resolve', label: lang === 'VN' ? "3. Admin Resolve" : "3. Admin Resolve", color: 'hover:bg-purple-50 hover:text-purple-600 dark:hover:bg-purple-950/20' },
            { id: 'report-violation', label: lang === 'VN' ? "4. Báo cáo Bản quyền" : "4. Copyright Report", color: 'hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/20' }
          ].map((tab) => {
            const isActive = currentFlow === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setCurrentFlow(tab.id as typeof currentFlow)}
                className={`px-4 py-2.5 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
                  isActive 
                    ? 'bg-brand-cobalt text-white shadow-sm' 
                    : `text-text-muted bg-bg-secondary ${tab.color}`
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Flow Render Area */}
      <AnimatePresence mode="wait">
        <motion.div
          key={currentFlow}
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -15 }}
          transition={{ duration: 0.35, ease: "easeInOut" }}
        >
          {/* FLOW 1: RAISE DISPUTE (CLIENT) */}
          {currentFlow === 'raise' && (
            <div className="bg-white dark:bg-[#0c1017] rounded-[2.5rem] border border-slate-100 dark:border-slate-800/80 shadow-[0_20px_40px_-15px_rgba(0,0,0,0.03)] overflow-hidden">
              {/* Header inside mockup */}
              <div className="px-8 py-6 border-b border-slate-100 dark:border-slate-800/50 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-brand-cobalt text-white font-extrabold text-sm flex items-center justify-center">
                    FD
                  </div>
                  <div>
                    <h1 className="text-xl font-extrabold text-text-primary tracking-tight font-heading">
                      {lang === 'VN' ? "Tạo tranh chấp (Raise Dispute)" : "Raise Dispute"}
                    </h1>
                    <p className="text-[11px] text-text-muted">
                      {lang === 'VN' ? "Tạo tranh chấp cho escrow nếu có vấn đề phát sinh" : "Create dispute for escrow in case issues arise"}
                    </p>
                  </div>
                </div>
                <div className="text-right text-[10px] font-mono text-text-muted">
                  CLIENT VIEW • SIMULATED EVM ENVIRONMENT
                </div>
              </div>

              {/* Progress Stepper bar (Step indicators from mockup: 1, 2, 3, 4) */}
              <div className="max-w-xl mx-auto px-8 pt-8 pb-4">
                <div className="flex items-center justify-between relative">
                  <div className="absolute left-0 right-0 top-1/2 -translate-y-1/2 h-[2px] bg-slate-100 dark:bg-slate-800/60 z-0"></div>
                  
                  {[
                    { step: 1, label: lang === 'VN' ? "Chọn giao dịch" : "Select Tx" },
                    { step: 2, label: lang === 'VN' ? "Lý do & Mô tả" : "Reason & Detail" },
                    { step: 3, label: lang === 'VN' ? "Upload bằng chứng" : "Upload Evidence" },
                    { step: 4, label: lang === 'VN' ? "Xác nhận" : "Confirm" }
                  ].map((s) => {
                    const isPassed = s.step < raiseStep;
                    const isActive = s.step === raiseStep;
                    return (
                      <div key={s.step} className="flex flex-col items-center z-10">
                        <div className={`w-8 h-8 rounded-full flex items-center justify-center font-extrabold text-xs transition-all ${
                          isPassed 
                            ? 'bg-emerald-500 text-white' 
                            : isActive 
                              ? 'bg-brand-cobalt text-white ring-4 ring-brand-cobalt/20' 
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
                        }`}>
                          {isPassed ? <Check className="w-4 h-4" /> : s.step}
                        </div>
                        <span className={`text-[10px] mt-1.5 font-bold ${isActive ? 'text-brand-cobalt' : 'text-text-muted'}`}>
                          {s.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Three Column Split Layout from Mockup */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 p-8 border-b border-slate-100 dark:border-slate-800/50">
                
                {/* Column 1: Thông tin giao dịch (4 Cols) */}
                <div className="lg:col-span-3 space-y-6">
                  <div className="p-5 rounded-[2rem] bg-slate-50 dark:bg-slate-900/40 border border-slate-100 dark:border-slate-800/40">
                    <h3 className="text-xs font-extrabold text-text-primary mb-4 tracking-wider uppercase">
                      {lang === 'VN' ? "Thông tin giao dịch" : "Escrow Information"}
                    </h3>

                    <div className="space-y-4">
                      <div>
                        <label className="text-[10px] text-text-muted block uppercase font-mono">ID ESCROW</label>
                        <p className="text-xs font-extrabold text-text-primary mt-0.5">{selectedEscrowId}</p>
                      </div>

                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800/40">
                        <label className="text-[10px] text-text-muted block uppercase font-mono mb-1.5">ASSET</label>
                        <div className="flex items-center gap-3 bg-white dark:bg-slate-900 p-2.5 rounded-xl border border-slate-100 dark:border-slate-800/60">
                          <div className="w-10 h-10 rounded-lg bg-indigo-600/10 text-indigo-500 flex items-center justify-center">
                            <Music className="w-5 h-5" />
                          </div>
                          <div>
                            <p className="text-xs font-extrabold text-text-primary">Lo-Fi Chill Beat #32</p>
                            <span className="px-2 py-0.5 rounded-full text-[9px] font-extrabold bg-indigo-50 text-indigo-600 dark:bg-indigo-950/40 dark:text-indigo-400">
                              Music
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800/40">
                        <label className="text-[10px] text-text-muted block uppercase font-mono">SELLER</label>
                        <div className="flex items-center gap-2 mt-1">
                          <div className="w-6 h-6 rounded-full bg-slate-200 text-slate-800 font-bold text-[10px] flex items-center justify-center">
                            NH
                          </div>
                          <span className="text-xs font-extrabold text-text-primary">Nguyễn Hoàng</span>
                          <span className="text-emerald-500 text-xs">✓</span>
                        </div>
                      </div>

                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800/40">
                        <label className="text-[10px] text-text-muted block uppercase font-mono">SỐ TIỀN</label>
                        <p className="text-sm font-extrabold text-brand-cobalt mt-0.5">0.45 ETH</p>
                        <span className="text-[10px] text-text-muted block">~ $860</span>
                      </div>

                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800/40">
                        <label className="text-[10px] text-text-muted block uppercase font-mono mb-1">TRẠNG THÁI HIỆN TẠI</label>
                        <span className="inline-flex px-2.5 py-1 rounded-lg text-[10px] font-extrabold bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400">
                          {lang === 'VN' ? "Đã giao hàng - Chờ xác nhận" : "Delivered - Pending Approval"}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Column 2: Upload bằng chứng (5 Cols) */}
                <div className="lg:col-span-5 space-y-6">
                  <div className="p-6 rounded-[2rem] bg-white dark:bg-[#0c1017] border border-slate-100 dark:border-slate-800/60">
                    <h3 className="text-xs font-extrabold text-text-primary mb-1 tracking-wider uppercase">
                      {lang === 'VN' ? "Upload bằng chứng" : "Upload Evidence"}
                    </h3>
                    <p className="text-[10px] text-text-muted mb-4">
                      {lang === 'VN' ? "Vui lòng cung cấp bằng chứng để hỗ trợ tranh chấp của bạn." : "Please provide evidence to back up your dispute claim."}
                    </p>

                    {/* Drag and Drop box */}
                    <div 
                      onClick={handleAddRaiseFile}
                      className="border-2 border-dashed border-slate-200 dark:border-slate-800 hover:border-brand-cobalt dark:hover:border-brand-cobalt rounded-2xl p-6 text-center cursor-pointer transition-all bg-slate-50/50 dark:bg-slate-900/20 group"
                    >
                      <UploadCloud className="w-8 h-8 text-text-muted group-hover:text-brand-cobalt mx-auto mb-2 transition-colors" />
                      <p className="text-xs font-extrabold text-text-primary">
                        {lang === 'VN' ? "Kéo & thả file vào đây" : "Drag & drop files here"}
                      </p>
                      <button className="mt-2.5 px-4 py-1.5 rounded-xl bg-brand-cobalt text-white text-[10px] font-extrabold cursor-pointer shadow-sm hover:opacity-90">
                        {lang === 'VN' ? "Chọn file" : "Select File"}
                      </button>
                      <p className="text-[9px] text-text-muted mt-3">
                        Hỗ trợ: .zip, .rar, .png, .jpg, .jpeg, .mp4, .pdf (tối đa 100MB)
                      </p>
                    </div>

                    {/* Uploaded evidence list */}
                    <div className="mt-6 space-y-2">
                      <p className="text-[10px] font-extrabold text-text-muted block uppercase font-heading">
                        {lang === 'VN' ? "Danh sách bằng chứng đã upload" : "Uploaded Evidence Files"}
                      </p>
                      
                      <AnimatePresence>
                        {raiseFiles.map((f) => (
                          <motion.div 
                            key={f.id}
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, height: 0 }}
                            className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-100 dark:border-slate-800/40"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <FileText className="w-4 h-4 text-brand-cobalt shrink-0" />
                              <div className="truncate">
                                <p className="text-xs font-extrabold text-text-primary truncate">{f.name}</p>
                                <span className="text-[9px] text-text-muted">{f.size}</span>
                              </div>
                            </div>
                            <button 
                              onClick={() => handleRemoveRaiseFile(f.id)}
                              className="p-1.5 text-text-muted hover:text-red-500 rounded-lg transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </motion.div>
                        ))}
                      </AnimatePresence>
                    </div>
                  </div>
                </div>

                {/* Column 3: Lý do tranh chấp & Mô tả (4 Cols) */}
                <div className="lg:col-span-4 space-y-6">
                  <div className="p-6 rounded-[2rem] bg-white dark:bg-[#0c1017] border border-slate-100 dark:border-slate-800/60 space-y-4">
                    
                    {/* Reason Select dropdown */}
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-extrabold text-text-primary uppercase tracking-wider block">
                        {lang === 'VN' ? "Lý do tranh chấp" : "Reason for dispute"}
                      </label>
                      <div className="relative">
                        <select 
                          value={disputeReason}
                          onChange={(e) => setDisputeReason(e.target.value)}
                          className="w-full pl-3 pr-8 py-2 text-xs font-extrabold bg-bg-secondary border border-border-primary rounded-xl focus:outline-none focus:border-brand-cobalt appearance-none cursor-pointer"
                        >
                          <option value="Sản phẩm không đúng mô tả">{lang === 'VN' ? "Sản phẩm không đúng mô tả" : "Item not as described"}</option>
                          <option value="Không nhận được file bàn giao">{lang === 'VN' ? "Không nhận được file bàn giao" : "No file delivered"}</option>
                          <option value="Bị vi phạm bản quyền">{lang === 'VN' ? "Bị vi phạm bản quyền" : "Copyright violation"}</option>
                          <option value="Chất lượng kém, không đạt cam kết">{lang === 'VN' ? "Chất lượng kém, không đạt cam kết" : "Poor quality, below criteria"}</option>
                        </select>
                        <ChevronDown className="w-4 h-4 text-text-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      </div>
                    </div>

                    {/* Detailed description */}
                    <div className="space-y-1.5">
                      <div className="flex justify-between items-center">
                        <label className="text-[10px] font-extrabold text-text-primary uppercase tracking-wider">
                          {lang === 'VN' ? "Mô tả chi tiết" : "Detailed Description"}
                        </label>
                        <span className="text-[9px] text-text-muted font-mono">{disputeDescription.length}/1000</span>
                      </div>
                      <textarea
                        rows={4}
                        value={disputeDescription}
                        onChange={(e) => setDisputeDescription(e.target.value.slice(0, 1000))}
                        className="w-full p-3 text-xs font-bold bg-bg-secondary border border-border-primary rounded-xl focus:outline-none focus:border-brand-cobalt placeholder-slate-400 resize-none leading-relaxed"
                      />
                    </div>

                    {/* Post dispute note alert card */}
                    <div className="p-4 rounded-2xl bg-amber-50/50 dark:bg-amber-950/10 border border-amber-100 dark:border-amber-900/30 text-[10px] space-y-1.5">
                      <p className="font-extrabold text-amber-700 dark:text-amber-400">
                        {lang === 'VN' ? "Sau khi tạo tranh chấp" : "Post-dispute Procedure"}
                      </p>
                      <ul className="space-y-1 list-disc list-inside text-text-muted">
                        <li>Tranh chấp sẽ được gửi đến moderator</li>
                        <li>Bạn sẽ nhận được cập nhật qua email</li>
                        <li>Quá trình xử lý thường mất 1-3 ngày</li>
                      </ul>
                    </div>

                  </div>
                </div>

              </div>

              {/* Action Buttons Row */}
              <div className="px-8 py-5 bg-slate-50 dark:bg-slate-900/20 flex items-center justify-between">
                <button 
                  onClick={() => showToast(lang === 'VN' ? "Hành động quay lại" : "Back Action", "Quay lại màn hình danh sách Escrow", 'info')}
                  className="px-6 py-2.5 rounded-xl text-xs font-extrabold text-text-muted bg-white dark:bg-[#121824] border border-border-primary hover:text-text-primary cursor-pointer transition-colors"
                >
                  {lang === 'VN' ? "Quay lại" : "Back"}
                </button>

                <button 
                  onClick={handleRaiseDispute}
                  className="px-8 py-2.5 rounded-xl text-xs font-extrabold bg-brand-cobalt text-white cursor-pointer hover:opacity-90 transition-opacity flex items-center gap-2 shadow-sm"
                >
                  <Send className="w-3.5 h-3.5" />
                  {lang === 'VN' ? "Gửi tranh chấp" : "Raise Dispute"}
                </button>
              </div>

            </div>
          )}

          {/* FLOW 2: AI AUTO-ANALYZE DISPUTE (MODERATOR/ADMIN) */}
          {currentFlow === 'ai-analyze' && (
            <div className="bg-white dark:bg-[#0c1017] rounded-[2.5rem] border border-slate-100 dark:border-slate-800/80 shadow-[0_20px_40px_-15px_rgba(0,0,0,0.03)] overflow-hidden">
              {/* Internal Header mockup */}
              <div className="px-8 py-6 border-b border-slate-100 dark:border-slate-800/50 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-indigo-600 text-white flex items-center justify-center font-extrabold">
                    AI
                  </div>
                  <div>
                    <h1 className="text-xl font-extrabold text-text-primary tracking-tight font-heading">
                      AI Auto-Analyze Dispute
                    </h1>
                    <p className="text-[11px] text-text-muted">
                      {lang === 'VN' ? "AI đang phân tích tranh chấp và đưa ra khuyến nghị" : "AI is analyzing dispute evidence & suggesting resolution"}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="text-left md:text-right">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] text-text-muted font-mono uppercase">ID Dispute:</span>
                      <span className="text-xs font-extrabold text-text-primary">#DSP-2025-00045</span>
                    </div>
                    <span className="text-[9px] text-text-muted font-mono block mt-0.5">Tạo lúc: 20/05/2025 14:25</span>
                  </div>
                  
                  {isAiAnalyzing ? (
                    <span className="px-3 py-1.5 rounded-full text-[10px] font-extrabold bg-blue-50 text-blue-600 dark:bg-blue-950/40 dark:text-blue-400 flex items-center gap-1.5 animate-pulse">
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      {lang === 'VN' ? "Đang phân tích..." : "Analyzing..."}
                    </span>
                  ) : (
                    <span className="px-3 py-1.5 rounded-full text-[10px] font-extrabold bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-400">
                      {disputes[0].status === 'Đã giải quyết (Auto)' ? (lang === 'VN' ? "Đã giải quyết (Auto)" : "Auto Resolved") : (lang === 'VN' ? "Đang phân tích" : "Analyzing")}
                    </span>
                  )}
                </div>
              </div>

              {/* Split layout: 3 Columns as requested in Mockup */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 p-8 border-b border-slate-100 dark:border-slate-800/50">
                
                {/* Column 1: Thông tin tranh chấp */}
                <div className="lg:col-span-3 space-y-6">
                  <div className="p-5 rounded-[2rem] bg-slate-50 dark:bg-slate-900/40 border border-slate-100 dark:border-slate-800/40 space-y-4">
                    <h3 className="text-xs font-extrabold text-text-primary tracking-wider uppercase">
                      {lang === 'VN' ? "Thông tin tranh chấp" : "Dispute Details"}
                    </h3>

                    <div>
                      <label className="text-[10px] text-text-muted block uppercase font-mono">ID ESCROW</label>
                      <p className="text-xs font-extrabold text-text-primary mt-0.5">#ESC-2025-000123</p>
                    </div>

                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800/40">
                      <label className="text-[10px] text-text-muted block uppercase font-mono mb-1.5">ASSET</label>
                      <div className="flex items-center gap-3 bg-white dark:bg-slate-900 p-2.5 rounded-xl border border-slate-100 dark:border-slate-800/60">
                        <div className="w-10 h-10 rounded-lg bg-indigo-600/10 text-indigo-500 flex items-center justify-center">
                          <Music className="w-5 h-5" />
                        </div>
                        <div>
                          <p className="text-xs font-extrabold text-text-primary">Lo-Fi Chill Beat #32</p>
                          <span className="px-2 py-0.5 rounded-full text-[9px] font-extrabold bg-indigo-50 text-indigo-600 dark:bg-indigo-950/40 dark:text-indigo-400">
                            Music
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800/40">
                      <label className="text-[10px] text-text-muted block uppercase font-mono">BUYER</label>
                      <div className="flex items-center gap-2 mt-1">
                        <div className="w-6 h-6 rounded-full bg-slate-200 text-slate-800 font-bold text-[10px] flex items-center justify-center">
                          MA
                        </div>
                        <span className="text-xs font-extrabold text-text-primary">Minh Anh</span>
                        <span className="text-blue-500 text-xs">✓</span>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800/40">
                      <label className="text-[10px] text-text-muted block uppercase font-mono">SELLER</label>
                      <div className="flex items-center gap-2 mt-1">
                        <div className="w-6 h-6 rounded-full bg-slate-200 text-slate-800 font-bold text-[10px] flex items-center justify-center">
                          NH
                        </div>
                        <span className="text-xs font-extrabold text-text-primary">Nguyễn Hoàng</span>
                        <span className="text-emerald-500 text-xs">✓</span>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800/40">
                      <label className="text-[10px] text-text-muted block uppercase font-mono">SỐ TIỀN</label>
                      <p className="text-sm font-extrabold text-brand-cobalt mt-0.5">0.45 ETH</p>
                      <span className="text-[10px] text-text-muted block">~ $860</span>
                    </div>

                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800/40">
                      <label className="text-[10px] text-text-muted block uppercase font-mono">NGÀY TẠO TRANH CHẤP</label>
                      <p className="text-xs font-extrabold text-text-primary mt-0.5">20/05/2025 14:25</p>
                    </div>
                  </div>
                </div>

                {/* Column 2: Tiến trình AI Phân tích */}
                <div className="lg:col-span-5 space-y-6">
                  <div className="p-6 rounded-[2rem] bg-white dark:bg-[#0c1017] border border-slate-100 dark:border-slate-800/60 space-y-6">
                    <h3 className="text-xs font-extrabold text-text-primary tracking-wider uppercase">
                      {lang === 'VN' ? "Tiến trình AI phân tích" : "AI Analysis Progress"}
                    </h3>

                    {/* Timeline steps */}
                    <div className="space-y-4">
                      {[
                        { step: 0, label: lang === 'VN' ? "Thu thập dữ liệu" : "Data Gathering", statusText: lang === 'VN' ? "Hoàn tất" : "Completed" },
                        { step: 1, label: lang === 'VN' ? "Phân tích bằng chứng" : "Evidence Analysis", statusText: lang === 'VN' ? "Đang xử lý..." : "Analyzing..." },
                        { step: 2, label: lang === 'VN' ? "Đánh giá & so sánh" : "Evaluation & Comparison", statusText: lang === 'VN' ? "Đang chờ" : "Pending" },
                        { step: 3, label: lang === 'VN' ? "Đưa ra khuyến nghị" : "Resolution Recommendation", statusText: lang === 'VN' ? "Đang chờ" : "Pending" }
                      ].map((item) => {
                        const isDone = aiAnalysisStep > item.step || disputes[0].status === 'Đã giải quyết (Auto)' || disputes[0].status === 'Đã giải quyết (Admin)';
                        const isActive = aiAnalysisStep === item.step && isAiAnalyzing;
                        return (
                          <div key={item.step} className="flex items-start gap-3">
                            <div className={`mt-0.5 w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${
                              isDone 
                                ? 'bg-emerald-500 text-white' 
                                : isActive 
                                  ? 'bg-blue-600 text-white animate-spin' 
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
                            }`}>
                              {isDone ? <Check className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
                            </div>
                            <div className="flex-1">
                              <p className={`text-xs font-extrabold ${isDone ? 'text-text-primary' : isActive ? 'text-blue-600' : 'text-text-muted'}`}>
                                {item.label}
                              </p>
                              {isActive && (
                                <span className="text-[10px] text-blue-500 font-bold block mt-0.5">
                                  {lang === 'VN' ? "AI đang phân tích..." : "Analyzing proof documents..."}
                                </span>
                              )}
                              {!isActive && !isDone && (
                                <span className="text-[9px] text-text-muted block mt-0.5">
                                  {lang === 'VN' ? "Chờ phân tích" : "Awaiting step"}
                                </span>
                              )}
                              {isDone && (
                                <span className="text-[9px] text-emerald-500 font-bold block mt-0.5">
                                  {lang === 'VN' ? "Hoàn thành" : "Done"}
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Dynamic Status Display Card */}
                    <div className="p-4 rounded-2xl bg-blue-50/50 dark:bg-blue-950/10 border border-blue-100 dark:border-blue-900/30 text-[11px] space-y-2">
                      <p className="font-extrabold text-blue-700 dark:text-blue-400">
                        {lang === 'VN' ? "AI đang phân tích..." : "AI Engine Analyzing..."}
                      </p>
                      <p className="text-text-muted leading-relaxed text-[10px]">
                        {lang === 'VN' 
                          ? "AI của chúng tôi đang phân tích tài liệu bằng chứng đã upload, lịch sử giao dịch và hành vi của cả hai bên." 
                          : "Our neural evaluator is analyzing upload evidence, contract event timelines, chat transcripts & seller transaction history."}
                      </p>
                      
                      {/* Percent progress bar */}
                      <div className="pt-2">
                        <div className="flex justify-between items-center mb-1 text-[9px] font-bold text-blue-600 font-mono">
                          <span>PROGRESS</span>
                          <span>{isAiAnalyzing ? `${aiProgress}%` : disputes[0].status === 'Đã giải quyết (Auto)' ? '100%' : '65%'}</span>
                        </div>
                        <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                          <motion.div 
                            className="h-full bg-blue-600 rounded-full"
                            style={{ width: isAiAnalyzing ? `${aiProgress}%` : disputes[0].status === 'Đã giải quyết (Auto)' ? '100%' : '65%' }}
                            transition={{ duration: 0.1 }}
                          />
                        </div>
                      </div>
                    </div>

                    {/* Developer trigger button */}
                    <div className="pt-2">
                      <button 
                        onClick={() => {
                          setIsAiAnalyzing(true);
                          setAiProgress(0);
                          setAiAnalysisStep(0);
                          showToast("Simulation Engine", "AI analysis kicked off manually", "info");
                        }}
                        disabled={isAiAnalyzing}
                        className="w-full py-2 rounded-xl text-[10px] font-extrabold bg-indigo-50 hover:bg-indigo-100 text-indigo-600 dark:bg-indigo-950/40 dark:text-indigo-400 cursor-pointer disabled:opacity-50 transition-colors"
                      >
                        {lang === 'VN' ? "⚡ Khởi chạy lại phân tích AI" : "⚡ Trigger AI Analysis Simulator"}
                      </button>
                    </div>

                  </div>
                </div>

                {/* Column 3: Kết quả phân tích (AI) */}
                <div className="lg:col-span-4 space-y-6">
                  <div className="p-6 rounded-[2rem] bg-white dark:bg-[#0c1017] border border-slate-100 dark:border-slate-800/60 space-y-6">
                    <h3 className="text-xs font-extrabold text-text-primary tracking-wider uppercase">
                      {lang === 'VN' ? "Kết quả phân tích (AI)" : "AI Analysis Results"}
                    </h3>

                    {/* Circular Score Visual (Replicating the 92% circle in mockup) */}
                    <div className="flex items-center gap-5">
                      <div className="relative w-20 h-20 shrink-0 flex items-center justify-center">
                        <svg className="w-full h-full transform -rotate-90" viewBox="0 0 36 36">
                          <path
                            className="text-slate-100 dark:text-slate-800"
                            strokeWidth="3.5"
                            stroke="currentColor"
                            fill="none"
                            d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                          />
                          <motion.path
                            className="text-indigo-600"
                            strokeWidth="3.5"
                            strokeDasharray="92, 100"
                            strokeLinecap="round"
                            stroke="currentColor"
                            fill="none"
                            d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                          />
                        </svg>
                        <div className="absolute font-extrabold text-lg text-text-primary">92%</div>
                      </div>

                      <div>
                        <p className="text-xs font-extrabold text-text-primary">
                          {lang === 'VN' ? "Độ tin cậy" : "Confidence Score"}
                        </p>
                        <span className="text-[10px] text-indigo-500 font-bold block">
                          (High Confidence)
                        </span>
                      </div>
                    </div>

                    {/* AI Recommendation banner */}
                    <div className="space-y-2">
                      <p className="text-[10px] font-extrabold text-text-muted uppercase tracking-wider block">
                        {lang === 'VN' ? "Khuyến nghị của AI" : "AI Recommendation"}
                      </p>
                      
                      <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-100 dark:border-emerald-900/30 text-[11px] font-extrabold text-emerald-700 dark:text-emerald-400 flex items-start gap-2">
                        <Check className="w-4 h-4 shrink-0 mt-0.5" />
                        <div>
                          <span>{lang === 'VN' ? "Nghiêng về Buyer" : "Favor Buyer"}</span>
                          <p className="text-[9px] font-normal text-text-muted mt-0.5">
                            {lang === 'VN' ? "Bằng chứng cho thấy sản phẩm không đúng mô tả." : "Uploaded media shows severe quality drops & missing items."}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Lý do chính list */}
                    <div className="space-y-2">
                      <p className="text-[10px] font-extrabold text-text-muted uppercase tracking-wider block">
                        {lang === 'VN' ? "Lý do chính" : "Primary Finding Factors"}
                      </p>
                      
                      <div className="space-y-2 text-[10px]">
                        {[
                          { text: lang === 'VN' ? "File thiếu thành phần như mô tả" : "File lacks core assets described", pct: '90%' },
                          { text: lang === 'VN' ? "Chất lượng không đạt cam kết" : "Quality underperforms commitment", pct: '88%' },
                          { text: lang === 'VN' ? "Lịch sử seller có 2 tranh chấp tương tự" : "Seller history includes similar disputes", pct: '75%' }
                        ].map((item, idx) => (
                          <div key={idx} className="flex items-center justify-between text-text-primary">
                            <div className="flex items-center gap-2">
                              <span className="text-emerald-500">✓</span>
                              <span className="font-bold">{item.text}</span>
                            </div>
                            <span className="font-mono text-text-muted">{item.pct}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Highlights auto-resolve policy */}
                    <div className="p-4 rounded-xl bg-indigo-50/50 dark:bg-indigo-950/10 border border-indigo-100 dark:border-indigo-900/30 text-[10px] flex items-center gap-2 text-indigo-700 dark:text-indigo-400">
                      <Sparkles className="w-4 h-4 shrink-0" />
                      <span className="font-extrabold">
                        AI sẽ tự động giải quyết vì độ tin cậy &gt;= 85%
                      </span>
                    </div>

                  </div>
                </div>

              </div>

              {/* Bottom auto-resolve summary box from mockup */}
              <div className="p-6 bg-indigo-50/30 dark:bg-indigo-950/5 flex items-start gap-4">
                <div className="p-2.5 rounded-xl bg-indigo-100 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-400 shrink-0">
                  <Brain className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-xs font-extrabold text-indigo-900 dark:text-indigo-400">
                    {lang === 'VN' ? "AI sẽ tự động giải quyết tranh chấp này vì độ tin cậy >= 85%" : "Auto-Resolve Protocol Initiated (Confidence Score >= 85%)"}
                  </h4>
                  <p className="text-[10px] text-text-muted mt-1 leading-relaxed">
                    {lang === 'VN' 
                      ? "Kết quả sẽ được thực thi trên smart contract và thông báo cho các bên liên quan. Token/Quỹ trong Escrow sẽ được hoàn trả trực tiếp vào ví của Buyer."
                      : "The decision will trigger the autoResolveDispute() function on the smart contract, automatically routing the deposited funds back to the Buyer's registered wallet address."}
                  </p>
                </div>
              </div>

            </div>
          )}

          {/* FLOW 3: ADMIN RESOLVE DISPUTE */}
          {currentFlow === 'admin-resolve' && (
            <div className="bg-white dark:bg-[#0c1017] rounded-[2.5rem] border border-slate-100 dark:border-slate-800/80 shadow-[0_20px_40px_-15px_rgba(0,0,0,0.03)] overflow-hidden">
              {/* Internal Header mockup */}
              <div className="px-8 py-6 border-b border-slate-100 dark:border-slate-800/50 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-purple-600 text-white flex items-center justify-center font-extrabold">
                    AD
                  </div>
                  <div>
                    <h1 className="text-xl font-extrabold text-text-primary tracking-tight font-heading">
                      Admin Resolve Dispute
                    </h1>
                    <p className="text-[11px] text-text-muted">
                      {lang === 'VN' ? "Xem xét và giải quyết tranh chấp" : "Manually review escrow dispute and dispatch resolution"}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="text-left md:text-right">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] text-text-muted font-mono uppercase">ID Dispute:</span>
                      <span className="text-xs font-extrabold text-text-primary">#DSP-2025-00045</span>
                    </div>
                    <span className="text-[9px] text-text-muted font-mono block mt-0.5">Tạo lúc: 20/05/2025 14:25</span>
                  </div>
                  
                  <span className="px-3 py-1.5 rounded-full text-[10px] font-extrabold bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-400">
                    {resolvedStatus ? (lang === 'VN' ? `Đã xử lý (Nghiêng về ${resolvedStatus})` : `Resolved (Favor ${resolvedStatus})`) : (lang === 'VN' ? "Chờ xử lý" : "Pending Action")}
                  </span>
                </div>
              </div>

              {/* Tabs sub-navigation as requested in mockup */}
              <div className="px-8 border-b border-slate-100 dark:border-slate-800/50 bg-slate-50/50 dark:bg-slate-900/10 flex gap-4 overflow-x-auto">
                {[
                  { id: 'overview', label: lang === 'VN' ? "Tổng quan" : "Overview" },
                  { id: 'evidence', label: lang === 'VN' ? "Bằng chứng" : "Evidence" },
                  { id: 'tx-history', label: lang === 'VN' ? "Lịch sử giao dịch" : "Tx History" },
                  { id: 'notes', label: lang === 'VN' ? "Ghi chú" : "Internal Notes" }
                ].map((subTab, idx) => (
                  <button
                    key={subTab.id}
                    className={`px-4 py-3 text-xs font-extrabold border-b-2 transition-all cursor-pointer whitespace-nowrap ${
                      idx === 0 
                        ? 'border-brand-cobalt text-brand-cobalt' 
                        : 'border-transparent text-text-muted hover:text-text-primary'
                    }`}
                  >
                    {subTab.label}
                  </button>
                ))}
              </div>

              {/* Split layout: 3 Columns from mockup */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 p-8 border-b border-slate-100 dark:border-slate-800/50">
                
                {/* Column 1: Thông tin tranh chấp (similar to flow 2) */}
                <div className="lg:col-span-3 space-y-6">
                  <div className="p-5 rounded-[2rem] bg-slate-50 dark:bg-slate-900/40 border border-slate-100 dark:border-slate-800/40 space-y-4">
                    <h3 className="text-xs font-extrabold text-text-primary tracking-wider uppercase">
                      {lang === 'VN' ? "Thông tin tranh chấp" : "Dispute Details"}
                    </h3>

                    <div>
                      <label className="text-[10px] text-text-muted block uppercase font-mono">ID ESCROW</label>
                      <p className="text-xs font-extrabold text-text-primary mt-0.5">#ESC-2025-000123</p>
                    </div>

                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800/40">
                      <label className="text-[10px] text-text-muted block uppercase font-mono mb-1.5">ASSET</label>
                      <div className="flex items-center gap-3 bg-white dark:bg-slate-900 p-2.5 rounded-xl border border-slate-100 dark:border-slate-800/60">
                        <div className="w-10 h-10 rounded-lg bg-indigo-600/10 text-indigo-500 flex items-center justify-center">
                          <Music className="w-5 h-5" />
                        </div>
                        <div>
                          <p className="text-xs font-extrabold text-text-primary">Lo-Fi Chill Beat #32</p>
                          <span className="px-2 py-0.5 rounded-full text-[9px] font-extrabold bg-indigo-50 text-indigo-600 dark:bg-indigo-950/40 dark:text-indigo-400">
                            Music
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800/40">
                      <label className="text-[10px] text-text-muted block uppercase font-mono">BUYER</label>
                      <div className="flex items-center gap-2 mt-1">
                        <div className="w-6 h-6 rounded-full bg-slate-200 text-slate-800 font-bold text-[10px] flex items-center justify-center">
                          MA
                        </div>
                        <span className="text-xs font-extrabold text-text-primary">Minh Anh</span>
                        <span className="text-blue-500 text-xs">✓</span>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800/40">
                      <label className="text-[10px] text-text-muted block uppercase font-mono">SELLER</label>
                      <div className="flex items-center gap-2 mt-1">
                        <div className="w-6 h-6 rounded-full bg-slate-200 text-slate-800 font-bold text-[10px] flex items-center justify-center">
                          NH
                        </div>
                        <span className="text-xs font-extrabold text-text-primary">Nguyễn Hoàng</span>
                        <span className="text-emerald-500 text-xs">✓</span>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800/40">
                      <label className="text-[10px] text-text-muted block uppercase font-mono">SỐ TIỀN</label>
                      <p className="text-sm font-extrabold text-brand-cobalt mt-0.5">0.45 ETH</p>
                    </div>

                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800/40">
                      <label className="text-[10px] text-text-muted block uppercase font-mono">TRẠNG THÁI</label>
                      <span className="inline-flex px-2 py-0.5 rounded-md text-[9px] font-extrabold bg-amber-50 text-amber-600 dark:bg-amber-950/30 dark:text-amber-400">
                        Chờ xử lý
                      </span>
                    </div>
                  </div>
                </div>

                {/* Column 2: AI Recommendation & Warning details */}
                <div className="lg:col-span-5 space-y-6">
                  <div className="p-6 rounded-[2rem] bg-white dark:bg-[#0c1017] border border-slate-100 dark:border-slate-800/60 space-y-5">
                    
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-extrabold text-text-primary tracking-wider uppercase">
                        AI Recommendation
                      </h3>
                      
                      <div className="flex items-center gap-1">
                        <span className="text-[10px] text-text-muted font-mono">Độ tin cậy:</span>
                        <span className="px-2 py-0.5 rounded-md text-[9px] font-extrabold bg-emerald-50 text-emerald-600 dark:bg-emerald-950/30 dark:text-emerald-400">
                          92% (High)
                        </span>
                      </div>
                    </div>

                    {/* Recommendation Badge Banner */}
                    <div className="p-4 rounded-xl bg-emerald-50/50 dark:bg-emerald-950/10 border border-emerald-100 dark:border-emerald-900/30">
                      <div className="flex items-center gap-2 text-xs font-extrabold text-emerald-700 dark:text-emerald-400">
                        <Brain className="w-4 h-4" />
                        <span>Khuyến nghị của AI: Nghiêng về Buyer</span>
                      </div>
                    </div>

                    {/* AI Reasoning Points */}
                    <div className="space-y-2 text-[10px]">
                      <p className="font-extrabold text-text-muted uppercase tracking-wider block">Lý do chính</p>
                      
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-text-primary">
                          <span className="flex items-center gap-2">
                            <span className="text-emerald-500">✓</span>
                            <span>File thiếu thành phần như mô tả</span>
                          </span>
                          <span className="font-mono text-text-muted">90%</span>
                        </div>
                        <div className="flex items-center justify-between text-text-primary">
                          <span className="flex items-center gap-2">
                            <span className="text-emerald-500">✓</span>
                            <span>Chất lượng không đạt cam kết</span>
                          </span>
                          <span className="font-mono text-text-muted">88%</span>
                        </div>
                        <div className="flex items-center justify-between text-text-primary">
                          <span className="flex items-center gap-2">
                            <span className="text-emerald-500">✓</span>
                            <span>Lịch sử seller có 2 tranh chấp tương tự</span>
                          </span>
                          <span className="font-mono text-text-muted">75%</span>
                        </div>
                      </div>
                    </div>

                    {/* Tóm tắt AI text */}
                    <div className="pt-3 border-t border-slate-100 dark:border-slate-800/40 text-[10px] space-y-1">
                      <p className="font-extrabold text-text-muted uppercase tracking-wider block">Tóm tắt AI</p>
                      <p className="text-text-primary leading-relaxed">
                        Dựa trên phân tích bằng chứng và lịch sử, AI khuyến nghị nghiêng về phía Buyer. Người bán không cung cấp đầy đủ file như mô tả ban đầu.
                      </p>
                    </div>

                    {/* Warning text */}
                    <div className="p-4 rounded-xl bg-amber-50/40 dark:bg-amber-950/10 border border-amber-100/60 dark:border-amber-900/30 text-[10px] space-y-1">
                      <p className="font-extrabold text-amber-700 dark:text-amber-400">Lưu ý quan trọng</p>
                      <p className="text-text-muted">
                        Quyết định của bạn sẽ được thực thi trên smart contract và không thể hoàn tác.
                      </p>
                    </div>

                  </div>
                </div>

                {/* Column 3: Hành động của Admin */}
                <div className="lg:col-span-4 space-y-6">
                  <div className="p-6 rounded-[2rem] bg-white dark:bg-[#0c1017] border border-slate-100 dark:border-slate-800/60 space-y-5">
                    <h3 className="text-xs font-extrabold text-text-primary tracking-wider uppercase">
                      Hành động của Admin
                    </h3>

                    {/* Decision Button Cards */}
                    <div className="space-y-3">
                      <label className="text-[10px] font-extrabold text-text-muted uppercase block tracking-wider">Quyết định</label>
                      
                      <button 
                        onClick={() => handleAdminResolve('Buyer')}
                        className="w-full text-left p-4 rounded-xl bg-emerald-50 hover:bg-emerald-100/80 dark:bg-emerald-950/10 dark:hover:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/30 cursor-pointer transition-all group"
                      >
                        <p className="text-xs font-extrabold text-emerald-700 dark:text-emerald-400">Nghiêng về Buyer</p>
                        <span className="text-[9px] text-text-muted block mt-0.5">Hoàn tiền cho buyer</span>
                      </button>

                      <button 
                        onClick={() => handleAdminResolve('Seller')}
                        className="w-full text-left p-4 rounded-xl bg-red-50 hover:bg-red-100/80 dark:bg-red-950/10 dark:hover:bg-red-950/20 border border-red-200 dark:border-red-900/30 cursor-pointer transition-all group"
                      >
                        <p className="text-xs font-extrabold text-red-700 dark:text-red-400">Nghiêng về Seller</p>
                        <span className="text-[9px] text-text-muted block mt-0.5">Gửi tiền cho seller</span>
                      </button>
                    </div>

                    {/* Notes field */}
                    <div className="space-y-1.5">
                      <div className="flex justify-between items-center text-[10px]">
                        <span className="font-extrabold text-text-muted uppercase tracking-wider">Ghi chú (không bắt buộc)</span>
                        <span className="font-mono text-text-muted">{adminNotes.length}/500</span>
                      </div>
                      <textarea
                        rows={3}
                        value={adminNotes}
                        onChange={(e) => setAdminNotes(e.target.value.slice(0, 500))}
                        placeholder="Nhập ghi chú về quyết định..."
                        className="w-full p-3 text-xs font-bold bg-bg-secondary border border-border-primary rounded-xl focus:outline-none focus:border-brand-cobalt placeholder-slate-400 resize-none"
                      />
                    </div>

                    {/* Confirm action button */}
                    <button 
                      onClick={() => handleAdminResolve('Buyer')}
                      className="w-full py-2.5 rounded-xl text-xs font-extrabold bg-brand-cobalt hover:opacity-90 text-white cursor-pointer shadow-sm transition-opacity"
                    >
                      Xác nhận &amp; Giải quyết
                    </button>

                  </div>
                </div>

              </div>

            </div>
          )}

          {/* FLOW 4: REPORT VI PHẠM BẢN QUYỀN */}
          {currentFlow === 'report-violation' && (
            <div className="bg-white dark:bg-[#0c1017] rounded-[2.5rem] border border-slate-100 dark:border-slate-800/80 shadow-[0_20px_40px_-15px_rgba(0,0,0,0.03)] overflow-hidden">
              {/* Internal Header mockup */}
              <div className="px-8 py-6 border-b border-slate-100 dark:border-slate-800/50 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-red-600 text-white flex items-center justify-center font-extrabold">
                    RP
                  </div>
                  <div>
                    <h1 className="text-xl font-extrabold text-text-primary tracking-tight font-heading">
                      Report Vi phạm Bản quyền
                    </h1>
                    <p className="text-[11px] text-text-muted">
                      Báo cáo vi phạm bản quyền của asset
                    </p>
                  </div>
                </div>
                <div className="text-right text-[10px] font-mono text-text-muted uppercase">
                  GENERAL ROLE • FREEZE PROTOCOL
                </div>
              </div>

              {/* Steps row matching mockup (1. Chọn asset, 2. Upload bằng chứng, 3. Xác nhận) */}
              <div className="max-w-md mx-auto px-8 pt-8 pb-4">
                <div className="flex items-center justify-between relative">
                  <div className="absolute left-0 right-0 top-1/2 -translate-y-1/2 h-[2px] bg-slate-100 dark:bg-slate-800/60 z-0"></div>
                  
                  {[
                    { step: 1, label: "Chọn asset" },
                    { step: 2, label: "Upload bằng chứng" },
                    { step: 3, label: "Xác nhận" }
                  ].map((s) => {
                    const isPassed = s.step < reportStep;
                    const isActive = s.step === reportStep;
                    return (
                      <div key={s.step} className="flex flex-col items-center z-10">
                        <div className={`w-8 h-8 rounded-full flex items-center justify-center font-extrabold text-xs transition-all ${
                          isPassed 
                            ? 'bg-emerald-500 text-white' 
                            : isActive 
                              ? 'bg-brand-cobalt text-white ring-4 ring-brand-cobalt/20' 
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
                        }`}>
                          {isPassed ? <Check className="w-4 h-4" /> : s.step}
                        </div>
                        <span className={`text-[10px] mt-1.5 font-bold ${isActive ? 'text-brand-cobalt' : 'text-text-muted'}`}>
                          {s.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Three Column Split Layout from Mockup */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 p-8 border-b border-slate-100 dark:border-slate-800/50">
                
                {/* Column 1: Thông tin asset bị báo cáo */}
                <div className="lg:col-span-3 space-y-6">
                  <div className="p-5 rounded-[2rem] bg-slate-50 dark:bg-slate-900/40 border border-slate-100 dark:border-slate-800/40">
                    <h3 className="text-xs font-extrabold text-text-primary mb-4 tracking-wider uppercase">
                      Thông tin asset bị báo cáo
                    </h3>

                    {/* Mock NFT UI Kit Preview matching mockup */}
                    <div className="space-y-4">
                      
                      <div className="space-y-2">
                        {/* Cover Image mock card */}
                        <div className="relative rounded-2xl overflow-hidden aspect-video bg-gradient-to-br from-indigo-900 to-purple-950 p-4 border border-white/5 flex flex-col justify-between">
                          <div className="flex justify-between items-start">
                            <span className="px-2 py-0.5 rounded bg-white/20 text-white text-[8px] font-extrabold uppercase">Design</span>
                            <span className="text-white text-[8px] font-mono">AST-2025</span>
                          </div>
                          
                          {/* Simulated mini dashboard lines */}
                          <div className="space-y-1.5 opacity-60">
                            <div className="h-1 w-12 bg-white/40 rounded"></div>
                            <div className="h-1.5 w-full bg-white/30 rounded"></div>
                            <div className="h-1 w-16 bg-white/40 rounded"></div>
                          </div>

                          {/* Freezed Badge overlay if status is Frozen */}
                          {reportedAssets[0].status === 'Frozen' && (
                            <motion.div 
                              initial={{ opacity: 0, scale: 0.8 }}
                              animate={{ opacity: 1, scale: 1 }}
                              className="absolute inset-0 bg-red-950/90 backdrop-blur-xs flex flex-col items-center justify-center text-center p-3"
                            >
                              <Lock className="w-8 h-8 text-red-500 mb-1 animate-bounce" />
                              <span className="text-[10px] font-extrabold text-red-400 tracking-wider uppercase">FREEZED</span>
                              <span className="text-[8px] text-red-300">On-Chain Asset Blocked</span>
                            </motion.div>
                          )}
                        </div>

                        <div>
                          <p className="text-xs font-extrabold text-text-primary">DeFi Dashboard UI Kit</p>
                          <span className="text-[9px] text-text-muted">Design category</span>
                        </div>
                      </div>

                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800/40">
                        <label className="text-[10px] text-text-muted block uppercase font-mono">Seller</label>
                        <div className="flex items-center gap-2 mt-1">
                          <div className="w-5 h-5 rounded-full bg-indigo-100 text-indigo-800 font-bold text-[9px] flex items-center justify-center">
                            TV
                          </div>
                          <span className="text-xs font-extrabold text-text-primary">Trần Văn Nam</span>
                          <span className="text-indigo-500 text-xs">✓</span>
                        </div>
                      </div>

                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800/40">
                        <label className="text-[10px] text-text-muted block uppercase font-mono">ID ASSET</label>
                        <p className="text-xs font-extrabold text-text-primary mt-0.5">#AST-2025-000456</p>
                      </div>

                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800/40">
                        <label className="text-[10px] text-text-muted block uppercase font-mono">BLOCKCHAIN STATUS</label>
                        <div className="mt-1">
                          {reportedAssets[0].status === 'Frozen' ? (
                            <span className="px-2.5 py-1 rounded-lg text-[9px] font-extrabold bg-red-50 text-red-600 dark:bg-red-950/40 dark:text-red-400 flex items-center gap-1 w-fit">
                              <FolderLock className="w-3.5 h-3.5" />
                              FROZEN (TẠM KHÓA)
                            </span>
                          ) : (
                            <span className="px-2.5 py-1 rounded-lg text-[9px] font-extrabold bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400 flex items-center gap-1 w-fit">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              ACTIVE
                            </span>
                          )}
                        </div>
                      </div>

                    </div>
                  </div>
                </div>

                {/* Column 2: Upload bằng chứng & Link */}
                <div className="lg:col-span-5 space-y-6">
                  <div className="p-6 rounded-[2rem] bg-white dark:bg-[#0c1017] border border-slate-100 dark:border-slate-800/60 space-y-5">
                    
                    <div>
                      <h3 className="text-xs font-extrabold text-text-primary mb-1 tracking-wider uppercase">
                        Upload bằng chứng
                      </h3>
                      <p className="text-[10px] text-text-muted">
                        Vui lòng cung cấp tài liệu so sánh, chứng minh quyền sở hữu ban đầu.
                      </p>
                    </div>

                    {/* Drag drop mockup file */}
                    <div 
                      onClick={handleAddReportFile}
                      className="border-2 border-dashed border-slate-200 dark:border-slate-800 hover:border-brand-cobalt dark:hover:border-brand-cobalt rounded-2xl p-5 text-center cursor-pointer transition-all bg-slate-50/50 dark:bg-slate-900/20 group"
                    >
                      <UploadCloud className="w-7 h-7 text-text-muted group-hover:text-brand-cobalt mx-auto mb-1.5 transition-colors" />
                      <p className="text-xs font-extrabold text-text-primary">Kéo &amp; thả file vào đây</p>
                      <button className="mt-2 px-3 py-1.5 rounded-xl bg-brand-cobalt text-white text-[9px] font-extrabold cursor-pointer shadow-sm">
                        Chọn file
                      </button>
                      <p className="text-[9px] text-text-muted mt-2">
                        Hỗ trợ: .zip, .rar, .png, .jpg, .jpeg, .mp4, .pdf (tối đa 100MB)
                      </p>
                    </div>

                    {/* Link proof input block */}
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-extrabold text-text-primary uppercase tracking-wider block">
                        Hoặc thêm link bằng chứng
                      </label>
                      <div className="relative">
                        <input
                          type="text"
                          value={violationProofUrl}
                          onChange={(e) => setViolationProofUrl(e.target.value)}
                          className="w-full pl-3 pr-8 py-2 text-xs font-extrabold bg-bg-secondary border border-border-primary rounded-xl focus:outline-none focus:border-brand-cobalt"
                          placeholder="https://example.com/proof"
                        />
                        <ExternalLink className="w-3.5 h-3.5 text-text-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      </div>
                    </div>

                    {/* File list */}
                    <div className="space-y-2">
                      <p className="text-[10px] font-extrabold text-text-muted uppercase tracking-wider block">Danh sách bằng chứng đã upload</p>
                      
                      <div className="space-y-2">
                        {reportFiles.map((f) => (
                          <div 
                            key={f.id}
                            className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-100 dark:border-slate-800/40"
                          >
                            <div className="flex items-center gap-2 truncate">
                              <ImageIcon className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                              <div className="truncate">
                                <p className="text-xs font-extrabold text-text-primary truncate">{f.name}</p>
                                <span className="text-[9px] text-text-muted font-mono">{f.size}</span>
                              </div>
                            </div>
                            
                            <button 
                              onClick={() => handleRemoveReportFile(f.id)}
                              className="p-1 text-text-muted hover:text-red-500 rounded-lg transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>

                  </div>
                </div>

                {/* Column 3: Thông tin báo cáo details & guidelines */}
                <div className="lg:col-span-4 space-y-6">
                  <div className="p-6 rounded-[2rem] bg-white dark:bg-[#0c1017] border border-slate-100 dark:border-slate-800/60 space-y-4">
                    
                    {/* Violation type dropdown */}
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-extrabold text-text-primary uppercase block tracking-wider">
                        Loại vi phạm
                      </label>
                      <div className="relative">
                        <select 
                          value={violationType}
                          onChange={(e) => setViolationType(e.target.value)}
                          className="w-full pl-3 pr-8 py-2 text-xs font-extrabold bg-bg-secondary border border-border-primary rounded-xl focus:outline-none focus:border-brand-cobalt appearance-none cursor-pointer"
                        >
                          <option value="Sao chép nội dung">Sao chép nội dung</option>
                          <option value="Mạo danh thương hiệu">Mạo danh thương hiệu</option>
                          <option value="Sử dụng hình ảnh trái phép">Sử dụng hình ảnh trái phép</option>
                          <option value="Rò rỉ mã nguồn bảo mật">Rò rỉ mã nguồn bảo mật</option>
                        </select>
                        <ChevronDown className="w-4 h-4 text-text-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      </div>
                    </div>

                    {/* Detailed violation description */}
                    <div className="space-y-1.5">
                      <div className="flex justify-between items-center text-[10px]">
                        <span className="font-extrabold text-text-muted uppercase tracking-wider">Mô tả chi tiết</span>
                        <span className="font-mono text-text-muted">{violationDescription.length}/1000</span>
                      </div>
                      <textarea
                        rows={4}
                        value={violationDescription}
                        onChange={(e) => setViolationDescription(e.target.value.slice(0, 1000))}
                        className="w-full p-3 text-xs font-bold bg-bg-secondary border border-border-primary rounded-xl focus:outline-none focus:border-brand-cobalt resize-none leading-relaxed"
                      />
                    </div>

                    {/* Alert bullet list */}
                    <div className="p-4 rounded-xl bg-indigo-50/50 dark:bg-indigo-950/10 border border-indigo-100 dark:border-indigo-900/30 text-[10px] space-y-2">
                      <p className="font-extrabold text-indigo-700 dark:text-indigo-400"> Sau khi gửi báo cáo</p>
                      <ul className="space-y-1 text-text-muted list-disc list-inside">
                        <li>Báo cáo sẽ được gửi đến admin</li>
                        <li className="font-bold text-red-600 dark:text-red-400">Asset sẽ bị tạm khóa trong quá trình xét duyệt</li>
                        <li>Bạn sẽ nhận được cập nhật qua email</li>
                      </ul>
                    </div>

                  </div>
                </div>

              </div>

              {/* Action row buttons */}
              <div className="px-8 py-5 bg-slate-50 dark:bg-slate-900/20 flex items-center justify-between">
                <button 
                  onClick={() => showToast("Cancel Action", "Hủy bỏ gửi báo cáo vi phạm", "info")}
                  className="px-6 py-2.5 rounded-xl text-xs font-extrabold text-text-muted bg-white dark:bg-[#121824] border border-border-primary hover:text-text-primary cursor-pointer transition-colors"
                >
                  Hủy bỏ
                </button>

                <button 
                  onClick={handleReportViolation}
                  className="px-8 py-2.5 rounded-xl text-xs font-extrabold bg-red-600 hover:opacity-90 text-white cursor-pointer transition-opacity shadow-sm flex items-center gap-1.5"
                >
                  <Lock className="w-3.5 h-3.5" />
                  Gửi báo cáo
                </button>
              </div>

            </div>
          )}
        </motion.div>
      </AnimatePresence>

      {/* Real-time Website Notifications for Moderator & Blockchain Logs Terminal row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        
        {/* Web Notifications Center (5 Cols) */}
        <div className="lg:col-span-5 bg-white dark:bg-[#0c1017] rounded-[2.5rem] border border-slate-100 dark:border-slate-800/80 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-extrabold text-text-primary tracking-wider uppercase flex items-center gap-2">
              <Shield className="w-4 h-4 text-brand-cobalt" />
              {lang === 'VN' ? "Thông báo trên Website" : "Platform Alert Stream"}
            </h3>
            
            <button 
              onClick={() => setWebNotifications([])}
              className="text-[9px] font-extrabold text-text-muted hover:text-red-500 cursor-pointer"
            >
              Clear
            </button>
          </div>

          <div className="space-y-3 max-h-[220px] overflow-y-auto pr-1">
            {webNotifications.length === 0 ? (
              <div className="text-center py-8 text-text-muted text-[10px]">
                {lang === 'VN' ? "Chưa có thông báo moderator mới nào." : "No new system or moderator notifications."}
              </div>
            ) : (
              <AnimatePresence>
                {webNotifications.map((notif) => (
                  <motion.div
                    key={notif.id}
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 10 }}
                    className={`p-3 rounded-xl border text-[10px] space-y-1 relative ${
                      notif.type === 'warning' 
                        ? 'bg-amber-50/50 dark:bg-amber-950/10 border-amber-100 dark:border-amber-900/30 text-amber-900 dark:text-amber-400'
                        : notif.type === 'error'
                          ? 'bg-red-50/50 dark:bg-red-950/10 border-red-100 dark:border-red-900/30 text-red-900 dark:text-red-400'
                          : 'bg-emerald-50/50 dark:bg-emerald-950/10 border-emerald-100 dark:border-emerald-900/30 text-emerald-900 dark:text-emerald-400'
                    }`}
                  >
                    <div className="flex justify-between items-start">
                      <span className="font-extrabold">{notif.text}</span>
                      <span className="text-[8px] opacity-60 font-mono shrink-0">{notif.time}</span>
                    </div>
                    <p className="opacity-80 text-[9px] leading-relaxed">{notif.subText}</p>
                  </motion.div>
                ))}
              </AnimatePresence>
            )}
          </div>
        </div>

        {/* Smart Contract Interaction Terminal (7 Cols) */}
        <div className="lg:col-span-7 bg-slate-950 rounded-[2.5rem] border border-slate-800/80 p-6 font-mono text-[10px] text-slate-300 space-y-4 shadow-xl">
          <div className="flex items-center justify-between text-slate-400 border-b border-slate-800/60 pb-3">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping"></span>
              <span className="text-[10px] font-bold text-slate-300">EVM SMART CONTRACT LOGS</span>
            </div>
            <button 
              onClick={() => setContractLogs([])}
              className="hover:text-white transition-colors cursor-pointer text-[9px]"
            >
              CLEAR
            </button>
          </div>

          <div className="space-y-3 max-h-[220px] overflow-y-auto pr-1">
            {contractLogs.length === 0 ? (
              <div className="text-slate-500 text-center py-8">
                &gt;_ Awaiting blockchain interaction logs (raiseDispute, resolveDispute, reportViolation)...
              </div>
            ) : (
              contractLogs.map((log) => (
                <div key={log.id} className="space-y-1.5 border-b border-slate-900 pb-2">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-indigo-400 font-bold flex items-center gap-1.5">
                      <CornerDownRight className="w-3.5 h-3.5" />
                      {log.method}
                    </span>
                    <span className={`px-1.5 py-0.5 rounded text-[8px] font-extrabold ${log.status === 'success' ? 'bg-emerald-950 text-emerald-400' : 'bg-amber-950 text-amber-400'}`}>
                      {log.status.toUpperCase()}
                    </span>
                  </div>
                  <div className="pl-4 space-y-0.5 text-slate-400">
                    <p><span className="text-slate-500">Tx Hash:</span> <span className="text-slate-200">{log.txHash}</span></p>
                    <p><span className="text-slate-500">Receipt:</span> <span className="text-emerald-500/80">{log.details}</span></p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

      </div>

      {/* Global Toast Alert */}
      <AnimatePresence>
        {toast && (
          <motion.div 
            initial={{ opacity: 0, y: 50, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.95 }}
            className="fixed bottom-6 right-6 z-50 max-w-sm bg-slate-900 text-white rounded-2xl border border-white/10 p-4 shadow-2xl flex gap-3"
          >
            <div className={`p-2 rounded-xl text-white shrink-0 ${
              toast.type === 'success' ? 'bg-emerald-600' : toast.type === 'error' ? 'bg-red-600' : 'bg-brand-cobalt'
            }`}>
              {toast.type === 'success' ? <Check className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
            </div>
            <div>
              <p className="text-xs font-extrabold text-white">{toast.title}</p>
              <p className="text-[10px] text-slate-300 mt-0.5 leading-relaxed">{toast.message}</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

    </div>
  );
}
