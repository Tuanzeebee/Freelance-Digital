'use client';

import React, { useState } from 'react';
import { Briefcase } from 'lucide-react';

import { CATEGORY, jobLogoUrl, type Job } from '@/lib/jobs';

/**
 * A job's approved logo (ADR-035), or its category icon (as on the client's job list) when it has
 * none or the image fails to load. Decorative: the title is always shown next to it.
 */
export function JobLogo({ job, size = 40, fill = false }: {
  job: Pick<Job, 'id' | 'title' | 'logo_id'> & Partial<Pick<Job, 'category'>>;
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
  const Icon = (job.category && CATEGORY[job.category]?.icon) || Briefcase;
  return (
    <span aria-hidden="true" style={box.style}
      className={`rounded-xl inline-flex items-center justify-center bg-gradient-to-br from-[#e4eeff] via-[#f6f8ff] to-[#d6e3ff] text-[#3367cd] dark:from-[#243354] dark:via-[#243354] dark:to-[#243354] dark:text-[#a2bfff] ${box.className}`}>
      <Icon className="w-1/2 h-1/2" strokeWidth={1.4} />
    </span>
  );
}
