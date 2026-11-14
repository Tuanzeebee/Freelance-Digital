/* eslint-disable @next/next/no-html-link-for-pages -- Query-based SPA views restore on a full navigation; Next Link alone does not update ClientLayout state. */
import React from 'react';
import { LogoSVG } from '../shared/LogoSVG';
import { SEO_PAGES } from '@/lib/seo-pages';
import styles from './landing-shell.module.css';

const english: Record<string, string> = { 'thue-freelancer': 'Hire freelancers', 'viec-freelance': 'Freelance jobs', 'mua-ban-source-code': 'Trade source code', 'thanh-toan-ky-quy': 'Escrow payments', 'cau-hoi-thuong-gap': 'FAQ', 'gioi-thieu': 'About Prova' };

export default function Footer({ lang }: { lang: 'VN' | 'EN' }) {
  const vn = lang === 'VN';
  return <footer id="docs" className={styles.footer}>
    <div className={`${styles.wrap} ${styles.footerGrid}`}>
      <a className={styles.footerBrand} href="/" aria-label={vn ? 'Prova — Trang chủ' : 'Prova — Home'}><LogoSVG variant="white" className="w-9 h-9" /><span>Prova<small>Prova Inc.</small></span></a>
      <nav aria-label={vn ? 'Khám phá Prova' : 'Explore Prova'} className={styles.footerExplore}>
        {SEO_PAGES.map((page) => <a key={page.slug} href={`/${page.slug}`}>{vn ? page.label : english[page.slug] ?? page.label}</a>)}
      </nav>
      <nav aria-label={vn ? 'Tài liệu và kiểm chứng' : 'Documentation and verification'}>
        <a href="/?v=docs">{vn ? 'Vận hành & bảo mật' : 'Operations & security'}</a>
        <a href="/verify">{vn ? 'Tra cứu bằng chứng sở hữu' : 'Verify ownership records'}</a>
        <a href="/?v=pricing">{vn ? 'Bảng giá · Phí nền tảng 8%' : 'Pricing · 8% platform fee'}</a>
      </nav>
      <p className={styles.copyright}>© 2026 Prova.</p>
    </div>
  </footer>;
}
