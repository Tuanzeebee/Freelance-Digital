// Page header with a 3D illustration on the right, shared by the workspace list pages
// (contracts, escrow, disputes, proposals, invitations, in progress). Art lives in public/images/workspace/.
import React from 'react';

import styles from './workspace-hero.module.css';

export type HeroArt = 'contracts' | 'escrow' | 'disputes' | 'proposals' | 'invitations' | 'inprogress';

interface WorkspaceHeroProps {
  art: HeroArt;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  /** Extra lines under the subtitle (notices, warnings). */
  children?: React.ReactNode;
  /** Product tour anchor. */
  tour?: string;
}

export default function WorkspaceHero({ art, title, subtitle, children, tour }: WorkspaceHeroProps) {
  return (
    <header className={styles.hero} data-art={art} data-tour={tour}>
      <div className={styles.copy}>
        <h1>{title}</h1>
        {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
        {children}
      </div>
    </header>
  );
}
