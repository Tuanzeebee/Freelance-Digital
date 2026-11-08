"use client";

import React, { useState, useEffect } from 'react';
import { motion, Variants } from 'motion/react';
import { CheckCircle2, ArrowRight } from 'lucide-react';

interface HeroSectionProps {
  lang: 'VN' | 'EN';
  onGetStarted?: () => void;
  onLearnMore?: () => void;
}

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

export default function HeroSection({ lang, onGetStarted, onLearnMore }: HeroSectionProps) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    let active = true;
    window.requestAnimationFrame(() => {
      if (active) {
        setMounted(true);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  return (
    <main id="aimatching" className="relative w-full min-h-[calc(100vh-120px)] flex flex-col justify-center overflow-hidden z-10 scroll-mt-24">
      <div className="absolute inset-0 w-full h-full overflow-hidden pointer-events-none -z-10 bg-bg-primary transition-colors duration-300">
        {mounted && (
          <video
            className="absolute inset-0 w-full h-full object-cover opacity-100"
            src="https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260518_003132_8b7edcb6-c64d-4a52-a9ca-879942e122ad.mp4"
            autoPlay
            muted
            loop
            playsInline
            preload="none"
          />
        )}
      </div>

      <div className="w-full max-w-[1280px] mx-auto px-6 sm:px-8 pt-10 pb-16">
        <motion.div 
          variants={staggerContainer}
          initial="hidden"
          animate="visible"
          className="flex flex-col items-start justify-center max-w-[640px]"
        >
          <motion.div 
            variants={staggerItem}
            className="flex flex-wrap items-center gap-2.5 mb-6"
          >
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-brand-cobalt/5 border border-brand-cobalt/15 text-brand-cobalt font-bold text-[11px] uppercase tracking-wider select-none transition-all">
              <CheckCircle2 className="w-4 h-4 text-brand-cobalt" />
              <span>
                {lang === 'EN' 
                  ? 'Public beta • Asset hashes on Avalanche'
                  : 'Bản beta • Mã băm tài sản ghi trên Avalanche'}
              </span>
            </div>
          </motion.div>

          <motion.h1 
            variants={staggerItem}
            id="hero-vietnam-headline"
            className="text-text-primary font-extrabold tracking-tight text-left leading-[1.12] mb-6 transition-colors duration-300 font-heading"
            style={{ 
              fontSize: 'clamp(2.5rem, 5.25vw, 3.8rem)',
              letterSpacing: '-0.025em'
            }}
          >
            {lang === 'EN' ? (
              <>
                Freelance Digital Assets
                <br />
                <span className="bg-gradient-to-r from-brand-cobalt to-text-primary bg-clip-text text-transparent transition-all">Transparent. Secure.</span>
                <br />
                <span className="text-brand-cobalt">Provable Ownership.</span>
              </>
            ) : (
              <>
                Freelance Digital Assets
                <br />
                <span className="bg-gradient-to-r from-brand-cobalt to-text-primary bg-clip-text text-transparent transition-all">Minh bạch. An toàn.</span>
                <br />
                <span className="text-brand-cobalt">Sở hữu có bằng chứng.</span>
              </>
            )}
          </motion.h1>

          <motion.p 
            variants={staggerItem}
            className="text-text-muted font-normal text-left mb-8 max-w-[530px] transition-colors duration-300 font-body"
            style={{
              fontSize: 'clamp(1rem, 2.5vw, 1.15rem)',
              lineHeight: '1.65'
            }}
          >
            {lang === 'EN' ? (
              <>
                A freelance and digital asset marketplace. <strong>AI Matching</strong> suggests freelancers who fit your job, VietQR payments are held in <strong>escrow</strong> until you accept the delivery, and each asset&apos;s hash is recorded on-chain as <strong>proof of ownership</strong>.
              </>
            ) : (
              <>
                Nền tảng freelance và giao dịch tài sản số. <strong>AI Matching</strong> gợi ý freelancer hợp với job của bạn, tiền thanh toán qua VietQR được <strong>giữ ký quỹ</strong> đến khi bạn nghiệm thu, và mã băm của từng tài sản được ghi lên blockchain làm <strong>bằng chứng sở hữu</strong>.
              </>
            )}
          </motion.p>

          <motion.div 
            variants={staggerItem}
            className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3.5 w-full sm:w-auto mb-10 select-none"
          >
            <a
              id="btn-main-primary"
              href="#register"
              onClick={(e) => {
                if (onGetStarted) {
                  e.preventDefault();
                  onGetStarted();
                }
              }}
              className="px-8 py-4 bg-brand-cobalt hover:bg-[#0042D0] text-white font-bold rounded-xl shadow-[0_10px_20px_rgba(0,82,255,0.15)] hover:shadow-[0_12px_24px_rgba(0,82,255,0.22)] transition-all duration-200 text-center text-sm tracking-wide flex items-center justify-center gap-2 group cursor-pointer"
            >
              <span>{lang === 'EN' ? 'Get started' : 'Bắt đầu ngay'}</span>
              <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
            </a>
            
            <a
              id="btn-main-secondary"
              href="#solutions"
              onClick={(e) => {
                if (onLearnMore) {
                  e.preventDefault();
                  onLearnMore();
                }
              }}
              className="px-8 py-4 bg-bg-card hover:bg-bg-secondary border border-border-primary hover:border-brand-cobalt/20 text-text-primary font-bold rounded-xl transition-all duration-200 text-center text-sm tracking-wide flex items-center justify-center cursor-pointer"
            >
              {lang === 'EN' ? 'Learn more' : 'Tìm hiểu thêm'}
            </a>
          </motion.div>

          <motion.div 
            variants={staggerItem}
            className="flex items-center gap-3 text-xs font-semibold text-text-primary/75 select-none bg-bg-card/85 border border-border-primary p-3 rounded-xl w-full max-w-[480px] shadow-sm transition-all duration-300 text-left"
          >
            <span className="flex h-2 w-2 relative">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
            </span>
            <span>
              {lang === 'EN' 
                ? 'Anyone can check an order or a case against the chain, no sign-in needed'
                : 'Ai cũng tra được lịch sử đơn hàng, vụ việc trên chain, không cần đăng nhập'}
            </span>
          </motion.div>
        </motion.div>
      </div>
    </main>
  );
}
