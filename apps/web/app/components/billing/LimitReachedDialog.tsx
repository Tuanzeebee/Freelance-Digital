'use client';
// Shown when the server refuses a post with 403 PROJECT_LIMIT_REACHED (UI spec §2). The client never
// blocks a post by itself; this only explains the refusal and where to go next.
import React, { useState } from 'react';

import { type ProjectLimit, useProjectLimitEvents } from '@/lib/billing';

import { Dialog, DIALOG_BTN } from '../project-ui';
import { Lang, t } from '../marketplace/ui';

interface Props {
  lang: Lang;
  /** Opens the billing tab on its project-limit or plan view. */
  onOpen: (view: 'limits' | 'plan') => void;
}

/** Mounted once in the workspace; listens for refused posts anywhere in it. */
export default function LimitReachedDialog({ lang, onOpen }: Props) {
  const [hit, setHit] = useState<ProjectLimit | null>(null);
  const [from, setFrom] = useState<HTMLElement | null>(null);
  useProjectLimitEvents((l) => {
    setFrom(document.activeElement as HTMLElement | null);
    setHit(l);
  });
  if (!hit) return null;
  const go = (view: 'limits' | 'plan') => {
    setHit(null);
    onOpen(view);
  };
  return (
    <Dialog
      title={hit.limit == null
        ? t(lang, 'Chưa đăng thêm được', 'Cannot post more yet')
        : t(lang, `Đã dùng ${hit.active}/${hit.limit} chỗ của gói hiện tại`, `${hit.active} of ${hit.limit} places on your plan are used`)}
      onClose={() => setHit(null)}
      returnFocusTo={from}
      actions={
        <>
          <button type="button" className={DIALOG_BTN.cancel} onClick={() => go('limits')}>{t(lang, 'Quản lý dự án', 'Manage projects')}</button>
          <button type="button" className={DIALOG_BTN.primary} onClick={() => go('plan')}>{t(lang, 'Xem gói', 'See plans')}</button>
        </>
      }
    >
      <p className="text-sm text-text-muted">
        {t(lang,
          'Dự án đang mở vẫn giữ nguyên. Để đăng thêm, hãy tạm dừng hoặc đóng bớt một dự án, hoặc nâng cấp gói.',
          'Your live projects stay as they are. To post another, pause or close one, or upgrade your plan.')}
      </p>
    </Dialog>
  );
}
