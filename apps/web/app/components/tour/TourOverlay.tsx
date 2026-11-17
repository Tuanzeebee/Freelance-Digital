'use client';
// Spotlight + step card of one product tour (ADR-051). Steps whose
// [data-tour] element is missing or has no size (e.g. the sidebar under lg)
// are skipped; with nothing left to show the tour closes itself.
import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { X } from 'lucide-react';

import { nextVisibleStep, type Tour } from '../../../lib/tours';
import { useDialogFocus } from '../../../lib/useDialogFocus';
import { Button } from '../marketplace/ui';

const PAD = 8;
const GAP = 14;
const CARD_W = 340;
const CARD_H = 230; // first guess until the card is measured

function targetEl(target: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-tour="${target}"]`);
}

/** The element exists and takes up space on screen. */
export function isTargetVisible(target: string): boolean {
  const r = targetEl(target)?.getBoundingClientRect();
  return !!r && r.width * r.height > 0;
}

interface Box { top: number; left: number; width: number; height: number }

/** Where the card goes next to the highlighted box; null = bottom sheet. */
function cardPosition(b: Box, vw: number, vh: number, ch: number): { top: number; left: number } | null {
  if (vw < 640) return null;
  const w = Math.min(CARD_W, vw - 24);
  const clampX = (x: number) => Math.max(12, Math.min(x, vw - w - 12));
  const clampY = (y: number) => Math.max(12, Math.min(y, vh - ch - 12));
  if (vh - (b.top + b.height) >= ch + GAP) return { top: b.top + b.height + GAP, left: clampX(b.left) };
  if (b.top >= ch + GAP) return { top: b.top - ch - GAP, left: clampX(b.left) };
  if (vw - (b.left + b.width) >= w + GAP) return { top: clampY(b.top), left: b.left + b.width + GAP };
  if (b.left >= w + GAP) return { top: clampY(b.top), left: b.left - w - GAP };
  return null;
}

export function TourOverlay({ tour, lang, onClose }: { tour: Tour; lang: 'VN' | 'EN'; onClose: () => void }) {
  const vn = lang === 'VN';
  const L = vn ? 0 : 1;
  const titleId = useId();
  const cardRef = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const [step, setStep] = useState(() => nextVisibleStep(tour.steps, 0, 1, isTargetVisible));
  const [box, setBox] = useState<Box | null>(null);
  const [view, setView] = useState({ w: 0, h: 0 });
  // Real card height (long copy wraps to more lines), so a card above its target never covers it.
  const [cardH, setCardH] = useState(CARD_H);
  useLayoutEffect(() => {
    const h = cardRef.current?.offsetHeight;
    if (h && h !== cardH) setCardH(h);
  }, [step, lang, box, cardH]);

  // Close exactly once, however many clicks or keys arrive.
  const closed = useRef(false);
  const close = useCallback(() => {
    if (closed.current) return;
    closed.current = true;
    onClose();
  }, [onClose]);
  useDialogFocus(cardRef, close);

  const visible = tour.steps.map((s) => isTargetVisible(s.target));
  const order = tour.steps.map((_, i) => i).filter((i) => visible[i]);
  const pos = order.indexOf(step);

  const go = useCallback((dir: 1 | -1) => {
    const next = nextVisibleStep(tour.steps, step + dir, dir, isTargetVisible);
    if (next === -1) {
      if (dir === 1) close();
      return;
    }
    setStep(next);
  }, [tour.steps, step, close]);

  useEffect(() => {
    if (step === -1) close();
  }, [step, close]);

  // Measure the target and follow it on scroll/resize.
  useLayoutEffect(() => {
    if (step === -1) return;
    const el = targetEl(tour.steps[step].target);
    if (!el) return;
    // Scroll only to bring a target that fits the screen into view; a taller one (the sidebar) stays put.
    const r0 = el.getBoundingClientRect();
    const inView = r0.top >= 0 && r0.bottom <= window.innerHeight;
    if (!inView && r0.height < window.innerHeight) el.scrollIntoView?.({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
    const measure = () => {
      const r = el.getBoundingClientRect();
      setBox({ top: r.top - PAD, left: r.left - PAD, width: r.width + PAD * 2, height: r.height + PAD * 2 });
      setView({ w: window.innerWidth, h: window.innerHeight });
    };
    measure();
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [step, tour.steps, reduce]);

  useEffect(() => {
    cardRef.current?.querySelector<HTMLElement>('[data-tour-next]')?.focus();
  }, [step]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [go]);

  if (step === -1) return null;
  const s = tour.steps[step];
  const last = pos === order.length - 1;
  const at = box ? cardPosition(box, view.w, view.h, cardH) : null;
  // Step changes are unhurried: the highlight glides over, then the card fades in once it is nearly there.
  const ease = [0.16, 1, 0.3, 1] as const;
  const glide = reduce ? { duration: 0 } : { duration: 0.6, ease };
  const reveal = reduce ? { duration: 0 } : { duration: 0.4, delay: 0.25, ease };

  return (
    <div className="fixed inset-0 z-[90]" data-tour-overlay="">
      {/* Clicks on the dimmed page do nothing: leaving the tour is an explicit choice. */}
      <div className="absolute inset-0" aria-hidden="true" />
      {box && (
        <motion.div
          aria-hidden="true"
          className="pointer-events-none absolute rounded-2xl ring-2 ring-brand-cobalt ring-offset-2 ring-offset-transparent shadow-[0_0_0_9999px_rgba(10,37,64,0.55)] dark:shadow-[0_0_0_9999px_rgba(2,6,16,0.72)]"
          initial={false}
          animate={{ top: box.top, left: box.left, width: box.width, height: box.height }}
          transition={glide}
        />
      )}
      <motion.div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={`${titleId}-body`}
        tabIndex={-1}
        key={step}
        initial={reduce ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={reveal}
        style={at ? { top: at.top, left: at.left, width: Math.min(CARD_W, view.w - 24) } : undefined}
        className={`${at ? 'absolute' : 'fixed inset-x-3 bottom-3 sm:mx-auto sm:max-w-[340px]'} rounded-2xl bg-white dark:bg-[#121824] dark:border dark:border-white/10 p-5 text-left shadow-[0_18px_40px_-16px_rgba(10,37,64,0.45)] outline-none`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-1 gap-1 pt-1.5" aria-hidden="true">
            {order.map((i) => (
              <span key={i} className={`h-1 flex-1 rounded-full transition-colors duration-500 ${i <= step ? 'bg-brand-cobalt' : 'bg-slate-200 dark:bg-white/10'}`} />
            ))}
          </div>
          <button
            type="button"
            onClick={close}
            aria-label={vn ? 'Đóng hướng dẫn' : 'Close guide'}
            className="-mr-1.5 -mt-1.5 rounded-xl p-1.5 text-text-muted hover:bg-slate-100 dark:hover:bg-white/[0.06] focus-visible:outline-2 focus-visible:outline-brand-cobalt"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="mt-3 text-xs font-semibold tabular-nums text-text-muted">
          {vn ? 'Bước' : 'Step'} {pos + 1}/{order.length}
        </p>
        <h2 id={titleId} className="mt-1 text-[15px] font-extrabold leading-snug text-text-primary">{s.title[L]}</h2>
        <p id={`${titleId}-body`} className="mt-1.5 text-sm leading-relaxed text-text-muted">{s.body[L]}</p>
        <div className="mt-5 flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={close} className="-ml-2">{vn ? 'Bỏ qua' : 'Skip'}</Button>
          <span className="flex-1" />
          {pos > 0 && <Button variant="secondary" size="sm" onClick={() => go(-1)}>{vn ? 'Quay lại' : 'Back'}</Button>}
          <Button data-tour-next="" size="sm" onClick={() => (last ? close() : go(1))}>
            {last ? (vn ? 'Xong' : 'Done') : (vn ? 'Tiếp' : 'Next')}
          </Button>
        </div>
      </motion.div>
    </div>
  );
}
