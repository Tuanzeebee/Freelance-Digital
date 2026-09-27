"use client";

import React from 'react';
import { motion, Variants } from 'motion/react';
import TestimonialCarousel from './TestimonialCarousel';

interface ReviewsSectionProps {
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

export default function ReviewsSection({ lang }: ReviewsSectionProps) {
  return (
    <motion.section 
      variants={staggerContainer} 
      initial="hidden" 
      whileInView="visible" 
      viewport={{ once: true, margin: '-80px' }}
      className="py-20 bg-bg-secondary select-none border-t border-b border-border-primary scroll-mt-24"
      id="reviews"
    >
      <div className="max-w-[1280px] mx-auto px-6 sm:px-8">
        <motion.div variants={fadeUp} className="text-center max-w-2xl mx-auto mb-14">
          <span className="text-xs font-bold text-[#0052FF] uppercase tracking-wider font-body">
            {lang === 'VN' ? 'Đánh giá từ cộng đồng' : 'Community Reviews'}
          </span>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-text-primary tracking-tight mt-2 font-heading">
            {lang === 'VN' 
              ? 'Nhận xét từ các đối tác & lập trình viên hàng đầu' 
              : 'Highly trusted by premium tech leaders & builders'}
          </h2>
        </motion.div>
        
        <TestimonialCarousel lang={lang} />
      </div>
    </motion.section>
  );
}
