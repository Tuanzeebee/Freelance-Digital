"use client";

import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ChevronLeft, ChevronRight, Quote, Star } from 'lucide-react';

interface Testimonial {
  name: string;
  role: { VN: string; EN: string };
  company: string;
  avatarBg: string;
  avatarText: string;
  metric: string;
  metricLabel: { VN: string; EN: string };
  rating: number;
  type: 'freelancer' | 'business';
  feedback: { VN: string; EN: string };
}

const TESTIMONIALS: Testimonial[] = [
  {
    name: 'Nguyễn Minh Anh',
    role: { VN: 'CTO & Đồng sáng lập', EN: 'CTO & Co-founder' },
    company: 'Veloce FinTech',
    avatarBg: 'from-blue-500 to-indigo-600',
    avatarText: 'MA',
    metric: '3.5s Settlement',
    metricLabel: { VN: 'Tốc độ thanh toán tức thì', EN: 'Instant settlement latency' },
    rating: 5,
    type: 'business',
    feedback: {
      VN: 'Tôi đã thử nghiệm dùng Smart Escrow của FDASmart để thuê đội ngũ phát triển Web3 của mình. Mọi quy trình ký quỹ và giải ngân đều tự động hóa. Khi code hoàn thành, node kiểm duyệt xác minh là tiền về ví freelancer ngay lập tức!',
      EN: 'We executed critical Web3 deliverables through FDASmart\'s smart escrow. All settlement terms were programmatically enforced. The moment code was verified, the escrow instantly disbursed USDC to our developers.'
    }
  },
  {
    name: 'Trần Hoàng Sơn',
    role: { VN: 'Chuyên gia Kiểm duyệt hợp đồng', EN: 'Senior Smart Contract Auditor' },
    company: 'Independent Auditor',
    avatarBg: 'from-emerald-500 to-teal-600',
    avatarText: 'HS',
    metric: '$12k+ Earned',
    metricLabel: { VN: 'Thu nhập qua FDASmart', EN: 'Total income via platform' },
    rating: 5,
    type: 'freelancer',
    feedback: {
      VN: 'Điều tuyệt vời nhất của FDASmart là tôi không bao giờ phải lo lắng về việc nợ lương. Hợp đồng thông minh lưu giữ quỹ và hệ thống AI kết nối đúng đối tác doanh nghiệp thực phẩm với yêu cầu rõ ràng.',
      EN: 'Decentralized trust means no chasing paychecks. The Solidity contract holds the escrow, and the AI matching matched me with high-caliber tech leaders dynamically. Truly game-changing for web3 developers.'
    }
  },
  {
    name: 'Sarah Jenkins',
    role: { VN: 'Trưởng bộ phận Sản phẩm', EN: 'VP of Product' },
    company: 'HyperChain Labs',
    avatarBg: 'from-purple-500 to-pink-600',
    avatarText: 'SJ',
    metric: '98% Match Rate',
    metricLabel: { VN: 'Tỷ lệ so khớp AI phù hợp', EN: 'Success matchmaking rate' },
    rating: 5,
    type: 'business',
    feedback: {
      VN: 'Hệ thống so khớp ngữ nghĩa dựa trên FAISS + Sentence-BERT thực sự kinh ngạc. Chúng tôi tìm thấy một kỹ sư bảo mật hoàn chỉnh trong vòng chưa đầy 12 giờ. Chữ ký số IPFS bảo vệ tuyệt đối bản quyền thiết kế.',
      EN: 'Their Sentence-BERT semantic matchmaker is astonishing. We sourced a compliance specialist in under 12 hours. The automated IPFS proof-of-work fingerprinting guarantees pure design copyright.'
    }
  },
  {
    name: 'Lê Thị Thanh Mai',
    role: { VN: 'Trưởng nhóm Thiết kế UI & 3D', EN: 'Lead UI/UX & 3D Artist' },
    company: 'Infinite Studio VN',
    avatarBg: 'from-amber-500 to-orange-600',
    avatarText: 'TM',
    metric: '100% IPFS Secured',
    metricLabel: { VN: 'Hạ tầng lưu trữ phi tập trung', EN: 'Decentralized secure storage' },
    rating: 5,
    type: 'freelancer',
    feedback: {
      VN: 'Lần đầu tiên tác phẩm thiết kế 3D của tôi được đính kèm fingerprint mã hóa trực tiếp vào NFT trên Avalanche C-Chain. Khách hàng xem trước, duyệt qua, và nhận tiền trong chớp mắt hoàn toàn an toàn.',
      EN: 'My UI assets are fingerprint-encoded to an ERC-721 token on absolute blockchain registers. Direct on-chain peer-to-peer verification has streamlined my client billing completely.'
    }
  }
];

export default function TestimonialCarousel({ lang }: { lang: 'VN' | 'EN' }) {
  const [activeTab, setActiveTab] = useState<'all' | 'freelancer' | 'business'>('all');
  const [activeIdx, setActiveIdx] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [progress, setProgress] = useState(0);
  const [direction, setDirection] = useState<'left' | 'right'>('right');

  const filtered = TESTIMONIALS.filter(item => {
    if (activeTab === 'all') return true;
    return item.type === activeTab;
  });

  const handleNext = React.useCallback(() => {
    setDirection('right');
    setProgress(0);
    setActiveIdx(prev => (prev + 1) % filtered.length);
  }, [filtered.length]);

  const handlePrev = React.useCallback(() => {
    setDirection('left');
    setProgress(0);
    setActiveIdx(prev => (prev - 1 + filtered.length) % filtered.length);
  }, [filtered.length]);

  // Autoplay tracker
  useEffect(() => {
    if (isPaused) return;

    const timer = setInterval(() => {
      setProgress(p => {
        if (p >= 100) {
          handleNext();
          return 0;
        }
        return p + 1;
      });
    }, 60);

    return () => clearInterval(timer);
  }, [isPaused, filtered.length, activeIdx, handleNext]);

  const currentItem = filtered[activeIdx];

  if (!currentItem) return null;

  return (
    <div 
      className="w-full relative overflow-hidden"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
    >
      {/* Tab Filter buttons */}
      <div className="flex flex-wrap justify-center gap-2 mb-10">
        {[
          { key: 'all', VN: 'Tất cả ý kiến', EN: 'All Reviews' },
          { key: 'business', VN: 'Khách hàng Doanh nghiệp', EN: 'Business Clients' },
          { key: 'freelancer', VN: 'Freelancers Công nghệ', EN: 'Tech Freelancers' }
        ].map(tab => (
          <button
            key={tab.key}
            onClick={() => {
              setActiveTab(tab.key as 'all' | 'freelancer' | 'business');
              setActiveIdx(0);
              setProgress(0);
            }}
            className={`px-4 py-2 text-xs font-bold rounded-full border transition-all duration-300 relative overflow-hidden cursor-pointer ${
              activeTab === tab.key
                ? 'bg-brand-cobalt text-white border-brand-cobalt shadow-[0_4px_12px_rgba(0,82,255,0.2)]'
                : 'bg-bg-card border-border-primary text-text-muted hover:text-text-primary hover:border-text-primary/30'
            }`}
          >
            {lang === 'VN' ? tab.VN : tab.EN}
          </button>
        ))}
      </div>

      {/* Main Single Card Frame */}
      <div className="w-full max-w-4xl mx-auto px-4">
        <div className="relative bg-bg-card border border-border-primary rounded-3xl p-6 sm:p-10 shadow-[0_12px_40px_rgba(0,0,0,0.06)] overflow-hidden transition-colors duration-300">
          
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-blue-500 via-[#0052FF] to-[#00D4B2]" />

          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={currentItem.name + activeTab}
              initial={{ opacity: 0, x: direction === 'right' ? 40 : -40 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: direction === 'right' ? -40 : 40 }}
              transition={{ duration: 0.4, ease: [0.25, 1, 0.5, 1] }}
              className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center"
            >
              <div className="lg:col-span-4 flex flex-col items-center lg:items-start text-center lg:text-left gap-4 lg:border-r lg:border-border-primary lg:pr-8">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[10px] font-bold tracking-wider uppercase font-mono border border-emerald-500/20 select-none">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse inline-block" />
                  On-Chain Verified
                </div>

                <div className="mt-2">
                  <div className="text-3xl sm:text-4xl font-black text-text-primary tracking-tight font-mono bg-gradient-to-r from-[#0052FF] to-blue-500 bg-clip-text text-transparent">
                    {currentItem.metric}
                  </div>
                  <div className="text-[11px] font-semibold text-text-muted mt-1 uppercase tracking-wider leading-snug">
                    {lang === 'VN' ? currentItem.metricLabel.VN : currentItem.metricLabel.EN}
                  </div>
                </div>

                <div className="hidden sm:block text-[9px] font-mono text-text-muted/65 bg-bg-secondary p-2 rounded-lg border border-border-primary/50 w-full text-center">
                  <span className="text-[#0052FF]">PROVED ID:</span> {currentItem.name.slice(0, 3).toUpperCase()}-{currentItem.type.slice(0,3).toUpperCase()}-2026
                </div>
              </div>

              <div className="lg:col-span-8 flex flex-col gap-5 relative">
                <Quote className="absolute -top-6 -left-4 w-12 h-12 text-blue-500/10 stroke-[2.5] select-none pointer-events-none" />

                <div className="flex gap-1">
                  {[...Array(currentItem.rating)].map((_, i) => (
                    <Star key={i} className="w-4 h-4 text-amber-500 fill-amber-500" />
                  ))}
                </div>

                <p 
                  className="text-sm sm:text-base text-text-primary font-medium leading-relaxed italic relative z-10 text-left"
                  style={{ minHeight: '80px' }}
                >
                  &ldquo; {lang === 'VN' ? currentItem.feedback.VN : currentItem.feedback.EN} &rdquo;
                </p>

                <div className="flex items-center gap-3.5 mt-2">
                  <div className={`w-10 h-10 rounded-full bg-gradient-to-br ${currentItem.avatarBg} flex items-center justify-center text-white font-black text-xs font-mono shadow-md shadow-blue-500/10 shrink-0`}>
                    {currentItem.avatarText}
                  </div>
                  <div className="flex flex-col text-left">
                    <span className="text-xs sm:text-sm font-black text-text-primary">
                      {currentItem.name}
                    </span>
                    <span className="text-[11px] text-text-muted font-medium mt-0.5">
                      {lang === 'VN' ? currentItem.role.VN : currentItem.role.EN} • <span className="font-bold text-text-primary/70">{currentItem.company}</span>
                    </span>
                  </div>
                </div>
              </div>
            </motion.div>
          </AnimatePresence>

          <div className="flex items-center justify-between mt-8 pt-6 border-t border-border-primary/80">
            <div className="flex gap-1.5 select-none">
              {filtered.map((_, i) => (
                <button
                  key={i}
                  onClick={() => {
                    setDirection(i > activeIdx ? 'right' : 'left');
                    setActiveIdx(i);
                    setProgress(0);
                  }}
                  className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                    activeIdx === i ? 'w-6 bg-brand-cobalt' : 'w-1.5 bg-text-muted/40 hover:bg-text-muted/70'
                  }`}
                  aria-label={`Go to slide ${i + 1}`}
                />
              ))}
            </div>

            {isPaused && (
              <span className="text-[9px] font-mono text-amber-500/80 font-bold tracking-widest uppercase flex items-center gap-1">
                <span className="w-1 h-1 rounded-full bg-amber-500 animate-ping" /> PAUSED ON HOVER
              </span>
            )}

            <div className="flex items-center gap-2">
              <button
                onClick={handlePrev}
                className="w-8 h-8 rounded-full bg-bg-secondary hover:bg-bg-secondary/80 border border-border-primary hover:border-[#0052FF]/30 text-text-primary flex items-center justify-center transition-all duration-200 cursor-pointer active:scale-90"
                aria-label="Previous Slide"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                onClick={handleNext}
                className="w-8 h-8 rounded-full bg-bg-secondary hover:bg-bg-secondary/80 border border-border-primary hover:border-[#0052FF]/30 text-text-primary flex items-center justify-center transition-all duration-200 cursor-pointer active:scale-90"
                aria-label="Next Slide"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="absolute bottom-0 left-0 right-0 h-[2px] bg-border-primary/40">
            <div 
              className="h-full bg-brand-cobalt/85 transition-all duration-75 ease-linear"
              style={{ width: `${progress}%` }}
            />
          </div>

        </div>
      </div>
    </div>
  );
}
