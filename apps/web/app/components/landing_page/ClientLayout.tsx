"use client";

import React, { useState, useEffect } from 'react';
import { motion, useScroll, useSpring } from 'motion/react';
import dynamic from 'next/dynamic';

import Header from './Header';
import HeroSection from './HeroSection';

const StatTicker = dynamic(() => import('./StatTicker'), { ssr: true });
const PartnersSection = dynamic(() => import('./PartnersSection'), { ssr: true });
const HowItWorksSection = dynamic(() => import('./HowItWorksSection'), { ssr: true });
const ShowcaseSection = dynamic(() => import('./ShowcaseSection'), { ssr: true });
const TrustSection = dynamic(() => import('./TrustSection'), { ssr: true });
const ReviewsSection = dynamic(() => import('./ReviewsSection'), { ssr: true });
const MetricsSection = dynamic(() => import('./MetricsSection'), { ssr: true });
const Footer = dynamic(() => import('./Footer'), { ssr: true });

export default function ClientLayout() {
  const [lang, setLang] = useState<'VN' | 'EN'>('VN');
  const [isLangMenuOpen, setIsLangMenuOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');

  useEffect(() => {
    // Only access localstorage on client side to avoid hydration errors
    const saved = localStorage.getItem('theme');
    if (saved === 'dark' || saved === 'light') {
      let active = true;
      window.requestAnimationFrame(() => {
        if (active) {
          setTheme(saved);
        }
      });
      return () => {
        active = false;
      };
    }
  }, []);

  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 100,
    damping: 30,
    restDelta: 0.001
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem('theme', theme);
  }, [theme]);

  return (
    <div 
      id="fdasmart-root"
      className="relative w-full min-h-screen bg-bg-primary text-text-primary overflow-x-hidden flex flex-col transition-colors duration-350"
    >
      {/* Animated Top Progress Bar */}
      <motion.div
        id="scroll-progress-bar"
        className="fixed top-0 left-0 right-0 h-[3px] bg-brand-cobalt origin-left z-[100] pointer-events-none"
        style={{ scaleX }}
      />

      {/* Corporate Header */}
      <Header
        lang={lang}
        setLang={setLang}
        isLangMenuOpen={isLangMenuOpen}
        setIsLangMenuOpen={setIsLangMenuOpen}
        theme={theme}
        setTheme={setTheme}
        isMobileMenuOpen={isMobileMenuOpen}
        setIsMobileMenuOpen={setIsMobileMenuOpen}
      />

      {/* Main Interactive Hero View */}
      <HeroSection lang={lang} />

      {/* Infinite Scrolling Stats Bar */}
      <StatTicker />

      {/* Security Infrastructure & Partners */}
      <PartnersSection lang={lang} />

      {/* Operational 4 Steps Guide */}
      <HowItWorksSection lang={lang} />

      {/* Interactive 3D NFT Showcase Section */}
      <ShowcaseSection lang={lang} />

      {/* Compact Trust Stack */}
      <TrustSection lang={lang} />

      {/* Client Reviews Section */}
      <ReviewsSection lang={lang} />

      {/* High Performance Metrics Grid */}
      <MetricsSection lang={lang} />

      {/* Corporate Technical Footer */}
      <Footer lang={lang} />
    </div>
  );
}
