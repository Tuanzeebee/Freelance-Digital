import React from 'react';
import Image from 'next/image';
import type { ProfileCard } from '../../../lib/profile';
import { avatarOrDefault } from '../../../lib/avatar';
import type ProjectCard from '../project-ui/ProjectCard';
import styles from './job-applicants.module.css';

type Props = React.ComponentProps<typeof ProjectCard> & {
  index: number;
  card?: ProfileCard;
  score: number | null;
  summary?: string;
  selected: boolean;
  fitLabel: string;
  noData: string;
};

/** Compact proposal row; actions are supplied by the page so hiring permissions stay in one place. */
export default function ApplicantRow({ index, card, score, summary, selected, fitLabel, noData, title, description, badges, tags, meta, actions, children }: Props) {
  const pct = score == null ? null : Math.round(score * 100);
  return (
    <div className={styles.applicant} data-selected={selected}>
      <div className={styles.rowMain}>
        <span className={styles.number}>{index + 1}</span>
        <div className={styles.avatar}>
          {card && <Image src={avatarOrDefault(card.avatar_urls?.md, card.account_id)} alt="" width={48} height={48} unoptimized />}
        </div>
        <div className={styles.identity}>
          <h3>{title}</h3>
          {description && <p>{description}</p>}
          <div className={styles.skills}>{tags?.map(tag => <span key={tag}>{tag}</span>)}</div>
        </div>
        <div className={styles.fit}>
          {pct != null ? <div role="progressbar" aria-label={fitLabel} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className={styles.ring} style={{ '--fit': `${pct}%` } as React.CSSProperties}><span>{pct}%</span></div> : <span className={styles.noData}>{noData}</span>}
          <small>{fitLabel}</small>
        </div>
        <dl className={styles.proposalMeta}>
          {meta?.map(item => <div key={item.label}><dt>{item.label}</dt><dd>{item.value}</dd></div>)}
        </dl>
        <div className={styles.badges}>{badges}</div>
      </div>
      <div className={styles.rowActions}>{actions}</div>
      {summary && <p className={styles.fitSummary}>{summary}</p>}
      {children}
    </div>
  );
}
