'use client';
// The amber strip above the workspace when more projects are live than the plan allows (ADR-048 D12):
// nothing is hidden or closed, only new posts are refused.
import React from 'react';
import { AlertTriangle } from 'lucide-react';

import { isOverLimit, type ProjectLimit, useAssetLimit, useJobLimit } from '@/lib/billing';

import { Lang, t } from '../marketplace/ui';

export function overLimitText(lang: Lang, kind: 'assets' | 'jobs', l: ProjectLimit): string {
  const extra = l.active - (l.limit ?? 0);
  return kind === 'jobs'
    ? t(lang,
      `Bạn đang có ${l.active} job mở, gói hiện tại cho ${l.limit}. Các job vẫn mở và nhận ứng tuyển bình thường; muốn đăng thêm hãy đóng bớt ${extra + 1} job hoặc nâng cấp.`,
      `You have ${l.active} open jobs and your plan allows ${l.limit}. They stay open and keep taking applications; to post another, close ${extra + 1} or upgrade.`)
    : t(lang,
      `Bạn đang bán ${l.active} tài sản, gói hiện tại cho ${l.limit}. Tài sản vẫn hiện và vẫn bán bình thường; muốn đăng thêm hãy tạm dừng bớt ${extra + 1} tài sản hoặc nâng cấp.`,
      `You have ${l.active} assets on sale and your plan allows ${l.limit}. They stay on sale; to list another, pause ${extra + 1} or upgrade.`);
}

export default function LimitBanner({ lang, seller, onOpen }: { lang: Lang; seller: boolean; onOpen: () => void }) {
  const assets = useAssetLimit(seller).data;
  const jobs = useJobLimit().data;
  const lines: string[] = [];
  if (seller && assets && isOverLimit(assets)) lines.push(overLimitText(lang, 'assets', assets));
  if (jobs && isOverLimit(jobs)) lines.push(overLimitText(lang, 'jobs', jobs));
  if (!lines.length) return null;
  return (
    <div role="status" className="mb-6 flex flex-wrap items-start gap-3 rounded-xl border border-amber-500/25 bg-amber-500/10 px-4 py-3 text-sm text-amber-900 dark:text-amber-200">
      <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" strokeWidth={2} aria-hidden />
      <div className="flex-1 min-w-[14rem] space-y-1">
        {lines.map((l) => <p key={l}>{l}</p>)}
      </div>
      <button type="button" onClick={onOpen} className="font-semibold underline underline-offset-[3px] cursor-pointer">
        {t(lang, 'Quản lý dự án', 'Manage projects')}
      </button>
    </div>
  );
}
