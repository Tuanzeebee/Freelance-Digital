"use client";

import React from 'react';
import { motion, Variants } from 'motion/react';
import NFT3DShowcase from '../presentation/NFT3DShowcase';

interface ShowcaseSectionProps {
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

export default function ShowcaseSection({ lang }: ShowcaseSectionProps) {
  return (
    <motion.section 
      variants={staggerContainer} 
      initial="hidden" 
      whileInView="visible" 
      viewport={{ once: true, margin: '-80px' }}
      className="py-20 bg-bg-secondary select-none border-t border-border-primary overflow-visible animate-fadeIn scroll-mt-24"
      id="products"
    >
      <div className="max-w-[1280px] mx-auto px-6 sm:px-8 overflow-visible">
        <motion.div variants={fadeUp} className="text-center max-w-2xl mx-auto mb-10">
          <span className="text-xs font-bold text-[#0052FF] uppercase tracking-wider">
            {lang === 'VN' ? 'Chứng chỉ On-Chain Thực tế' : 'Real-time On-chain Proof of Work'}
          </span>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-text-primary tracking-tight mt-2 font-heading">
            {lang === 'VN' 
              ? 'Minh họa tài sản số được mint dạng ERC-721' 
              : 'Interactive NFT Deliverables Showcase'}
          </h2>
          <p className="text-xs sm:text-sm text-text-muted mt-2 max-w-lg mx-auto">
            {lang === 'VN'
              ? 'Mỗi sản phẩm bàn giao thành công đều được biến đổi thành NFT bảo vệ bản quyền, lưu trữ phi tập trung trên IPFS và Avalanche C-Chain.'
              : 'Every validated workspace delivery secures absolute copyright as an ERC-721 token fingerprint backed by distributed IPFS registries.'}
          </p>
        </motion.div>
        
        {/* The interactive 3D showcase */}
        <NFT3DShowcase lang={lang} />
      </div>
    </motion.section>
  );
}
