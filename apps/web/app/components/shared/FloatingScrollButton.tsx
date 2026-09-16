"use client";

import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowDown, ArrowUp } from 'lucide-react';

interface FloatingScrollButtonProps {
  lang?: 'VN' | 'EN';
  threshold?: number;
}

export default function FloatingScrollButton({
  lang = 'VN',
  threshold = 160
}: FloatingScrollButtonProps) {
  const [isScrolled, setIsScrolled] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      const currentScrollY = window.scrollY || document.documentElement.scrollTop;
      setIsScrolled(currentScrollY > threshold);
    };

    // Run on mount to check initial scroll position
    handleScroll();

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [threshold]);

  const handleScrollClick = () => {
    if (isScrolled) {
      // User has scrolled down -> smooth scroll to top
      window.scrollTo({
        top: 0,
        behavior: 'smooth'
      });
    } else {
      // User is at or near top -> smooth scroll to bottom
      const targetHeight = Math.max(
        document.body.scrollHeight,
        document.documentElement.scrollHeight,
        document.body.offsetHeight,
        document.documentElement.offsetHeight
      );
      window.scrollTo({
        top: targetHeight,
        behavior: 'smooth'
      });
    }
  };

  const label = isScrolled
    ? (lang === 'VN' ? 'Cuộn lên đầu trang' : 'Scroll to top')
    : (lang === 'VN' ? 'Cuộn xuống cuối trang' : 'Scroll to bottom');

  return (
    <div
      id="floating-scroll-nav"
      className="fixed bottom-5 right-5 sm:bottom-6 sm:right-6 md:bottom-8 md:right-8 z-40"
    >
      <button
        type="button"
        onClick={handleScrollClick}
        aria-label={label}
        title={label}
        className="group relative flex items-center justify-center w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-brand-cobalt text-white shadow-[0_8px_20px_-3px_rgba(0,82,255,0.45)] hover:shadow-[0_12px_28px_-4px_rgba(0,82,255,0.65)] hover:bg-brand-cobalt/90 hover:scale-105 active:scale-95 transition-all duration-300 border border-white/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-cobalt cursor-pointer"
      >
        {/* Subtle hover tooltip on desktop */}
        <span
          className="pointer-events-none absolute right-full mr-3 px-3 py-1.5 rounded-xl bg-slate-900/90 dark:bg-slate-800/95 backdrop-blur-md text-white text-[11px] font-bold tracking-tight whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity duration-200 shadow-xl border border-white/10 hidden sm:block"
        >
          {label}
        </span>

        {/* Icon with smooth rotation transition */}
        <AnimatePresence mode="wait" initial={false}>
          {isScrolled ? (
            <motion.div
              key="scroll-up"
              initial={{ opacity: 0, rotate: -90, scale: 0.7 }}
              animate={{ opacity: 1, rotate: 0, scale: 1 }}
              exit={{ opacity: 0, rotate: 90, scale: 0.7 }}
              transition={{ duration: 0.22, ease: 'easeOut' }}
              className="flex items-center justify-center"
            >
              <ArrowUp className="w-5 h-5 stroke-[2.5]" />
            </motion.div>
          ) : (
            <motion.div
              key="scroll-down"
              initial={{ opacity: 0, rotate: 90, scale: 0.7 }}
              animate={{ opacity: 1, rotate: 0, scale: 1 }}
              exit={{ opacity: 0, rotate: -90, scale: 0.7 }}
              transition={{ duration: 0.22, ease: 'easeOut' }}
              className="flex items-center justify-center"
            >
              <ArrowDown className="w-5 h-5 stroke-[2.5]" />
            </motion.div>
          )}
        </AnimatePresence>
      </button>
    </div>
  );
}
