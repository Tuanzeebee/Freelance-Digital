'use client';

import React, { useState } from 'react';

import { jobLogoUrl, type Job } from '@/lib/jobs';

/**
 * A job's approved logo (ADR-035), or the first letter of its title when it has none or the image
 * fails to load. Decorative: the title is always shown next to it.
 */
export function JobLogo({ job, size = 40, fill = false }: {
  job: Pick<Job, 'id' | 'title' | 'logo_id'>;
  size?: number;
  /** Fill the parent box (which sets the size, e.g. per breakpoint) instead of `size` pixels. */
  fill?: boolean;
}) {
  const url = jobLogoUrl(job);
  const [failed, setFailed] = useState<string | null>(null);
  const box = fill ? { className: 'w-full h-full', style: undefined } : { className: 'shrink-0', style: { width: size, height: size } };
  if (url && failed !== url) {
    return <img src={url} alt="" width={size} height={size} onError={() => setFailed(url)}
      className={`rounded-xl object-contain bg-white ${box.className}`} style={box.style} />;
  }
  return (
    <span aria-hidden="true" style={{ ...box.style, fontSize: size * 0.42 }}
      className={`rounded-xl inline-flex items-center justify-center font-extrabold bg-blue-50 text-blue-700 dark:bg-slate-800 dark:text-blue-300 ${box.className}`}>
      {job.title.trim().charAt(0).toLocaleUpperCase('vi')}
    </span>
  );
}
