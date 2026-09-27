"use client";

import React from 'react';
import { motion, Variants } from 'motion/react';
import { Cpu, Award, Lock, FileText } from 'lucide-react';

interface HowItWorksSectionProps {
  lang: 'VN' | 'EN';
}

const HOW_STEPS_EN = [
  { num: '01', icon: <FileText className="w-5 h-5" />, title: 'Publish Digital Assets', desc: 'Upload source code, design, or audio tracking. The system auto-generates cryptographic fingerprints to IPFS registries.' },
  { num: '02', icon: <Cpu className="w-5 h-5" />, title: 'Automated AI Matching', desc: 'FAISS + Sentence-BERT leverages deep semantic vector similarity to seamlessly pair buyers and sellers.' },
  { num: '03', icon: <Lock className="w-5 h-5" />, title: 'Smart Contract Escrow', desc: 'Funds are held in custom trust vaults, guaranteeing immediate automated disbursements upon confirmation.' },
  { num: '04', icon: <Award className="w-5 h-5" />, title: 'NFT Ownership Mint', desc: 'Permanently records pure asset rights as an ERC-721 token on absolute Avalanche ledger registers.' },
];

const HOW_STEPS_VN = [
  { num: '01', icon: <FileText className="w-5 h-5" />, title: 'Đăng tài sản số', desc: 'Upload source code, design, hoặc nhạc. Hệ thống tự sinh fingerprint và lưu hash lên IPFS.' },
  { num: '02', icon: <Cpu className="w-5 h-5" />, title: 'AI Matching tự động', desc: 'FAISS + Sentence-BERT ghép cặp buyer và seller dựa trên vector tương đồng ngữ nghĩa.' },
  { num: '03', icon: <Lock className="w-5 h-5" />, title: 'Smart Contract Escrow', desc: 'Thanh toán được khoá trong smart contract. Giải ngân tự động khi cả hai bên xác nhận.' },
  { num: '04', icon: <Award className="w-5 h-5" />, title: 'NFT Ownership Mint', desc: 'Chứng chỉ ERC-721 được mint trên Avalanche C-Chain, ghi nhận quyền sở hữu vĩnh viễn.' },
];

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

const fadeUp: Variants = {
  hidden: { opacity: 0, y: 24 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.65, ease: [0.215, 0.61, 0.355, 1] }
  }
};

export default function HowItWorksSection({ lang }: HowItWorksSectionProps) {
  const steps = lang === 'EN' ? HOW_STEPS_EN : HOW_STEPS_VN;

  return (
    <motion.section 
      variants={staggerContainer} 
      initial="hidden" 
      whileInView="visible" 
      viewport={{ once: true, margin: '-80px' }}
      className="py-20 bg-bg-primary select-none text-left" 
      id="solutions"
    >
      <div className="max-w-[1280px] mx-auto px-6 sm:px-8">
        <motion.div variants={fadeUp} className="mb-14">
          <span className="text-xs font-bold text-[#0052FF] uppercase tracking-wider">
            {lang === 'EN' ? 'Operational Flow' : 'Cách hoạt động'}
          </span>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-text-primary tracking-tight mt-2 max-w-lg font-heading">
            {lang === 'EN' ? 'Trade digital products, completed in 4 steps' : 'Giao dịch tài sản số, hoàn chỉnh trong 4 bước'}
          </h2>
        </motion.div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {steps.map((step, i) => (
            <motion.div 
              key={step.num} 
              variants={fadeUp}
              className="group relative flex flex-col p-6 rounded-2xl bg-bg-card border border-border-primary hover:border-[#0052FF]/30 hover:shadow-[0_8px_24px_rgba(0,82,255,0.06)] transition-all duration-300"
            >
              {i < steps.length - 1 && (
                <div className="hidden lg:block absolute top-[2.6rem] right-[-1.5rem] w-6 border-t border-dashed border-border-primary z-10" />
              )}
              <div className="flex items-center justify-between mb-4">
                <div className="w-10 h-10 rounded-xl bg-[#0052FF]/10 flex items-center justify-center text-[#0052FF]">
                  {step.icon}
                </div>
                <span className="text-3xl font-bold text-border-primary font-mono select-none">{step.num}</span>
              </div>
              <h3 className="text-sm font-bold text-text-primary mb-2">{step.title}</h3>
              <p className="text-xs text-text-muted leading-relaxed">{step.desc}</p>
            </motion.div>
          ))}
        </div>
      </div>
    </motion.section>
  );
}
