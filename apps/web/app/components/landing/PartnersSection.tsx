import React from 'react';
import { AvalancheIcon, IPFSIcon, OpenZeppelinIcon } from '../shared/LogoSVG';
import styles from './landing-shell.module.css';

export default function PartnersSection({ lang }: { lang: 'VN' | 'EN' }) {
  return <section className={styles.technology} aria-labelledby="technology-title">
    <div className={styles.wrap}>
      <h2 id="technology-title">{lang === 'VN' ? 'Công nghệ nền tảng' : 'Built with'}</h2>
      <div className={styles.technologies}>
        <a href="https://www.avax.network/" target="_blank" rel="noreferrer"><AvalancheIcon /><span>Avalanche</span></a>
        <a href="https://ipfs.tech/" target="_blank" rel="noreferrer"><IPFSIcon /><span>IPFS DATA</span></a>
        <a href="https://www.openzeppelin.com/" target="_blank" rel="noreferrer"><OpenZeppelinIcon /><span>OpenZeppelin</span></a>
      </div>
    </div>
  </section>;
}
