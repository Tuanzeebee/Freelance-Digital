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
    { icon: <ShieldCheck className="w-5 h-5" />, title: 'Ký quỹ đến khi nghiệm thu', desc: 'Tiền được giữ lại và chỉ chuyển cho người bán khi bạn xác nhận bàn giao.' },
    { icon: <Award className="w-5 h-5" />, title: 'Bản ghi sở hữu', desc: 'Mã băm của gói ghi trên Avalanche Fuji, ai cũng đọc được. Bản ghi không chứng minh ai là tác giả.' },
    { icon: <Cpu className="w-5 h-5" />, title: 'AI Matching', desc: 'Gợi ý freelancer theo kỹ năng và kinh nghiệm, hỗ trợ tiếng Việt.' },
    { icon: <CheckCircle2 className="w-5 h-5" />, title: 'Đối chiếu trùng lặp', desc: 'Chặn gói giống hệt một tài sản khác. Bản đã sửa chưa phát hiện được.' },
  ];

  const cards_EN = [
    { icon: <ShieldCheck className="w-5 h-5" />, title: 'Escrow until acceptance', desc: 'Funds are held and only released to the seller once you accept the delivery.' },
    { icon: <Award className="w-5 h-5" />, title: 'Ownership record', desc: 'The bundle hash is recorded on Avalanche Fuji for anyone to read. It does not prove who the author is.' },
    { icon: <Cpu className="w-5 h-5" />, title: 'AI Matching', desc: 'Suggests freelancers by skills and experience, Vietnamese supported.' },
    { icon: <CheckCircle2 className="w-5 h-5" />, title: 'Duplicate comparison', desc: 'Blocks a bundle identical to another asset. Modified copies are not detected yet.' },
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
            {lang === 'EN' ? 'How Prova works' : 'Prova hoạt động thế nào'}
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
