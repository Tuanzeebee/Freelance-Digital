"use client";

import { useState, useEffect } from 'react';
import { motion, AnimatePresence, Variants } from 'motion/react';
import { 
  CheckCircle2, 
  ShieldCheck, 
  Cpu, 
  Award, 
  ArrowRight, 
  Lock, 
  Coins, 
  Info, 
  RefreshCw, 
  Sparkles, 
  Send, 
  FileCode, 
  AlertCircle, 
  HelpCircle, 
  ChevronDown, 
  Terminal, 
  Users, 
  Coins as CoinIcon,
  Check,
  Zap,
  Globe,
  Trash2
} from 'lucide-react';

const fadeUp: Variants = {
  hidden: { opacity: 0, y: 24 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.65, ease: [0.215, 0.61, 0.355, 1] }
  }
};

const staggerContainer: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.12,
      delayChildren: 0.05,
    },
  },
};

const staggerItem: Variants = {
  hidden: { opacity: 0, y: 22 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.65,
      ease: [0.215, 0.61, 0.355, 1.0],
    },
  },
};

const textRevealContainer: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.05,
      delayChildren: 0.1,
    },
  },
};

const textRevealItem: Variants = {
  hidden: { opacity: 0, y: 4 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.28, ease: "easeOut" },
  },
};

const GradualTextReveal = ({ text }: { text: string }) => {
  const words = text.split(" ");
  return (
    <motion.span
      variants={textRevealContainer}
      className="inline-flex flex-wrap items-center gap-x-1"
    >
      {words.map((word, index) => (
        <motion.span key={index} variants={textRevealItem} className="inline-block">
          {word}
        </motion.span>
      ))}
    </motion.span>
  );
};

interface PricingSectionProps {
  lang: 'VN' | 'EN';
  setCurrentView: (view: 'landing' | 'login' | 'register') => void;
}

export default function PricingSection({ lang, setCurrentView }: PricingSectionProps) {
  // Plan Toggle: Monthly vs Yearly (20% off)
  const [billingPeriod, setBillingPeriod] = useState<'monthly' | 'yearly'>('monthly');
  // Currency Toggle: USDC (Crypto) vs VND Equivalent
  const [currency, setCurrency] = useState<'USDC' | 'VND'>('USDC');

  // FAQ Expandable States
  const [expandedFaqId, setExpandedFaqId] = useState<number | null>(null);

  // Real-time Wallet reading from localStorage is simulated, plus sandbox backup
  const [actualWallet, setActualWallet] = useState<string | null>(null);
  const [sandboxWallet, setSandboxWallet] = useState<string | null>(null);

  // Read actual wallet connected status from localStorage on mount and register custom listener
  useEffect(() => {
    const checkWallets = () => {
      try {
        const stored = localStorage.getItem('connected_wallets');
        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setActualWallet(parsed[0]);
            return;
          }
        }
        setActualWallet(null);
      } catch (e) {
        setActualWallet(null);
      }
    };
    checkWallets();
    // Poll to keep in sync
    const interval = setInterval(checkWallets, 2000);
    return () => clearInterval(interval);
  }, []);

  const activeWallet = actualWallet || sandboxWallet;

  // Escrow Sandbox Simulator States
  const [sandboxAsset, setSandboxAsset] = useState<'code' | 'design' | 'audit'>('code');
  const [escrowProgressState, setEscrowProgressState] = useState<'ready' | 'depositing' | 'locked' | 'reviewing' | 'completed'>('ready');
  const [simulatedTxHash, setSimulatedTxHash] = useState<string | null>(null);
  const [escrowFeedbackMessage, setEscrowFeedbackMessage] = useState<string>('');

  const assetsMeta = {
    code: {
      nameVN: "Bộ nguồn Sàn Web3 Exchange (React + Solidity)",
      nameEN: "Web3 NFT Spot Market Source Code Stack",
      price: 150,
      fee: 2,
      ipfs: "QmX8Y9e3pA29tCo...SolSource",
      creator: "le_van_dev_99"
    },
    design: {
      nameVN: "Giao diện High-Fidelity Figma Web3 Portfolio",
      nameEN: "High-Fidelity Figma Web3 Marketplace Assets",
      price: 50,
      fee: 1,
      ipfs: "QmP7h18dK32aXz...FigmaDesigns",
      creator: "nguyen_creations"
    },
    audit: {
      nameVN: "Gói kiểm định an toàn hợp đồng staking ERC-20",
      nameEN: "Secure ERC-20 Staking Protocol Audit",
      price: 250,
      fee: 5,
      ipfs: "QmZ3t09n912LaXf...AuditReport",
      creator: "dao_auditors_hanoi"
    }
  };

  const selectedAssetMeta = assetsMeta[sandboxAsset];

  // Simulator Actions
  const handleConnectSandboxWallet = () => {
    const randomAddress = "0xfda98" + Array.from({ length: 16 }, () => Math.floor(Math.random() * 16).toString(16)).join("") + "b5fb";
    setSandboxWallet(randomAddress);
    setEscrowFeedbackMessage(lang === 'VN' ? "Đã liên kết ví giả lập thành công!" : "Sandbox wallet successfully generated and connected!");
  };

  const handleDisconnectSandbox = () => {
    setSandboxWallet(null);
    setEscrowProgressState('ready');
    setSimulatedTxHash(null);
    setEscrowFeedbackMessage('');
  };

  const startSandboxEscrowFlow = () => {
    if (!activeWallet) {
      setEscrowFeedbackMessage(lang === 'VN' ? "Vui lòng kết nối ví trước khi nạp!" : "Please connect your wallet first before depositing!");
      return;
    }
    setEscrowProgressState('depositing');
    setEscrowFeedbackMessage(lang === 'VN' ? "Đang gửi lệnh nạp quỹ tới Smart Contract..." : "Broadcasting deposit order to Smart Contract...");
    
    setTimeout(() => {
      const tx = "0x" + Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join("");
      setSimulatedTxHash(tx);
      setEscrowProgressState('locked');
      setEscrowFeedbackMessage(lang === 'VN' 
        ? "Quỹ đã được khóa an toàn bên trong địa chỉ smart contract fda.escrow.sol!" 
        : "USDC successfully locked inside the validated escrow.sol smart-authority!");
    }, 1800);
  };

  const simulateFreelancerSubmission = () => {
    setEscrowProgressState('reviewing');
    setEscrowFeedbackMessage(lang === 'VN' 
      ? "Lập trình viên đang tải lên bản nháp bàn giao mã hóa..."
      : "Freelancer is broadcasting cryptographic deliverable draft package...");

    setTimeout(() => {
      setEscrowProgressState('completed');
      setEscrowFeedbackMessage(lang === 'VN'
        ? "AI Matching quét thành công mã băm, đối chiếu chữ ký số trùng khớp hoàn toàn! Báo cáo IPFS sẵn sàng, tiến hành Đúc NFT bản quyền và giải ngân."
        : "AI matching engine verified code blocks layout matches contract specifications! Initiated ERC-721 perpetual royalty NFT minting.");
    }, 2800);
  };

  const resetSandbox = () => {
    setEscrowProgressState('ready');
    setSimulatedTxHash(null);
    setEscrowFeedbackMessage('');
  };

  // Pricing Translations
  const T = {
    VN: {
      heroTitle: "Pricing Minh Bạch Cho Giao Dịch Số Web3",
      heroSub: "Kết nối tài năng công nghệ Việt Nam qua Smart Contract ký quỹ tự động và AI ghép cặp thông minh.",
      tabMonthly: "Tháng",
      tabYearly: "Năm (Tiết kiệm 20% 🎉)",
      currencyUsdc: "Ví On-chain (USDC/USDT)",
      currencyVnd: "Quy đổi VNĐ (Web2 Chuyển khoản)",
      popularText: "Khuyên dùng",
      feeText: "lượng giao dịch thành công",

      planFreeBadge: "🔒 ĐÃ XÁC THỰC DANH TÍNH & HỒ SƠ",
      planFreeTitle: "Freelancer (Creator)",
      planFreeDesc: "Thích hợp cho sinh viên IT, creator, designer xây dựng portfolio và khai mở hành trình khởi nghiệp Web3.",
      planFreePrice: "Miễn Phí",
      planFreeCta: "Tham gia miễn phí",

      planBuyerBadge: "🛡️ KÝ QUỸ SMART CONTRACT BẢO VỆ 100%",
      planBuyerTitle: "Buyer / Startup",
      planBuyerDesc: "Phù hợp cho cá nhân, nhà sáng lập cần thuê lập tài sản số nhanh, tối ưu chi phí và tuyệt đối an tâm khi kiểm ý quyền.",
      planBuyerCta: "Kết nối ví & Thuê ngay",

      planProBadge: "🏛️ BẢO CHỨNG ĐA CHỮ KÝ • TRỌNG TÀI DAO",
      planProTitle: "Pro / Team / DAO",
      planProDesc: "Lựa chọn cho doanh nghiệp, Web3 studio quy mô, cần các module nâng cao, đa chữ ký và bảo chứng pháp lý on-chain.",
      planProCta: "Nâng cấp Pro",

      featuresTitle: "Tính năng nổi bật:",
      compareTitle: "Bảng So Sánh Quyền Lợi Chi Tiết",
      faqTitle: "Giải Đáp Thắc Mắc & Thách Thức",
      faqSub: "Hiểu rõ giá trị kỹ thuật Web3 thông qua các giải đáp dễ tiếp cận cho người dùng Web2.",
      
      trustTitle: "Cam Kết Minh Bạch Hoàn Toàn",
      trustSub: "Nền tảng vận hành phi tập trung, không giữ tiền khách hàng và bảo chứng dữ liệu bền vững.",
      
      sandboxTitle: "Mô Phỏng Trực Quan Quy Trình Ký Quỹ Escrow & Mint NFT",
      sandboxSub: "Trải nghiệm thế giới tương lai nơi giao dịch tài sản số không cần niềm tin trước, được bảo chứng tự động bởi mã.",

      // Faqs:
      q1: "Thanh toán escrow (ký quỹ) hoạt động thế nào?",
      a1: "Khi bạn thuê freelancer, số tiền (USDC hoặc VNĐ quy đổi) sẽ được khoá tự động bên trong một Smart Contract trung lập trên chuỗi. Chúng tôi không giữ số tiền này. Tiền chỉ được chuyển giao cho freelancer khi bạn bấm duyệt nhận file đạt yêu cầu.",
      
      q2: "Nếu freelancer không giao file hoặc trễ hạn thì sao?",
      a2: "Nếu xảy ra tranh chấp hoặc trễ hạn, Smart contract cho phép kích hoạt chế độ hoàn tiền tự động (Refund) hoặc khởi tạo hội đồng hòa giải phi tập trung (Arbitration DAO). Tiền ký quỹ được hoàn trả hoàn toàn cho người mua nếu freelancer vi phạm cam kết.",
      
      q3: "NFT có ý nghĩa thực tế gì với file tài sản số?",
      a3: "NFT đại diện cho Giấy Chứng Nhận Quyền Sở Hữu (Proof of Ownership) vĩnh viễn không thể làm giả. Khi bàn giao hoàn tất, hệ thống tự động lưu file gốc và mã băm nguồn lên IPFS phi tập trung, đồng thời mint NFT chứng chỉ sở hữu chuyển tiếp thẳng vào ví của người mua.",
      
      q4: "Freelancer sinh viên Việt Nam có sử dụng được không?",
      a4: "Hoàn toàn tương thích! Hệ thống hỗ trợ nạp rút dễ dàng bằng ví crypto nội địa, đồng thời tích hợp cổng Web2 chuyển tiếp VNĐ cho các bạn chưa có nhiều kiến thức về mạng blockchain, giúp bảo vệ công sức cốt lõi tối đa.",
      
      q5: "Startup nhỏ hay dự án đơn lẻ có cần nâng cấp gói Pro không?",
      a5: "Không nhất thiết. Bạn chỉ cần sử dụng gói Buyer/Startup ở chế độ cơ bản hoặc thanh toán phí giao dịch đơn lẻ 2%. Gói Pro chỉ thực sự cần thiết khi nhóm của bạn đòi hỏi tính năng DAO quản lý ngân sách tập thể, ví multi-sig (đa chữ ký) và lưu trữ bảo mật hiệu năng cao."
    },
    EN: {
      heroTitle: "Transparent Web3 Pricing for Digital Goods",
      heroSub: "Connecting local Vietnamese tech talents with secure, non-custodial Smart Contract escrow and semantic AI pairing.",
      tabMonthly: "Monthly",
      tabYearly: "Annually (Save 20% 🎉)",
      currencyUsdc: "On-chain Wallet (USDC/USDT)",
      currencyVnd: "Web2 VND Bank Transfer Rate",
      popularText: "Most Popular",
      feeText: "on completed transactions",

      planFreeBadge: "🔒 VERIFIED IDENTITY & PORTFOLIO",
      planFreeTitle: "Freelancer (Creator)",
      planFreeDesc: "Perfect for IT students, creative designers, and developers looking to publish proofs of work with zero starting capital.",
      planFreePrice: "Free",
      planFreeCta: "Join Free Forever",

      planBuyerBadge: "🛡️ 100% SMART CONTRACT ESCROW PROTECTED",
      planBuyerTitle: "Buyer / Startup",
      planBuyerDesc: "Designed for web2 & web3 startups scaling fast with guaranteed quality deliveries and complete safety reserves.",
      planBuyerCta: "Connect & Hire Now",

      planProBadge: "🏛️ MULTI-SIG SECURED • DAO ARBITRATED",
      planProTitle: "Pro / Team / DAO",
      planProDesc: "Unlocks heavy operations automation, advanced semantic AI matching, multisig parameters, and dedicated dispute arbitrations.",
      planProCta: "Upgrade to Enterprise Pro",

      featuresTitle: "Included Features:",
      compareTitle: "Comprehensive Service Matrix",
      faqTitle: "Frequently Asked Questions",
      faqSub: "Understand the powerful convergence of blockchain technology and everyday freelance deliverables.",
      
      trustTitle: "Constructed on Ultimate Trust",
      trustSub: "Deterministic smart contracts mean you don't need trust—rules are strictly guaranteed by mathematical code.",
      
      sandboxTitle: "Interactive Cryptographic Escrow Simulator",
      sandboxSub: "Test-drive a secure blockchain transaction live to see exactly how funds lock and ownership prints.",

      // Faqs:
      q1: "How does the smart escrow system secure my deposits?",
      a1: "Upon agreement, your funds are deposited into an autonomous and secure Smart Contract on Arbitrum or Avalanche. The platform has zero access to transfer those funds. They are only released to the freelancer once you verify the delivered work aligns with requirements.",
      
      q2: "What happens if a freelancer fails to deliver or misses a deadline?",
      a2: "Our smart contract includes native time-lock parameters and multi-signature refund mechanics. If a milestone is missed or a dispute occurs, a non-custodial decentralized arbitration process is initiated, routing the funds back to your wallet.",
      
      q3: "What is the concrete benefit of receiving an ownership NFT?",
      a3: "The license NFT is an unfalsifiable Proof of Ownership. The freelancer's code or graphic asset's SHA-256 footprint is stored on distributed IPFS servers and bound directly to an ERC-721 NFT minted into your connected wallet.",
      
      q4: "Can local Vietnamese students without crypto easily join?",
      a4: "Yes! We support standard Web2 translation bank APIs so local freelancers can transact in standard Vietnamese Dong (VND), which is safely processed behind the scenes into stablecoins.",
      
      q5: "Does a small startup need the Pro subscription?",
      a5: "No, the Buyer/Startup tier is fully sufficient for individual hires. The Pro plan is tailored for active studios, enterprise teams, and decentralised organizations (DAOs) requiring multiple seat workspaces and custom API endpoints."
    }
  };

  const text = T[lang];

  // Pricing math calculation which dynamically changes on billingPeriod & Currency
  const scaleYearly = billingPeriod === 'yearly' ? 0.8 : 1.0;
  
  const priceBuyer = currency === 'USDC' 
    ? `${Math.round(19 * scaleYearly)} USDC` 
    : `${Math.round(19 * 25000 * scaleYearly).toLocaleString()} VNĐ`;

  const pricePro = currency === 'USDC' 
    ? `${Math.round(79 * scaleYearly)} USDC` 
    : `${Math.round(79 * 25000 * scaleYearly).toLocaleString()} VNĐ`;

  const itemsCompare = [
    { nameVN: "Mức độ AI Matching ghép cặp", nameEN: "AI Semantic Matching Pool", f: [lang === 'VN' ? "Cơ bản" : "Standard (10/day)", lang === 'VN' ? "Tự động gợi ý" : "Full Suggestions (50/day)", lang === 'VN' ? "Ưu tiên tối đa (Vô hạn)" : "Highest Priority AI Broker"] },
    { nameVN: "Bảo mật Ký quỹ Escrow contract", nameEN: "Escrow Smart Protection", f: ["Có (1% fee)", "Có (2% fee)", "Có (0% special fee)"] },
    { nameVN: "Số lượng dự án hoạt động cùng lúc", nameEN: "Active Concurrent Projects", f: ["3 Dự án", "15 Dự án", "Không giới hạn / Uncapped"] },
    { nameVN: "Đúc NFT Bản Quyền và lưu IPFS", nameEN: "IPFS Hash & NFT License Proof", f: ["Có (Tình trạng tự trả gas)", "Có (Được tài trợ gas mạng C)", "Có (Được tài trợ trọn gói)"] },
    { nameVN: "Hỗ trợ quản trị DAO & Đa chữ ký", nameEN: "Multisig & Decentralized Seats", f: ["Không hỗ trợ", "Tối đa 3 ví thành viên", "Tích hợp ví liên kết DAO / Unlimited"] },
    { nameVN: "Thời gian hòa giải rủi ro (SLA)", nameEN: "Support & Arbitration Response", f: ["48 giờ", "24 giờ", "1 giờ (Đội xử lý ưu tiên)"] },
  ];

  const faqs = [
    { q: text.q1, a: text.a1 },
    { q: text.q2, a: text.a2 },
    { q: text.q3, a: text.a3 },
    { q: text.q4, a: text.a4 },
    { q: text.q5, a: text.a5 }
  ];

  return (
    <motion.section 
      id="pricing"
      variants={staggerContainer}
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, margin: '-80px' }}
      className="py-24 bg-bg-primary select-none border-t border-border-primary relative overflow-hidden"
    >
      {/* Decorative ambient blurred orb */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-[500px] h-[500px] rounded-full bg-brand-cobalt/5 blur-[120px] pointer-events-none -z-10" />

      <div className="max-w-[1280px] mx-auto px-6 sm:px-8">
        
        {/* ── HEADER ── */}
        <motion.div variants={fadeUp} className="text-center max-w-3xl mx-auto mb-16">
          <span className="inline-flex items-center gap-1.5 text-xs font-black text-brand-cobalt uppercase tracking-widest bg-brand-cobalt/6 px-3.5 py-1.5 rounded-full mb-4">
            <Sparkles className="w-3.5 h-3.5" />
            Pricing Plans &amp; Sandbox
          </span>
          <h2 className="text-3xl sm:text-4xl font-extrabold text-text-primary tracking-tight" style={{ fontFamily: 'var(--font-heading)' }}>
            {text.heroTitle}
          </h2>
          <p className="text-sm text-text-muted mt-3 leading-relaxed max-w-xl mx-auto">
            {text.heroSub}
          </p>

          {/* Interactive controls */}
          <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-4">
            {/* Monthly vs Yearly Toggle */}
            <div className="bg-bg-secondary border border-border-primary p-1 rounded-xl flex items-center">
              <button
                id="btn-billing-monthly"
                type="button"
                onClick={() => setBillingPeriod('monthly')}
                className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  billingPeriod === 'monthly' 
                    ? 'bg-bg-card shadow-sm text-brand-cobalt' 
                    : 'text-text-muted hover:text-text-primary'
                }`}
              >
                {lang === 'VN' ? 'Gói hàng tháng' : 'Monthly'}
              </button>
              <button
                id="btn-billing-yearly"
                type="button"
                onClick={() => setBillingPeriod('yearly')}
                className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                  billingPeriod === 'yearly' 
                    ? 'bg-bg-card shadow-sm text-brand-cobalt' 
                    : 'text-text-muted hover:text-text-primary'
                }`}
              >
                <span>{lang === 'VN' ? 'Gói hàng năm' : 'Annually'}</span>
                <span className="bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-[9px] px-1.5 py-0.5 rounded font-black uppercase">
                  -20%
                </span>
              </button>
            </div>

            {/* Currency Choice */}
            <div className="bg-bg-secondary border border-border-primary p-1 rounded-xl flex items-center">
              <button
                id="btn-currency-usdc"
                type="button"
                onClick={() => setCurrency('USDC')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1 ${
                  currency === 'USDC' 
                    ? 'bg-brand-cobalt text-white shadow-md shadow-brand-cobalt/15' 
                    : 'text-text-muted hover:text-text-primary'
                }`}
              >
                <Coins className="w-3.5 h-3.5" />
                <span>USDC</span>
              </button>
              <button
                id="btn-currency-vnd"
                type="button"
                onClick={() => setCurrency('VND')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  currency === 'VND' 
                    ? 'bg-brand-cobalt text-white shadow-md shadow-brand-cobalt/15' 
                    : 'text-text-muted hover:text-text-primary'
                }`}
              >
                <span>VNĐ</span>
              </button>
            </div>
          </div>
        </motion.div>

        {/* ── 3 PRICING CARDS ── */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 items-stretch mb-20">
          
          {/* Card 1: Creator */}
          <motion.div 
            id="pricing-card-free"
            variants={staggerItem}
            whileHover={{ y: -5 }}
            className="flex flex-col bg-bg-card border border-border-primary rounded-3xl p-7 relative overflow-hidden group shadow-sm hover:shadow-md transition-all duration-300"
          >
            <div className="mb-6">
              <span className="inline-flex items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-3 py-1.5 rounded-lg border border-emerald-500/15">
                <GradualTextReveal text={text.planFreeBadge} />
              </span>
              <h3 className="text-xl font-extrabold text-text-primary mt-3" style={{ fontFamily: 'var(--font-heading)' }}>
                {text.planFreeTitle}
              </h3>
              <p className="text-xs text-text-muted mt-2 leading-relaxed min-h-[48px]">
                {text.planFreeDesc}
              </p>
            </div>

            <div className="mb-6 flex items-baseline gap-1 bg-bg-secondary p-4 rounded-2xl border border-border-secondary">
              <span className="text-2xl sm:text-3xl font-black text-text-primary font-mono">{text.planFreePrice}</span>
              <span className="text-xs text-text-muted">/ {text.feeText}</span>
            </div>

            <div className="space-y-3.5 mb-8 flex-1">
              <span className="text-[10px] font-bold text-text-muted uppercase tracking-wider block">{text.featuresTitle}</span>
              {[
                { labelVN: "Đăng 5 tác phẩm / portfolio", labelEN: "Publish 5 assets / profile portfolio" },
                { labelVN: "AI matching hỗ trợ tìm việc cơ bản", labelEN: "Sentence-BERT AI standard matched" },
                { labelVN: "Smart contract trung gian thanh toán", labelEN: "Un-locked escrow smart processing" },
                { labelVN: "Đúc chứng chỉ NFT (Tự thanh toán gas)", labelEN: "Mint Ownership NFT (Self gas charge)" }
              ].map((item, idx) => (
                <div key={idx} className="flex items-start gap-2.5 text-xs text-text-muted">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                  <span>{lang === 'VN' ? item.labelVN : item.labelEN}</span>
                </div>
              ))}
            </div>

            <button
              id="btn-plan-free-cta"
              type="button"
              onClick={() => setCurrentView('register')}
              className="w-full py-3 px-4 bg-bg-secondary hover:bg-bg-primary text-text-primary hover:text-brand-cobalt border border-border-primary hover:border-brand-cobalt rounded-xl font-bold text-xs transition-all active:scale-98 cursor-pointer text-center"
            >
              {text.planFreeCta}
            </button>
          </motion.div>

          {/* Card 2: Buyer Standard */}
          <motion.div 
            id="pricing-card-buyer"
            variants={staggerItem}
            whileHover={{ y: -5 }}
            className="flex flex-col bg-bg-card border border-border-primary rounded-3xl p-7 relative overflow-hidden group shadow-sm hover:shadow-md transition-all duration-300"
          >
            <div className="mb-6">
              <span className="inline-flex items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-wider text-brand-cobalt dark:text-blue-400 bg-brand-cobalt/10 px-3 py-1.5 rounded-lg border border-brand-cobalt/15">
                <GradualTextReveal text={text.planBuyerBadge} />
              </span>
              <h3 className="text-xl font-extrabold text-text-primary mt-3" style={{ fontFamily: 'var(--font-heading)' }}>
                {text.planBuyerTitle}
              </h3>
              <p className="text-xs text-text-muted mt-2 leading-relaxed min-h-[48px]">
                {text.planBuyerDesc}
              </p>
            </div>

            <div className="mb-6 flex flex-col justify-center bg-[#0052FF]/5 p-4 rounded-2xl border border-[#0052FF]/10">
              <div className="flex items-baseline gap-1">
                <span className="text-2xl sm:text-3xl font-black text-brand-cobalt font-mono">{priceBuyer}</span>
                <span className="text-xs text-brand-cobalt">/ {lang === 'VN' ? 'tháng' : 'month'}</span>
              </div>
              <span className="text-[9.5px] font-bold text-[#0052FF]/85 mt-1 font-mono uppercase">
                {lang === 'VN' ? "(Hoặc tùy chọn 2% khi thanh toán escrow)" : "(Or pay simple 2% per job)"}
              </span>
            </div>

            <div className="space-y-3.5 mb-8 flex-1">
              <span className="text-[10px] font-bold text-text-muted uppercase tracking-wider block">{text.featuresTitle}</span>
              {[
                { labelVN: "AI chủ động ghép cặp & đề xuất ứng viên", labelEN: "Active Vector matched hiring pipeline" },
                { labelVN: "Escrow smart contract phong tỏa quỹ 100%", labelEN: "Crypto time-locked safe escrow assets" },
                { labelVN: "Lọc đánh giá & lịch sử làm việc on-chain", labelEN: "On-chain feedback ledger review" },
                { labelVN: "Tặng chứng thực NFT độc quyền miễn phí", labelEN: "Complimentary ownership ERC-721 mint" }
              ].map((item, idx) => (
                <div key={idx} className="flex items-start gap-2.5 text-xs text-text-muted">
                  <CheckCircle2 className="w-4 h-4 text-brand-cobalt shrink-0 mt-0.5" />
                  <span>{lang === 'VN' ? item.labelVN : item.labelEN}</span>
                </div>
              ))}
            </div>

            <button
              id="btn-plan-buyer-cta"
              type="button"
              onClick={() => setCurrentView('register')}
              className="w-full py-3 px-4 bg-brand-cobalt hover:bg-[#0042D0] text-white border border-transparent rounded-xl font-bold text-xs transition-all active:scale-98 cursor-pointer text-center shadow-sm shadow-brand-cobalt/10"
            >
              {text.planBuyerCta}
            </button>
          </motion.div>

          {/* Card 3: Enterprise Team / DAO (HIGHLIGTED / POPULAR) */}
          <motion.div 
            id="pricing-card-pro"
            variants={staggerItem}
            whileHover={{ y: -5 }}
            className="flex flex-col bg-bg-card border-2 border-brand-cobalt rounded-3xl p-7 relative overflow-hidden group shadow-[0_12px_40px_rgba(0,82,255,0.06)] transition-all duration-300"
          >
            {/* Pulsing Popular Badge */}
            <div className="absolute top-4 right-4">
              <span className="flex items-center gap-1 text-[9px] font-black tracking-widest text-white bg-brand-cobalt px-3 py-1 rounded-full uppercase animate-pulse">
                <Zap className="w-2.5 h-2.5 fill-current" />
                {text.popularText}
              </span>
            </div>

            <div className="mb-6">
              <span className="inline-flex items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-wider text-purple-600 dark:text-purple-400 bg-purple-500/10 px-3 py-1.5 rounded-lg border border-purple-500/15">
                <GradualTextReveal text={text.planProBadge} />
              </span>
              <h3 className="text-xl font-extrabold text-text-primary mt-3" style={{ fontFamily: 'var(--font-heading)' }}>
                {text.planProTitle}
              </h3>
              <p className="text-xs text-text-muted mt-2 leading-relaxed min-h-[48px]">
                {text.planProDesc}
              </p>
            </div>

            <div className="mb-6 flex flex-col justify-center bg-gradient-to-r from-brand-cobalt/[0.08] to-purple-500/[0.08] p-4 rounded-2xl border border-brand-cobalt/20">
              <div className="flex items-baseline gap-1">
                <span className="text-2xl sm:text-3xl font-black text-transparent bg-clip-text bg-gradient-to-r from-brand-cobalt to-purple-600 font-mono">{pricePro}</span>
                <span className="text-xs text-text-muted">/ {lang === 'VN' ? 'tháng' : 'month'}</span>
              </div>
              <span className="text-[9.5px] font-bold text-purple-600 mt-1 font-mono uppercase">
                {lang === 'VN' ? "Tiết kiệm 20% khi đóng theo năm" : "Billed annually • Save 20%"}
              </span>
            </div>

            <div className="space-y-3.5 mb-8 flex-1">
              <span className="text-[10px] font-bold text-text-muted uppercase tracking-wider block">{text.featuresTitle}</span>
              {[
                { labelVN: "AI matching tối đa khả năng ghép cặp", labelEN: "Premium semantic AI matched filters" },
                { labelVN: "Hỗ trợ nhiều ví/Ví thành viên tổ chức DAO", labelEN: "Multi-signature corporate DAO access" },
                { labelVN: "Quản lý đồng thời nhiều dự án không giới hạn", labelEN: "Uncapped concurrent workspace management" },
                { labelVN: "Ưu tiên phân giải tranh chấp cấp độ 1 giờ", labelEN: "Priority 1-hour escrow dispute resolution" },
                { labelVN: "Mở cổng API xuất dữ liệu hợp đồng", labelEN: "API integration & smart metadata logs export" }
              ].map((item, idx) => (
                <div key={idx} className="flex items-start gap-2.5 text-xs text-text-muted">
                  <CheckCircle2 className="w-4 h-4 text-purple-500 shrink-0 mt-0.5" />
                  <span>{lang === 'VN' ? item.labelVN : item.labelEN}</span>
                </div>
              ))}
            </div>

            <button
              id="btn-plan-pro-cta"
              type="button"
              onClick={() => setCurrentView('register')}
              className="w-full py-3 px-4 bg-gradient-to-r from-brand-cobalt to-purple-600 hover:from-[#0042D0] hover:to-purple-700 text-white border border-transparent rounded-xl font-bold text-xs transition-all active:scale-98 cursor-pointer text-center shadow-lg shadow-brand-cobalt/20"
            >
              {text.planProCta}
            </button>
          </motion.div>

        </div>

        {/* ── 3.3 PRICING LOGIC WEB3 INTERACTIVE SANDBOX ── */}
        <motion.div 
          variants={fadeUp}
          className="mb-20 bg-bg-secondary border border-border-primary/85 rounded-3xl p-6 sm:p-8 relative overflow-hidden"
        >
          <div className="absolute top-0 right-0 w-32 h-32 bg-[#0052FF]/5 rounded-bl-full pointer-events-none" />
          
          <div className="flex flex-col lg:flex-row items-center justify-between gap-8 mb-6 border-b border-border-primary/60 pb-6">
            <div className="max-w-xl text-left">
              <div className="flex items-center gap-2 mb-2">
                <span className="p-1 rounded-lg bg-brand-cobalt/10 text-brand-cobalt">
                  <Terminal className="w-4 h-4" />
                </span>
                <span className="text-[11px] font-mono font-bold text-[#0052FF] uppercase tracking-wider">On-Chain Interaction Gateway</span>
              </div>
              <h3 className="text-lg sm:text-xl font-black text-text-primary tracking-tight">
                {text.sandboxTitle}
              </h3>
              <p className="text-xs text-text-muted mt-1 leading-relaxed">
                {text.sandboxSub}
              </p>
            </div>

            {/* Wallet Status Box */}
            <div className="flex flex-col gap-2 items-stretch sm:items-end w-full lg:w-auto shrink-0">
              <span className="text-[10px] font-bold text-text-muted uppercase text-left sm:text-right">Trạng thái kết nối ví real-time:</span>
              
              {activeWallet ? (
                <div className="flex items-center justify-between gap-2.5 bg-emerald-500/10 border border-emerald-500/20 px-3.5 py-2 rounded-2xl">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
                    <span className="text-[10.5px] font-mono font-bold text-emerald-600 dark:text-emerald-400">
                      {activeWallet.slice(0, 10)}...{activeWallet.slice(-6)}
                    </span>
                    <span className="text-[8px] bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 px-1 rounded uppercase font-black tracking-wide">
                      {actualWallet ? "REAL" : "SANDBOX"}
                    </span>
                  </div>
                  <button
                    id="btn-disconnect-sandbox-wallet"
                    type="button"
                    onClick={handleDisconnectSandbox}
                    className="p-1 rounded hover:bg-rose-500/10 text-text-muted hover:text-rose-500 transition-colors cursor-pointer"
                    title={lang === 'VN' ? "Huỷ kết nối ví giả định" : "Disconnect Sandbox Wallet"}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <span className="inline-flex items-center gap-1 bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 px-2.5 py-1.5 rounded-xl text-[10px] font-bold leading-none">
                    <AlertCircle className="w-3 h-3" />
                    <span>{lang === 'VN' ? 'Ví chưa kết nối' : 'Wallet Disconnected'}</span>
                  </span>
                  <button
                    id="btn-connect-mock-wallet"
                    type="button"
                    onClick={handleConnectSandboxWallet}
                    className="py-1.5 px-3 bg-brand-cobalt hover:bg-[#0042D0] text-white rounded-xl text-[10.5px] font-bold transition-all active:scale-95 cursor-pointer shadow-sm shadow-[#0052FF]/10 text-center"
                  >
                    {lang === 'VN' ? "⚡ Kết nối ví giả lập" : "⚡ Connect Sandbox Wallet"}
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Interactive Steps Visualiser */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-stretch">
            
            {/* Parameters column */}
            <div className="md:col-span-4 bg-bg-card border border-border-primary rounded-2xl p-5 flex flex-col justify-between">
              <div>
                <span className="text-[10px] font-bold text-text-muted uppercase tracking-wider">Bước 1: Chọn gói sản phẩm thử nghiệm</span>
                <div className="flex flex-col gap-2 mt-3">
                  {(['code', 'design', 'audit'] as const).map((key) => (
                    <button
                      id={`btn-sandbox-asset-select-${key}`}
                      key={key}
                      type="button"
                      onClick={() => { setSandboxAsset(key); resetSandbox(); }}
                      className={`w-full flex flex-col text-left p-3 rounded-xl border transition-all cursor-pointer ${
                        sandboxAsset === key 
                          ? 'border-brand-cobalt bg-brand-cobalt/[0.03]' 
                          : 'border-border-primary bg-bg-secondary/40 hover:bg-bg-secondary'
                      }`}
                    >
                      <span className="text-xs font-bold text-text-primary">
                        {lang === 'VN' ? assetsMeta[key].nameVN : assetsMeta[key].nameEN}
                      </span>
                      <div className="flex justify-between items-center mt-1 text-[11px] font-mono text-[#0052FF] font-black">
                        <span>{assetsMeta[key].price} USDC</span>
                        <span className="text-[9.5px] text-text-muted font-normal">by @{assetsMeta[key].creator}</span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Reset simulator button */}
              {escrowProgressState !== 'ready' && (
                <button
                  id="btn-sandbox-reset"
                  type="button"
                  onClick={resetSandbox}
                  className="w-full mt-4 flex items-center justify-center gap-1.5 py-2 px-3 border border-border-primary hover:border-brand-cobalt text-text-primary hover:text-brand-cobalt font-bold rounded-xl text-xs bg-bg-secondary/20 transition-all cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{lang === 'VN' ? "Lấy cấu hình ban đầu" : "Reset Simulator"}</span>
                </button>
              )}
            </div>

            {/* Interactive State-machine column */}
            <div className="md:col-span-8 bg-bg-card border border-border-primary rounded-2xl p-5 flex flex-col justify-between">
              
              <div className="flex-1">
                <div className="flex items-center justify-between mb-4">
                  <span className="text-[10px] font-bold text-text-muted uppercase tracking-wider">
                    {lang === 'VN' ? 'Bước 2: Tiến trình Ký quỹ Smart Contract của bạn' : 'Step 2: Smart Contract Log progression'}
                  </span>
                  
                  {/* Visual Status Pill */}
                  <span className={`text-[9.5px] font-mono font-bold uppercase px-2 py-0.5 rounded-full ${
                    escrowProgressState === 'ready' ? 'bg-slate-100 text-slate-600' :
                    escrowProgressState === 'depositing' ? 'bg-brand-cobalt/15 text-brand-cobalt animate-pulse' :
                    escrowProgressState === 'locked' ? 'bg-amber-100 text-amber-700' :
                    escrowProgressState === 'reviewing' ? 'bg-purple-100 text-purple-700 animate-pulse' :
                    'bg-emerald-100 text-emerald-700'
                  }`}>
                    {escrowProgressState === 'ready' && (lang === 'VN' ? 'Chưa nạp' : 'idle')}
                    {escrowProgressState === 'depositing' && (lang === 'VN' ? 'Đang gửi...' : 'broadcasting')}
                    {escrowProgressState === 'locked' && (lang === 'VN' ? '🔒 Đã khoá quỹ' : '🔒 funds locked')}
                    {escrowProgressState === 'reviewing' && (lang === 'VN' ? '📂 Đang thẩm định AI' : '📂 AI verifying')}
                    {escrowProgressState === 'completed' && (lang === 'VN' ? '✅ Đã hoàn thành' : '✅ released & minted')}
                  </span>
                </div>

                {/* Progress bar visual */}
                <div className="w-full bg-slate-100 dark:bg-slate-800 h-1.5 rounded-full overflow-hidden mb-6">
                  <div 
                    className="h-full bg-gradient-to-r from-brand-cobalt via-purple-600 to-emerald-500 transition-all duration-500" 
                    style={{ 
                      width: 
                        escrowProgressState === 'ready' ? '0%' :
                        escrowProgressState === 'depositing' ? '25%' :
                        escrowProgressState === 'locked' ? '50%' :
                        escrowProgressState === 'reviewing' ? '75%' : '100%'
                    }}
                  />
                </div>

                {/* Simulated Logs Terminal Console */}
                <div className="font-mono text-[10.5px] bg-[#0A2540] text-emerald-400 p-4 rounded-xl border border-white/5 min-h-[160px] flex flex-col justify-between leading-normal shadow-inner relative overflow-hidden">
                  <div className="absolute top-2 right-3 flex gap-1">
                    <div className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                    <div className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                    <div className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  </div>

                  <div className="space-y-1.5 text-left select-text">
                    <div className="text-[#94A3B8] font-semibold flex items-center gap-1.5 border-b border-white/5 pb-1 mb-2">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                      <span>Console Logs (Arbitrum One Devnet)</span>
                    </div>

                    <div>&gt; Connection status: <span className={activeWallet ? "text-emerald-300" : "text-amber-300"}>{activeWallet ? "ESTABLISHED" : "AWAITING_WALLET_SIGNATURE"}</span></div>
                    
                    {escrowProgressState !== 'ready' && (
                      <div className="text-blue-300">&gt; escrowVaultLock({selectedAssetMeta.price} USDC, "{selectedAssetMeta.creator}")...</div>
                    )}
                    {simulatedTxHash && (
                      <div className="text-purple-300">&gt; Tx Locked: <span className="underline select-all">{simulatedTxHash}</span></div>
                    )}
                    {escrowProgressState === 'reviewing' && (
                      <div className="text-amber-300">&gt; [AI matching Engine] Fetching IPFS chunk fingerprint: "{selectedAssetMeta.ipfs}"</div>
                    )}
                    {escrowProgressState === 'completed' && (
                      <>
                        <div className="text-amber-300">&gt; [AI matching Engine] Hash matched correctly. Certificate fingerprint mint completed.</div>
                        <div className="text-emerald-300 font-bold">&gt; ERC-721 Proof-of-Ownership Minted on Avalanche C-Chain! ID #NFT-{(Math.floor(Math.random() * 8999) + 1000)}</div>
                        <div className="text-[#00D4B2] font-extrabold">&gt; Escrow funds unlocked! {selectedAssetMeta.price} USDC transfer successful to freelancer {selectedAssetMeta.creator}.</div>
                      </>
                    )}

                    {escrowFeedbackMessage && (
                      <div className="mt-3 bg-white/5 border border-white/10 p-2 rounded-lg text-white font-sans text-xs flex items-start gap-2 animate-fadeIn">
                        <Info className="w-3.5 h-3.5 text-[#00D4B2] shrink-0 mt-0.5" />
                        <span className="leading-snug">{escrowFeedbackMessage}</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Control Action Buttons */}
              <div className="mt-6 flex flex-wrap gap-3">
                {escrowProgressState === 'ready' && (
                  <button
                    id="btn-sandbox-deposit"
                    type="button"
                    onClick={startSandboxEscrowFlow}
                    className="py-3 px-6 bg-brand-cobalt hover:bg-[#0042D0] text-white rounded-xl text-xs font-bold transition-all hover:shadow-lg hover:shadow-[#0052FF]/15 active:scale-95 cursor-pointer flex items-center gap-1.5"
                  >
                    <Lock className="w-4 h-4" />
                    <span>{lang === 'VN' ? `Ký quỹ ${selectedAssetMeta.price} USDC` : `Lock ${selectedAssetMeta.price} USDC Escrow`}</span>
                  </button>
                )}

                {escrowProgressState === 'locked' && (
                  <button
                    id="btn-sandbox-verify"
                    type="button"
                    onClick={simulateFreelancerSubmission}
                    className="py-3 px-6 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold transition-all hover:shadow-lg hover:shadow-purple-600/15 active:scale-95 cursor-pointer flex items-center gap-1.5 relative"
                  >
                    <Send className="w-4 h-4" />
                    <span>{lang === 'VN' ? "Lập trình viên bàn giao file + Xác thực AI" : "Freelancer Delivers Asset & Trigger AI verification"}</span>
                  </button>
                )}

                {escrowProgressState === 'completed' && (
                  <div className="flex gap-2.5 w-full sm:w-auto">
                    <button
                      id="btn-sandbox-download-nft"
                      type="button"
                      onClick={() => alert(lang === 'VN' ? `Bắt đầu tải file lưu trữ từ IPFS hash: ${selectedAssetMeta.ipfs}` : `Downloading secure deliverable from decentralized IPFS path: ${selectedAssetMeta.ipfs}`)}
                      className="flex-1 sm:flex-none py-3 px-6 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      <Award className="w-4 h-4 animate-bounce" />
                      <span>{lang === 'VN' ? "Tải File (Bảo chứng IPFS)" : "Download Safe Source"}</span>
                    </button>
                  </div>
                )}
                
                {(!activeWallet) && (
                  <span className="text-[11px] text-amber-600 dark:text-amber-400 flex items-center gap-1 font-semibold">
                    <Info className="w-3.5 h-3.5 shrink-0" />
                    <span>{lang === 'VN' ? "Cần kết nối ví giả định ở góc phải để mở khóa nút bấm." : "Please click Connect Sandbox Wallet in the upper right quadrant."}</span>
                  </span>
                )}
              </div>

            </div>

          </div>
        </motion.div>

        {/* ── 3.4 FEATURE COMPARISON TABLE ── */}
        <motion.div 
          variants={fadeUp}
          className="mb-24 overflow-hidden border border-border-primary rounded-3xl bg-bg-card shadow-sm"
        >
          <div className="p-6 border-b border-border-primary bg-bg-secondary/40 text-left">
            <h3 className="text-lg font-extrabold text-text-primary tracking-tight">
              {text.compareTitle}
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-border-primary bg-bg-secondary/20">
                  <th className="p-4 sm:p-5 text-xs font-extrabold text-text-muted uppercase tracking-wider w-2/5">
                    {lang === 'VN' ? 'Gói quyền lợi / Tính năng kỹ thuật' : 'Strategic SLA Matrix'}
                  </th>
                  <th className="p-4 sm:p-5 text-xs font-extrabold text-[#10B981] uppercase tracking-wider text-center">
                    Freelancer
                  </th>
                  <th className="p-4 sm:p-5 text-xs font-extrabold text-brand-cobalt uppercase tracking-wider text-center">
                    Buyer / Startup
                  </th>
                  <th className="p-4 sm:p-5 text-xs font-extrabold text-purple-600 uppercase tracking-wider text-center bg-brand-cobalt/[0.01]">
                    Pro / DAO / Unit
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-primary/60 text-xs">
                {itemsCompare.map((item, idx) => (
                  <tr key={idx} className="hover:bg-bg-secondary/30 transition-colors">
                    <td className="p-4 sm:p-5 font-bold text-text-primary">
                      {lang === 'VN' ? item.nameVN : item.nameEN}
                    </td>
                    <td className="p-4 sm:p-5 text-center text-text-muted font-medium">
                      {item.f[0]}
                    </td>
                    <td className="p-4 sm:p-5 text-center text-brand-cobalt font-bold">
                      {item.f[1]}
                    </td>
                    <td className="p-4 sm:p-5 text-center text-purple-600 font-extrabold bg-brand-cobalt/[0.01]">
                      {item.f[2]}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </motion.div>

        {/* ── 3.5 TRUST & TRANSPARENCY SECTION ── */}
        <motion.div 
          variants={fadeUp}
          className="mb-24 p-8 border border-border-primary rounded-3xl bg-[#0A2540] text-left relative overflow-hidden"
        >
          <div className="absolute top-[-50px] right-[-50px] w-64 h-64 rounded-full bg-[#0052FF]/10 blur-[80px]" />
          
          <div className="max-w-2xl text-left mb-10">
            <span className="text-[10px] font-mono font-black text-[#0052FF] tracking-widest uppercase bg-white/5 px-3 py-1 rounded-full">Web3 Core Principles</span>
            <h3 className="text-xl sm:text-2xl font-black text-white mt-3" style={{ fontFamily: 'var(--font-heading)' }}>
              {text.trustTitle}
            </h3>
            <p className="text-xs text-white/75 mt-1.5 leading-relaxed">
              {text.trustSub}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {[
              {
                icon: <Lock className="w-5 h-5 text-emerald-400" />,
                titleVN: "Không Giữ Tiền Bạn (Non-Custodial)",
                titleEN: "Non-Custodial Authority",
                descVN: "Tiền của quý khách luôn khóa an toàn trên hợp đồng thông minh, không thuộc sở hữu của nền tảng.",
                descEN: "Capital remains strictly within decentralized code, never pooled into personal systems."
              },
              {
                icon: <ShieldCheck className="w-5 h-5 text-blue-400" />,
                titleVN: "Smart Contract Minh Bạch",
                titleEN: "Verifiable Audit Trail",
                descVN: "Audit chặt chẽ bởi CertiK, tích hợp cơ chế hoàn trả tối giản, ngăn chặn rủi ro gian lận.",
                descEN: "Security-audited smart codes with standard arbitration safeguards embedded natively."
              },
              {
                icon: <Award className="w-5 h-5 text-purple-400" />,
                titleVN: "Bản Quyền On-Chain Toàn Diện",
                titleEN: "Sovereign NFT Cert",
                descVN: "Mỗi giao dịch kết thúc tặng 1 chứng chỉ NFT (ERC-721) khẳng định pháp lý bản quyền vĩnh viễn.",
                descEN: "Get cryptographic ownership transfers immediately upon final escrow settlement."
              },
              {
                icon: <Globe className="w-5 h-5 text-amber-400" />,
                titleVN: "Khớp lệnh tối ưu Gas Việt Nam",
                titleEN: "Vietnam Native Optimization",
                descVN: "Tích hợp Arbitrum L2 và BNB Chain phí gas chỉ ~0.001$, thích hợp quy mô thị trường nội địa.",
                descEN: "Deployed on Arbitrum layer-2 framework, slashing network gas expenses to standard zero cents."
              }
            ].map((box, i) => (
              <div key={i} className="flex flex-col p-5 bg-white/5 rounded-2xl border border-white/10 hover:border-white/20 transition-all">
                <div className="mb-3.5 w-9 h-9 rounded-xl bg-white/5 flex items-center justify-center border border-white/10">
                  {box.icon}
                </div>
                <h4 className="text-xs font-extrabold text-white">
                  {lang === 'VN' ? box.titleVN : box.titleEN}
                </h4>
                <p className="text-[11px] text-white/60 leading-relaxed mt-2.5">
                  {lang === 'VN' ? box.descVN : box.descEN}
                </p>
              </div>
            ))}
          </div>
        </motion.div>

        {/* ── 3.6 FAQ ACCORDION ── */}
        <motion.div 
          variants={fadeUp}
          className="max-w-3xl mx-auto text-left mb-16"
        >
          <div className="text-center mb-10">
            <h3 className="text-xl sm:text-2xl font-black text-text-primary tracking-tight" style={{ fontFamily: 'var(--font-heading)' }}>
              {text.faqTitle}
            </h3>
            <p className="text-xs text-text-muted mt-2">
              {text.faqSub}
            </p>
          </div>

          <div className="space-y-3.5">
            {faqs.map((faq, idx) => {
              const isExpanded = expandedFaqId === idx;
              return (
                <div 
                  id={`faq-item-${idx}`}
                  key={idx} 
                  className="bg-bg-card border border-border-primary rounded-2xl overflow-hidden transition-all duration-200"
                >
                  <button
                    id={`btn-faq-toggle-${idx}`}
                    type="button"
                    onClick={() => setExpandedFaqId(isExpanded ? null : idx)}
                    className="w-full flex items-center justify-between p-4 sm:p-5 text-left font-bold text-xs sm:text-sm text-text-primary hover:text-brand-cobalt transition-colors focus:none cursor-pointer"
                  >
                    <span>{faq.q}</span>
                    <ChevronDown className={`w-4 h-4 text-text-muted shrink-0 transition-transform duration-200 ${isExpanded ? 'rotate-180 text-brand-cobalt' : ''}`} />
                  </button>

                  <AnimatePresence initial={false}>
                    {isExpanded && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.2 }}
                      >
                        <div className="p-4 sm:p-5 pt-0 border-t border-border-primary/45 text-xs text-text-muted leading-relaxed">
                          {faq.a}
                         </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        </motion.div>

        {/* ── 3.7 FINAL CTA ── */}
        <motion.div 
          variants={fadeUp}
          className="text-center max-w-xl mx-auto py-6 bg-gradient-to-r from-[#0052FF]/6 via-brand-cobalt/[0.02] to-purple-500/[0.04] p-8 border border-brand-cobalt/15 rounded-3xl relative overflow-hidden"
        >
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-48 h-48 bg-brand-cobalt/5 blur-3xl pointer-events-none" />
          <h3 className="text-lg sm:text-xl font-bold text-text-primary tracking-tight">
            {lang === 'VN' ? "Bắt Đầu Giao Dịch Không Trung Gian Thử Nghiệm" : "Initiate Trustless Transactions Today"}
          </h3>
          <p className="text-xs text-text-muted mt-2 leading-relaxed">
            {lang === 'VN' 
              ? "Tham gia mạng lưới freelancer hàng đầu Việt Nam. Kết nối MetaMask hoặc bất kỳ ví Web3 hỗ trợ EVM." 
              : "Connect with verified Vietnamese experts under secure cryptographically assured conditions."}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <button
              id="btn-final-cta-wallet"
              type="button"
              onClick={() => setCurrentView('register')}
              className="py-2.5 px-5 bg-brand-cobalt hover:bg-[#0042D0] text-white rounded-xl text-xs font-bold transition-all active:scale-95 cursor-pointer flex items-center gap-1.5 shadow-md shadow-[#0052FF]/10 hover:shadow-[#0052FF]/15"
            >
              <Zap className="w-3.5 h-3.5" />
              <span>{lang === 'VN' ? "Kết nối ví tức thì" : "Instant Wallet Handshake"}</span>
            </button>
            <button
              id="btn-final-cta-back"
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              className="py-2.5 px-4 bg-bg-secondary hover:bg-bg-primary text-text-primary hover:text-brand-cobalt border border-border-primary rounded-xl text-xs font-bold transition-all active:scale-95 cursor-pointer"
            >
              {lang === 'VN' ? "Trở lên đầu trang" : "Return to Top"}
            </button>
          </div>
        </motion.div>

      </div>
    </motion.section>
  );
}
