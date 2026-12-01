'use client';

import React, { useRef } from 'react';
import { QrCode, ShieldCheck, Network, Fingerprint } from 'lucide-react';
import HeroGallery from './HeroGallery';
import { landingActionHref, type LandingActionsProps, type LandingAction } from './landing-types';
import styles from './hero.module.css';

export default function HeroSection({ lang, onAction }: LandingActionsProps) {
  const section = useRef<HTMLElement>(null);
  const vn = lang === 'VN';
  const action = (event: React.MouseEvent<HTMLAnchorElement>, destination: LandingAction) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault(); onAction(destination);
  };
  return (
    <section ref={section} id="aimatching" className={styles.hero} aria-labelledby="hero-vietnam-headline">
      <div className={styles.sticky}>
        <HeroGallery lang={lang} sectionRef={section} />
        <div className={styles.copy}>
          <h1 id="hero-vietnam-headline">{vn ? <>Thuê freelancer.<br />Mua bán tài sản số.</> : <>Hire freelancers.<br />Trade digital assets.</>}</h1>
          <p className={styles.brandLine}>{vn ? 'Minh bạch. Có ký quỹ. Sở hữu có bản ghi.' : 'Transparent. Held in escrow. Ownership on record.'}</p>
          <p className={styles.lead}>{vn ? 'Prova dành cho freelancer, khách hàng, doanh nghiệp và studio. Khám phá tài sản số, tìm người phù hợp với dự án và bàn giao trên cùng một nền tảng.' : 'For freelancers, clients, businesses and studios. Explore digital assets, find the right person for your project and manage delivery on one platform.'}</p>
          <div className={styles.actions}>
            <a id="btn-main-primary" className={styles.primary} href={landingActionHref('marketplace')} onClick={(e) => action(e, 'marketplace')}>{vn ? 'Khám phá Marketplace' : 'Explore Marketplace'}</a>
            <a id="btn-main-secondary" className={styles.secondary} href={landingActionHref('matching')} onClick={(e) => action(e, 'matching')}>{vn ? 'Tìm freelancer' : 'Find freelancers'}</a>
          </div>
          <p className={styles.projectLink}>{vn ? 'Có dự án cần thực hiện? ' : 'Have a project in mind? '}<a href={landingActionHref('post-project')} onClick={(e) => action(e, 'post-project')}>{vn ? 'Đăng dự án' : 'Post a project'}</a></p>
          <div className={styles.audiences}><span>Freelancer</span><span>{vn ? 'Khách hàng' : 'Clients'}</span><span>{vn ? 'Doanh nghiệp & studio' : 'Businesses & studios'}</span></div>
        </div>
        <div className={styles.facts}>
          <span><QrCode />VietQR · VND</span><span><ShieldCheck />{vn ? 'Ký quỹ đến khi nghiệm thu' : 'Escrow until acceptance'}</span><span><Network />Avalanche Fuji (testnet)</span><span><Fingerprint />{vn ? 'Mã băm SHA-256 trên chuỗi' : 'SHA-256 hash on-chain'}</span>
        </div>
      </div>
    </section>
  );
}
