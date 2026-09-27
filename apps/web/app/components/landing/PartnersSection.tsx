"use client";

import React from 'react';
import { motion, Variants } from 'motion/react';
import { AvalancheIcon, ChainlinkIcon, IPFSIcon, OpenZeppelinIcon } from '../shared/LogoSVG';

interface PartnersSectionProps {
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

export default function PartnersSection({ lang }: PartnersSectionProps) {
  return (
    <motion.section
      variants={staggerContainer}
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, margin: "-120px" }}
      className="relative z-10 bg-bg-secondary border-y border-border-primary py-14 select-none transition-colors duration-300"
    >
      <div className="max-w-[1280px] mx-auto px-6 sm:px-8 text-center">
        <motion.span
          variants={staggerItem}
          className="text-xs font-extrabold uppercase tracking-widest text-[#0052FF] bg-[#0052FF]/8 px-3.5 py-1.5 rounded-full inline-block mb-8"
        >
          {lang === 'EN' ? 'Security Infrastructure & Core Partners' : 'Hạ tầng bảo mật & Đối tác chiến lược'}
        </motion.span>

        <div className="flex flex-wrap items-center justify-center gap-5">
          <motion.div
            variants={staggerItem}
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.99 }}
            className="group flex items-center justify-center gap-4 px-12 h-22 rounded-2xl bg-bg-card border border-border-primary hover:border-brand-cobalt/35 hover:shadow-[0_12px_24px_rgba(0,82,255,0.06)] transition-all duration-300 shrink-0 w-fit cursor-pointer"
          >
            <AvalancheIcon className="w-6.5 h-6.5 text-text-primary/70 group-hover:text-[#E84142] transition-colors duration-300" />
            <span className="text-[16px] font-extrabold text-text-primary group-hover:text-brand-cobalt tracking-tight transition-colors duration-300">Avalanche</span>
          </motion.div>

          <motion.div
            variants={staggerItem}
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.99 }}
            className="group flex items-center justify-center gap-4 px-12 h-22 rounded-2xl bg-bg-card border border-border-primary hover:border-brand-cobalt/35 hover:shadow-[0_12px_24px_rgba(0,82,255,0.06)] transition-all duration-300 shrink-0 w-fit cursor-pointer"
          >
            <ChainlinkIcon className="w-6.5 h-6.5 text-text-primary/70 group-hover:text-[#375BD2] transition-colors duration-300" />
            <span className="text-[16px] font-extrabold text-text-primary group-hover:text-brand-cobalt tracking-tight transition-colors duration-300">Chainlink</span>
          </motion.div>

          <motion.div
            variants={staggerItem}
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.99 }}
            className="group flex items-center justify-center gap-4 px-12 h-22 rounded-2xl bg-bg-card border border-border-primary hover:border-brand-cobalt/35 hover:shadow-[0_12px_24px_rgba(0,82,255,0.06)] transition-all duration-300 shrink-0 w-fit cursor-pointer"
          >
            <IPFSIcon className="w-6 h-6 text-text-primary/70 group-hover:text-[#65C2CB] transition-colors duration-300" />
            <span className="text-[16px] font-extrabold text-text-primary group-hover:text-brand-cobalt tracking-tight transition-colors duration-300">IPFS DATA</span>
          </motion.div>

          <motion.div
            variants={staggerItem}
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.99 }}
            className="group flex items-center justify-center gap-4 px-12 h-22 rounded-2xl bg-bg-card border border-border-primary hover:border-brand-cobalt/35 hover:shadow-[0_12px_24px_rgba(0,82,255,0.06)] transition-all duration-300 shrink-0 w-fit cursor-pointer"
          >
            <OpenZeppelinIcon className="w-6.5 h-6.5 text-text-primary/70 group-hover:text-[#4E5EE4] transition-colors duration-300" />
            <span className="text-[16px] font-extrabold text-text-primary group-hover:text-brand-cobalt tracking-tight transition-colors duration-300">OpenZeppelin</span>
          </motion.div>
        </div>
      </div>
    </motion.section>
  );
}
