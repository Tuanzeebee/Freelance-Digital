"use client";

import React, { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { motion, useMotionTemplate, useMotionValue, useReducedMotion, useSpring } from 'motion/react';
import { AudioLines, Box, ChevronLeft, ChevronRight, Code2, Fingerprint, Layers3 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import styles from './NFT3DShowcase.module.css';

type Lang = 'VN' | 'EN';
const ITEMS = [
  { id: 'code', title: 'Smart Contract Kit', vn: 'Mã nguồn', en: 'Source code', format: 'SOL', icon: Code2 },
  { id: 'geometry', title: 'Glass Geometry', vn: 'Mô hình 3D', en: '3D model', format: 'GLB', icon: Box },
  { id: 'design', title: 'Web3 Dashboard UI', vn: 'Thiết kế giao diện', en: 'Interface design', format: 'FIG', icon: Layers3 },
  { id: 'art', title: 'Blue Motion Study', vn: 'Nghệ thuật số', en: 'Digital art', format: 'PNG', icon: Fingerprint },
  { id: 'audio', title: 'Orbit Sound Pack', vn: 'Âm thanh', en: 'Audio', format: 'WAV', icon: AudioLines },
] as const;
const WAVEFORM = [18, 30, 48, 36, 60, 88, 68, 100, 76, 52, 70, 42, 28, 46, 20];
const spring = { type: 'spring', stiffness: 180, damping: 26 } as const;
const AUTO_ADVANCE_MS = 5000;

/** Illustrative covers carry no fabricated ownership proofs. */
export default function NFT3DShowcase({ lang }: { lang: Lang }) {
  const [active, setActive] = useState(2);
  const [artworkFailed, setArtworkFailed] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [autoplayRevision, setAutoplayRevision] = useState(0);
  const dragged = useRef(false);
  const reducedMotion = useReducedMotion();
  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);
  const rotateX = useSpring(pointerY, { stiffness: 170, damping: 24 });
  const rotateY = useSpring(pointerX, { stiffness: 170, damping: 24 });
  const lightX = useMotionValue(50);
  const lightY = useMotionValue(20);
  const reflection = useMotionTemplate`radial-gradient(circle at ${lightX}% ${lightY}%, rgba(255,255,255,.22), transparent 60%)`;
  const t = (vn: string, en: string) => lang === 'VN' ? vn : en;

  useEffect(() => {
    if (hovered || focused || dragging) return;
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      clearTimeout(timer);
      if (!document.hidden) {
        timer = setTimeout(() => setActive(index => (index + 1) % ITEMS.length), AUTO_ADVANCE_MS);
      }
    };
    schedule();
    document.addEventListener('visibilitychange', schedule);
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', schedule); };
  }, [active, hovered, focused, dragging, autoplayRevision]);

  function resetTilt() {
    pointerX.set(0);
    pointerY.set(0);
    lightX.set(50);
    lightY.set(20);
  }

  function select(index: number) {
    setActive((index + ITEMS.length) % ITEMS.length);
    setAutoplayRevision(value => value + 1);
    resetTilt();
  }

  function tilt(event: React.PointerEvent<HTMLButtonElement>) {
    if (reducedMotion || event.pointerType !== 'mouse') return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - bounds.left) / bounds.width;
    const y = (event.clientY - bounds.top) / bounds.height;
    pointerX.set((x - 0.5) * 12);
    pointerY.set((0.5 - y) * 9);
    lightX.set(x * 100);
    lightY.set(y * 100);
  }

  return (
    <div
      role="region"
      aria-roledescription={t('băng chuyền', 'carousel')}
      aria-label={t('Trưng bày tài sản số', 'Digital asset showcase')}
      className={styles.showcase}
      onPointerEnter={event => { if (event.pointerType === 'mouse') setHovered(true); }}
      onPointerLeave={event => { if (event.pointerType === 'mouse') setHovered(false); }}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}
      onPointerCancel={() => setDragging(false)}
      onKeyDown={event => {
        const index = event.key === 'ArrowRight' ? active + 1
          : event.key === 'ArrowLeft' ? active - 1
          : event.key === 'Home' ? 0
          : event.key === 'End' ? ITEMS.length - 1 : null;
        if (index !== null) { event.preventDefault(); select(index); }
      }}
    >
      <div className={styles.stage}>
        <div aria-hidden="true" className={styles.platform}><div /><div /></div>
        <motion.div
          className={styles.deck}
          drag="x"
          dragConstraints={{ left: 0, right: 0 }}
          dragElastic={reducedMotion ? 0 : 0.12}
          dragMomentum={false}
          onPointerDownCapture={() => { dragged.current = false; }}
          onDragStart={() => { dragged.current = true; setDragging(true); resetTilt(); }}
          onDragEnd={(_, info) => {
            setDragging(false);
            if (Math.abs(info.offset.x) > 45 || Math.abs(info.velocity.x) > 450) {
              const direction = Math.abs(info.offset.x) > 45 ? info.offset.x : info.velocity.x;
              select(active + (direction < 0 ? 1 : -1));
            }
          }}
          onClickCapture={event => {
            if (dragged.current) { event.preventDefault(); event.stopPropagation(); }
          }}
        >
          {ITEMS.map((item, index) => {
            let offset = (index - active + ITEMS.length) % ITEMS.length;
            if (offset > 2) offset -= ITEMS.length;
            const centered = offset === 0;
            const depth = Math.abs(offset);
            const Icon = item.icon;
            return (
              <motion.div
                key={item.id}
                className={styles.slot}
                style={{ zIndex: 3 - depth }}
                initial={false}
                animate={{
                  x: `${offset * 69}%`, y: depth * 14,
                  z: -depth * 85, rotateY: offset * -24,
                  scale: centered ? 1 : depth === 1 ? 0.88 : 0.75,
                }}
                transition={reducedMotion ? { duration: 0 } : spring}
              >
                <motion.button
                  type="button"
                  className={styles.asset}
                  data-active={centered}
                  data-art={item.id}
                  aria-label={t(`Chọn ${item.title}`, `Select ${item.title}`)}
                  aria-pressed={centered}
                  tabIndex={centered ? 0 : -1}
                  style={{ rotateX: centered && !reducedMotion ? rotateX : 0, rotateY: centered && !reducedMotion ? rotateY : 0 }}
                  onClick={() => select(index)}
                  onPointerMove={centered ? tilt : undefined}
                  onPointerLeave={resetTilt}
                  onBlur={resetTilt}
                >
                  <span className={styles.artwork} aria-hidden="true">
                    {(item.id === 'design' || item.id === 'art') && !artworkFailed && (
                      <Image src={item.id === 'art' ? '/images/showcase/crystal-peak.webp' : '/images/showcase/blue-ribbon.webp'} alt="" fill unoptimized sizes="(max-width: 639px) 260px, 350px" draggable={false} onError={() => setArtworkFailed(true)} />
                    )}
                    {item.id === 'code' && <span className={styles.codeArt}>
                      <span className={styles.codeToolbar}><i /><i /><i /><span>ownership.sol</span></span>
                      <Code2 size={68} strokeWidth={1.2} />
                      <span className={styles.codeLines}><i /><i /><i /><i /><i /></span>
                      <span className={styles.codeCaption}>function create() public</span>
                    </span>}
                    {item.id === 'geometry' && <span className={styles.geometryArt}>
                      <span className={styles.cube}><i /><i /><i /></span>
                      <span className={`${styles.cube} ${styles.smallCube}`}><i /><i /><i /></span>
                    </span>}
                    {item.id === 'audio' && <span className={styles.audioArt}>
                      <span className={styles.audioOrbit} />
                      <span className={styles.waveform}>{WAVEFORM.map((height, i) => <i key={i} style={{ height: `${height}%` }} />)}</span>
                      <span className={styles.audioCaption}>WAV / 48 kHz / 24-bit</span>
                    </span>}
                  </span>
                  <span className={styles.cardBottom}>
                    <span className={styles.category}><Icon size={14} />{lang === 'VN' ? item.vn : item.en}<span>{item.format}</span></span>
                    <span className={styles.title}>{item.title}</span>
                    <span className={styles.ownership}><Fingerprint size={16} />{t('Dấu ấn sở hữu số', 'A digital ownership signature')}</span>
                  </span>
                  <motion.span aria-hidden="true" className={styles.reflection} style={{ background: centered ? reflection : undefined }} />
                </motion.button>
              </motion.div>
            );
          })}
        </motion.div>
      </div>

      <div className="relative z-10 flex flex-col items-center gap-3">
        <div className="flex max-w-[260px] flex-wrap items-center justify-center gap-x-3 sm:max-w-none sm:flex-nowrap sm:gap-5">
          <Button type="button" variant="outline" size="icon" className="size-11 cursor-pointer rounded-full border-brand-cobalt/20 bg-bg-card/80 text-text-primary backdrop-blur-sm hover:border-brand-cobalt/60" onClick={() => select(active - 1)} aria-label={t('Tài sản trước', 'Previous asset')}><ChevronLeft /></Button>
          <div className="order-first flex w-full items-center justify-center gap-0.5 sm:order-none sm:w-auto">
            {ITEMS.map((item, index) => <button
              key={item.id} type="button"
              className="group flex size-11 cursor-pointer items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-brand-cobalt"
              aria-label={t(`Hiện ${item.title}`, `Show ${item.title}`)}
              aria-pressed={active === index}
              onClick={() => select(index)}
            ><span className={`h-1.5 rounded-full transition-[width,background-color] duration-200 motion-reduce:transition-none ${active === index ? 'w-7 bg-brand-cobalt' : 'w-1.5 bg-text-muted/40 group-hover:bg-brand-cobalt/70'}`} /></button>)}
          </div>
          <Button type="button" variant="outline" size="icon" className="size-11 cursor-pointer rounded-full border-brand-cobalt/20 bg-bg-card/80 text-text-primary backdrop-blur-sm hover:border-brand-cobalt/60" onClick={() => select(active + 1)} aria-label={t('Tài sản tiếp theo', 'Next asset')}><ChevronRight /></Button>
        </div>
        <p role="status" aria-live={focused || hovered ? 'polite' : 'off'} aria-atomic="true" className="sr-only">{ITEMS[active].title} · {active + 1} / {ITEMS.length}</p>
      </div>
    </div>
  );
}
