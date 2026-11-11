"use client";

import React from 'react';
import { LogoSVG } from '../shared/LogoSVG';
import { SEO_PAGES } from '@/lib/seo-pages';

interface FooterProps {
  lang: 'VN' | 'EN';
}

export default function Footer({ lang }: FooterProps) {
  return (
    <footer id="docs" className="relative z-10 bg-[#0A2540] text-[#F0F4F8]/60 py-10 border-t border-white/5 select-none text-[11px] text-center md:text-left scroll-mt-24">
      {/* Plain links to the public SEO pages: crawlable from the landing, so Google can show them as sitelinks (ADR-043). */}
      <nav aria-label={lang === 'EN' ? 'Explore Prova' : 'Khám phá Prova'} className="max-w-[1280px] mx-auto px-6 sm:px-8 mb-6 flex flex-wrap justify-center md:justify-start gap-x-6 gap-y-2 text-xs text-[#F0F4F8]/70">
        {SEO_PAGES.map((p) => (
          <a key={p.slug} href={`/${p.slug}`} className="hover:text-white">{p.label}</a>
        ))}
      </nav>
      <div className="max-w-[1280px] mx-auto px-6 sm:px-8 flex flex-col md:flex-row items-center justify-between gap-6">
        <div className="flex items-center gap-2.5">
          <LogoSVG variant="white" className="w-5 h-5 opacity-70" />
          <span className="font-sans font-bold text-sm tracking-tight text-white/90">
            Prova Inc.
          </span>
        </div>
        
        <div className="flex flex-wrap items-center justify-center gap-6 text-[#F0F4F8]/40">
          <a href="#terms" className="hover:text-white">
            {lang === 'EN' ? 'Operational Terms' : 'Điều khoản vận hành'}
          </a>
          <span>•</span>
          <a href="#privacy" className="hover:text-white">
            {lang === 'EN' ? 'Data Privacy' : 'Bảo mật thông tin'}
          </a>
          <span>•</span>
          <a href="#audit" className="hover:text-white">
            {lang === 'EN' ? 'Decentralized Clearing' : 'Khớp lệnh phi tập trung'}
          </a>
        </div>

        <div>
          <span>
            {lang === 'EN' 
              ? '© 2026 Prova. Secured completely on cryptographic ledgers.' 
              : '© 2026 Prova. Cung cấp bởi các node bảo mật an toàn.'}
          </span>
        </div>
      </div>
    </footer>
  );
}
