"use client";

import React from 'react';
import { motion, Variants } from 'motion/react';
import { ShieldCheck, Award, Cpu, CheckCircle2 } from 'lucide-react';

interface TrustSectionProps {
  lang: 'VN' | 'EN';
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

const fadeUp: Variants = {
  hidden: { opacity: 0, y: 24 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.65, ease: [0.215, 0.61, 0.355, 1] }
  }
};

export default function TrustSection({ lang }: TrustSectionProps) {
  const cards_VN = [
    { icon: <ShieldCheck className="w-5 h-5" />, title: 'Smart Contract Secured', desc: 'Ký quỹ tự động, thanh toán minh bạch, không cần trung gian.' },
    { icon: <Award className="w-5 h-5" />, title: 'NFT Ownership Verified', desc: 'Bản quyền số hóa thông tin minh bạch, chứng minh nguồn gốc sở hữu.' },
    { icon: <Cpu className="w-5 h-5" />, title: 'AI Matching Powered', desc: 'Thuật toán ghép cặp tự động dựa trên độ tương thích kỹ năng ngữ nghĩa.' },
    { icon: <CheckCircle2 className="w-5 h-5" />, title: '10,000+ Completed', desc: 'Dự án hoàn thành thực tế và được xác minh on-chain.' },
  ];

  const cards_EN = [
    { icon: <ShieldCheck className="w-5 h-5" />, title: 'Smart Contract Secured', desc: 'Automated escrow, transparent billing without trust intermediaries.' },
    { icon: <Award className="w-5 h-5" />, title: 'NFT Ownership Verified', desc: 'Immutable design licenses guarantee legal origin of ownership.' },
    { icon: <Cpu className="w-5 h-5" />, title: 'AI Matching Powered', desc: 'FAISS + Sentence-BERT semantic models pair pure skilled candidates.' },
    { icon: <CheckCircle2 className="w-5 h-5" />, title: '10,000+ Completed', desc: 'Absolute project deliveries archived on distributed chains.' },
  ];

  const cards = lang === 'EN' ? cards_EN : cards_VN;

  return (
    <motion.section 
      variants={staggerContainer} 
      initial="hidden" 
      whileInView="visible" 
      viewport={{ once: true, margin: '-80px' }}
      className="bg-[#0A2540] text-white py-14 border-t border-white/5 select-none text-left scroll-mt-24"
      id="escrow"
    >
      <div className="max-w-[1280px] mx-auto px-6 sm:px-8">
        <motion.div variants={fadeUp} className="text-center mb-10">
          <span className="text-[11px] font-extrabold tracking-widest text-[#0052FF] uppercase bg-white/5 py-1.5 px-4 rounded-full">
            Enterprise Trust Stack
          </span>
          <h2 className="text-xl font-bold mt-3 text-white">
            {lang === 'EN' ? 'Absolute Legal Sourcing Commitments' : 'Cam kết Tính chuẩn xác và An toàn pháp lý'}
          </h2>
        </motion.div>
        
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
          {cards.map(({ icon, title, desc }) => (
            <motion.div key={title} variants={fadeUp} className="flex gap-4 items-start">
              <div className="w-10 h-10 rounded-xl bg-white/5 flex items-center justify-center text-[#0052FF] shrink-0 border border-white/10">
                {icon}
              </div>
              <div>
                <div className="text-sm font-bold text-white mb-1">{title}</div>
                <div className="text-xs text-white/60 leading-relaxed">{desc}</div>
              </div>
            </motion.div>
          ))}
        </div>
      </div>
    </motion.section>
  );
}
