"use client";

import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Shield, Cpu, CheckCircle2, Lock } from 'lucide-react';
import { LogoSVG } from './LogoSVG';

interface LoadingPageProps {
  lang: 'VN' | 'EN';
  onComplete?: () => void;
  contextMessage?: string;
  durationMs?: number;
}

export default function LoadingPage({ 
  lang, 
  onComplete, 
  contextMessage, 
  durationMs = 3500 
}: LoadingPageProps) {
  const isVN = lang === 'VN';
  const [progress, setProgress] = useState(0);
  const activeStep = progress < 25 ? 0 : progress < 55 ? 1 : progress < 85 ? 2 : 3;

  const steps = isVN ? [
    "Đang xác thực phiên đăng nhập và định danh bảo mật...",
    "Đang kiểm tra chữ ký số mật mã học...",
    "Đang thiết lập cổng kết nối bảo mật phi tập trung...",
    "Đang chuẩn bị nội dung hiển thị..."
  ] : [
    "Verifying session credentials and cryptographic signatures...",
    "Checking authorized decentralized registries...",
    "Establishing secure state gateway tunnels...",
    "Preparing your personalized interface layout..."
  ];

  useEffect(() => {
    // Progress counter animation
    const interval = setInterval(() => {
      setProgress((prev) => {
        if (prev >= 100) {
          clearInterval(interval);
          if (onComplete) {
            setTimeout(onComplete, 600);
          }
          return 100;
        }
        return prev + 1;
      });
    }, durationMs / 100);

    return () => clearInterval(interval);
  }, [durationMs, onComplete]);



  return (
    <div className="fixed inset-0 bg-bg-primary text-text-primary z-[9999] flex flex-col items-center justify-center p-6 select-none overflow-hidden transition-colors duration-350">
      
      {/* Dynamic Background Mesh Blobs */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden -z-10">
        <div className="absolute top-1/4 left-1/4 w-[350px] h-[350px] bg-brand-cobalt/5 rounded-full blur-[110px]" />
        <div className="absolute bottom-1/4 right-1/4 w-[400px] h-[400px] bg-emerald-500/3 rounded-full blur-[130px]" />
      </div>

      <div className="w-full max-w-md flex flex-col items-center text-center space-y-8">
        
        {/* Animated Main Logo Container with Rotating Boundary */}
        <div className="relative w-32 h-32 flex items-center justify-center">
          {/* Outer cryptographic status rings */}
          <motion.div 
            animate={{ rotate: 360 }}
            transition={{ repeat: Infinity, duration: 12, ease: "linear" }}
            className="absolute inset-0 rounded-full border-2 border-dashed border-border-primary"
          />

          <motion.div 
            animate={{ rotate: -360 }}
            transition={{ repeat: Infinity, duration: 20, ease: "linear" }}
            className="absolute inset-2 rounded-full border border-brand-cobalt/20 border-t-brand-cobalt/80 border-b-emerald-500/80"
          />

          {/* Core Central Logo with Gentle floating animation */}
          <motion.div
            animate={{ y: [-4, 4] }}
            transition={{ repeat: Infinity, repeatType: "reverse", duration: 3, ease: "easeInOut" }}
            className="w-20 h-20 bg-bg-card rounded-2xl border border-border-primary flex items-center justify-center shadow-lg relative"
          >
            <LogoSVG className="w-10 h-10 text-brand-cobalt" />
            
            {/* Pulsing micro status LED */}
            <span className="absolute -top-1 -right-1 flex h-3 w-3">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500"></span>
            </span>
          </motion.div>
        </div>

        {/* Headline block */}
        <div className="space-y-3">
          <span className="text-[10px] font-mono font-black uppercase tracking-widest text-[#0052FF] bg-[#0052FF]/8 px-3 py-1 rounded-full">
            {isVN ? "GIAO DỊCH BẢO MẬT" : "CRYPTOGRAPHIC PROTOCOL SECURED"}
          </span>
          <h2 className="text-xl sm:text-2xl font-black text-text-primary tracking-tight font-heading">
            {isVN ? "Đang xử lý yêu cầu của bạn" : "Processing your secure request"}
          </h2>
          <p className="text-xs text-text-muted font-medium max-w-xs mx-auto">
            {contextMessage || (isVN ? "Hệ thống đang thiết lập môi trường bảo chứng tin cậy." : "Setting up the on-chain decentralized escrow environment.")}
          </p>
        </div>

        {/* Dynamic Step Updates with elegant text cross-fade */}
        <div className="h-12 flex items-center justify-center w-full bg-bg-secondary/40 border border-border-primary/50 rounded-2xl px-4 py-2 relative overflow-hidden">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeStep}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.35 }}
              className="text-xs text-text-primary/90 font-bold font-sans flex items-center justify-center gap-2"
            >
              <Cpu className="w-4 h-4 text-[#0052FF] animate-pulse shrink-0" />
              <span>{steps[activeStep]}</span>
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Premium Numeric Progress Layout */}
        <div className="w-full space-y-2">
          <div className="flex items-center justify-between text-xs font-bold text-text-muted">
            <span className="flex items-center gap-1.5 uppercase font-mono tracking-wider text-[10px]">
              <Lock className="w-3 h-3 text-emerald-500" /> Secure Loading State
            </span>
            <span className="font-mono text-text-primary font-extrabold">{progress}%</span>
          </div>
          <div className="h-2 bg-border-primary rounded-full overflow-hidden p-[2px]">
            <motion.div 
              className="h-full bg-gradient-to-r from-brand-cobalt to-[#00D4B2] rounded-full"
              style={{ width: `${progress}%` }}
              transition={{ ease: "linear" }}
            />
          </div>
        </div>

        {/* Minimalist Trust Seals Footer */}
        <div className="pt-4 flex items-center justify-center gap-6 text-[10px] text-text-muted/75 font-mono select-none">
          <div className="flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
            <span>OpenZeppelin Guard</span>
          </div>
          <span>•</span>
          <div className="flex items-center gap-1.5">
            <Shield className="w-3.5 h-3.5 text-[#0052FF]" />
            <span>AVAX Ledger</span>
          </div>
        </div>

      </div>
    </div>
  );
}
