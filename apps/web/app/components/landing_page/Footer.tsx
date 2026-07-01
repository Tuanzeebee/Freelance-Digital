"use client";

import React from 'react';
import { LogoSVG } from './LogoSVG';

interface FooterProps {
  lang: 'VN' | 'EN';
}

export default function Footer({ lang }: FooterProps) {
  return (
    <footer id="docs" className="relative z-10 bg-[#0A2540] text-[#F0F4F8]/60 py-10 border-t border-white/5 select-none font-mono text-[11px] text-center md:text-left scroll-mt-24">
      <div className="max-w-[1280px] mx-auto px-6 sm:px-8 flex flex-col md:flex-row items-center justify-between gap-6">
        <div className="flex items-center gap-2.5">
          <LogoSVG className="w-5 h-5 filter brightness-0 invert opacity-70" />
          <span className="font-sans font-bold text-sm tracking-tight text-white/90">
            FDASmart Inc.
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
              ? '© 2026 FDASmart. Secured completely on cryptographic ledgers.' 
              : '© 2026 FDASmart. Cung cấp bởi các node bảo mật an toàn.'}
          </span>
        </div>
      </div>
    </footer>
  );
}
