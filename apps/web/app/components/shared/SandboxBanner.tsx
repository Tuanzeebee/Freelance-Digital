'use client';

import React from 'react';
import { FlaskConical } from 'lucide-react';

import { useSandbox } from '@/lib/orders';

/**
 * N5 (ESCROW_VERIFIED_WORKFLOW_PLAN.md §1): wherever money is simulated the
 * page says so, in these words. Renders nothing on real-money deployments.
 */
export default function SandboxBanner({ lang, force }: { lang: 'VN' | 'EN'; force?: boolean }) {
  const sandbox = useSandbox(!force);
  if (!force && !sandbox) return null;
  return (
    <div role="note" className="flex items-start gap-2.5 px-4 py-2.5 rounded-xl border border-amber-500/25 bg-amber-500/10 text-amber-800 dark:text-amber-300 text-[13px] font-semibold">
      <FlaskConical className="w-4 h-4 mt-0.5 shrink-0" aria-hidden />
      <span>
        {lang === 'VN'
          ? 'Môi trường thử nghiệm — giao dịch mô phỏng, không có tiền thật.'
          : 'Test environment — simulated transactions, no real money.'}
      </span>
    </div>
  );
}
