"use client";

import React from 'react';
import { motion, Variants } from 'motion/react';

interface MetricsSectionProps {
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

export default function MetricsSection({ lang }: MetricsSectionProps) {
  const metrics_VN = [
    ['$12.4M', 'Tổng khối lượng giao dịch'],
    ['10,000+', 'Dự án được bảo chứng'],
    ['8,500+', 'Freelancers đã xác minh'],
    ['98.6%', 'Độ hài lòng người dùng'],
  ];

  const metrics_EN = [
    ['$12.4M', 'Total Transaction Volume'],
    ['10,000+', 'Secured Protected Deliveries'],
    ['8,500+', 'Verified Active Talents'],
    ['98.6%', 'User Satisfaction Index'],
  ];

  const metrics = lang === 'EN' ? metrics_EN : metrics_VN;

  return (
    <motion.section 
      variants={staggerContainer} 
      initial="hidden" 
      whileInView="visible" 
      viewport={{ once: true, margin: '-80px' }}
      className="py-20 bg-bg-primary select-none text-left scroll-mt-24"
      id="dashboard"
    >
      <div className="max-w-[1280px] mx-auto px-6 sm:px-8">
        <motion.div variants={fadeUp} className="max-w-[560px] mb-14">
          <span className="text-xs font-bold text-[#0052FF] uppercase tracking-wider">
            {lang === 'EN' ? 'Infrastructure & High-speed Performance' : 'Hạ tầng & Hiệu suất'}
          </span>
          <h2 className="text-2xl sm:text-3xl font-black text-text-primary tracking-tight mt-2 font-heading">
            {lang === 'EN' 
              ? 'Trusted completely by elite remote squads and global agencies' 
              : 'Được tin cậy bởi hàng nghìn freelancer và doanh nghiệp công nghệ'}
          </h2>
        </motion.div>
        
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-8 md:gap-12">
          {metrics.map(([val, label]) => (
            <motion.div key={label} variants={fadeUp} className="flex flex-col border-l-2 border-[#0052FF] pl-5">
              <span className="text-3xl sm:text-4xl font-extrabold tracking-tight text-text-primary font-mono">{val}</span>
              <span className="text-xs sm:text-sm font-semibold text-text-muted mt-2 uppercase tracking-wide">{label}</span>
            </motion.div>
          ))}
        </div>
      </div>
    </motion.section>
  );
}
