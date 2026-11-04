"use client";
import React from 'react';
import type { ChatContext } from '@/lib/chat';

const URL_RE = /(https?:\/\/[^\s<>"']+)/g;

/** Text with clickable links; React escapes everything, nothing is rendered as HTML. */
export function MessageText({ text, mine }: { text: string; mine: boolean }) {
  const parts = text.split(URL_RE);
  return (
    <>
      {parts.map((p, i) => i % 2 === 1
        ? <a key={i} href={p} target="_blank" rel="noopener noreferrer nofollow" className={`underline break-all ${mine ? 'text-white' : 'text-[#0052FF] dark:text-blue-400'}`}>{p}</a>
        : <React.Fragment key={i}>{p}</React.Fragment>)}
    </>
  );
}

/**
 * The shared context an in-app link in text points at (?job=… or ?contract=… on this origin), so
 * it can get a preview card from real data. External links get none: nothing is fetched.
 */
export function linkedContext(text: string, contexts: ChatContext[], origin = typeof window === 'undefined' ? '' : window.location.origin): ChatContext | null {
  for (const raw of text.match(URL_RE) ?? []) {
    let url: URL;
    try { url = new URL(raw); } catch { continue; }
    if (!origin || url.origin !== origin) continue;
    const contract = url.searchParams.get('contract');
    const job = url.searchParams.get('job');
    const hit = contexts.find(c => (contract && c.kind === 'contract' && c.id === contract) || (job && c.kind === 'job' && c.id === job));
    if (hit) return hit;
  }
  return null;
}
