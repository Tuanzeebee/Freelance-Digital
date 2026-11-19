import React from 'react';
import Image from 'next/image';
import { Pencil, Zap } from 'lucide-react';
import styles from './onboarding.module.css';

export interface OnboardingSummaryRow {
  step: number;
  label: string;
  icon: React.ReactNode;
  value: React.ReactNode;
}

interface Props {
  lang: 'VN' | 'EN';
  name?: string;
  rows: OnboardingSummaryRow[];
  onEdit: (step: number) => void;
}

export default function OnboardingSummary({ lang, name, rows, onEdit }: Props) {
  const displayName = name?.trim();
  return (
    <div className={styles.summaryStep}>
      <div className={`${styles.intro} ${styles.summaryIntro}`}>
        <span>{lang === 'VN' ? 'BƯỚC 5/5 • HOÀN TẤT THIẾT LẬP' : 'STEP 5/5 • COMPLETE SETUP'}</span>
        <h2>{lang === 'VN'
          ? `Bạn đã sẵn sàng${displayName ? `, ${displayName}` : ''}!`
          : `You’re all set${displayName ? `, ${displayName}` : ''}!`}</h2>
        <p>{lang === 'VN' ? 'Đây là tổng kết lựa chọn của bạn. Bạn có thể thay đổi các mục này trong phần cài đặt.' : 'Here’s a summary of your preferences. You can always change these later in settings.'}</p>
      </div>
      <div className={styles.summaryLayout}>
        <section className={styles.summaryProfile} aria-labelledby="onboarding-summary-title">
          <h3 id="onboarding-summary-title">{lang === 'VN' ? 'Hồ sơ Prova của bạn' : 'Your Prova Profile'}</h3>
          <dl>
            {rows.map(row => (
              <div key={row.step} className={styles.summaryRow}>
                <dt><span className={styles.summaryIcon} aria-hidden="true">{row.icon}</span>{row.label}</dt>
                <dd>{row.value}</dd>
                <button type="button" className={styles.summaryEdit} aria-label={`${lang === 'VN' ? 'Chỉnh sửa' : 'Edit'} ${row.label}`} onClick={() => onEdit(row.step)}>
                  <span>{lang === 'VN' ? 'Sửa' : 'Edit'}</span><Pencil size={17} aria-hidden="true" />
                </button>
              </div>
            ))}
          </dl>
        </section>
        <div className={styles.summaryAside}>
          <div className={styles.summaryArt}>
            <Image src="/images/onboarding/genesis-member.webp" alt="" aria-hidden="true" width={1780} height={920} priority />
          </div>
          <div className={styles.summaryWelcome}>
            <span className={styles.summaryWelcomeIcon}><Zap size={30} aria-hidden="true" /></span>
            <div><h3>{lang === 'VN' ? 'Chào mừng đến với Prova!' : 'Welcome to Prova!'}</h3>
              <p>{lang === 'VN' ? 'Bạn đã sẵn sàng khám phá cơ hội toàn cầu, làm việc an toàn với Smart Escrow và xây dựng uy tín on-chain.' : 'You’re now ready to explore global opportunities, work securely with Smart Escrow, and grow your reputation on-chain.'}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
