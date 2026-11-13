'use client';

import React, { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { Hand, Mouse, Box, Code2, AudioLines } from 'lucide-react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';
import { HERO_ASSETS } from './hero-gallery-assets';
import { clampRotation, dragIntent } from './hero-gallery-model';
import type { GalleryFrame, createGalleryRenderer } from './hero-gallery-renderer';
import type { LandingLang } from './landing-types';
import styles from './hero.module.css';

type Renderer = ReturnType<typeof createGalleryRenderer>;

export default function HeroGallery({ lang, sectionRef }: { lang: LandingLang; sectionRef: React.RefObject<HTMLElement | null> }) {
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<Renderer | null>(null);
  const wake = useRef<() => void>(() => {});
  const frame = useRef<GalleryFrame>({ progress: 0, yaw: 0, pitch: 0 });
  const target = useRef({ yaw: 0, pitch: 0 });
  const momentum = useRef(0);
  const gesture = useRef<{ id: number; x: number; y: number; lastX: number; lastY: number; kind: string; rotating: boolean } | null>(null);
  const [mode, setMode] = useState<'loading' | 'webgl' | 'static' | 'fallback'>('loading');
  const vn = lang === 'VN';

  useGSAP(() => {
    gsap.registerPlugin(ScrollTrigger, useGSAP);
    // Child layout effects run before React attaches an ancestor's ref.
    const section = sectionRef.current ?? host.current?.closest('section');
    if (!section) return;
    const copy = section.querySelector<HTMLElement>(`.${styles.copy}`);
    const hints = host.current?.querySelector<HTMLElement>(`.${styles.instructions}`);
    const mm = gsap.matchMedia();
    mm.add({ desktop: '(min-width: 1024px)', mobile: '(max-width: 1023px)', reduce: '(prefers-reduced-motion: reduce)' }, (context) => {
      if (context.conditions?.reduce) return;
      const desktop = context.conditions?.desktop;
      gsap.to(frame.current, {
        progress: 1, ease: 'none',
        scrollTrigger: {
          trigger: section,
          start: desktop ? 'top top' : 'top 35%',
          end: desktop ? () => `+=${Math.max(1, section.offsetHeight - (host.current?.parentElement?.offsetHeight ?? window.innerHeight))}` : 'bottom top',
          scrub: 0.35, invalidateOnRefresh: true,
        },
        onUpdate: () => {
          if (desktop) {
            const p = Math.max(0, Math.min(1, (frame.current.progress - 0.12) / 0.48));
            copy?.style.setProperty('--hero-copy-y', `${-80 * p * p * (3 - 2 * p)}px`);
            hints?.style.setProperty('--gallery-hint-opacity', String(1 - Math.max(0, Math.min(1, (frame.current.progress - 0.08) / 0.32))));
          }
          wake.current();
        },
      });
      return () => {
        frame.current.progress = 0;
        copy?.style.removeProperty('--hero-copy-y');
        hints?.style.removeProperty('--gallery-hint-opacity');
      };
    });
    return () => mm.revert();
  }, { scope: host, dependencies: [sectionRef] });

  useEffect(() => {
    const element = host.current;
    const surface = canvas.current;
    if (!element || !surface) return;
    let stopped = false;
    let raf = 0;
    let visible = true;
    let contextAvailable = true;
    let painted = false;
    let prepared = false;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const compactMedia = window.matchMedia?.('(max-width: 1023px)');
    const draw = () => {
      raf = 0;
      if (stopped || !prepared || !contextAvailable || !visible || document.hidden || !renderer.current) return;
      if (!gesture.current?.rotating && Math.abs(momentum.current) > 0.0001) {
        target.current.yaw = clampRotation(target.current.yaw + momentum.current);
        momentum.current *= 0.9;
      }
      const state = frame.current;
      state.yaw += (target.current.yaw - state.yaw) * 0.16;
      state.pitch += (target.current.pitch - state.pitch) * 0.16;
      try {
        renderer.current.render(state);
        if (!painted) { painted = true; setMode('webgl'); }
      } catch {
        contextAvailable = false;
        renderer.current.dispose(false); renderer.current = null;
        setMode('fallback'); return;
      }
      if (Math.abs(target.current.yaw - state.yaw) + Math.abs(target.current.pitch - state.pitch) > 0.0001 || Math.abs(momentum.current) > 0.0001) schedule();
    };
    const schedule = () => { if (!raf && !stopped && contextAvailable && visible && !document.hidden) raf = requestAnimationFrame(draw); };
    wake.current = schedule;
    const size = () => {
      const rect = surface.getBoundingClientRect();
      renderer.current?.resize(Math.max(1, rect.width), Math.max(1, rect.height));
      schedule();
    };
    let generation = 0;
    const initialise = async () => {
      const token = ++generation;
      renderer.current?.dispose(false); renderer.current = null;
      painted = false; prepared = false;
      if (reduce?.matches) { setMode('static'); return; }
      setMode('loading');
      try {
        const { createGalleryRenderer } = await import('./hero-gallery-renderer');
        if (stopped || token !== generation) return;
        const next = createGalleryRenderer(surface, compactMedia?.matches ?? element.clientWidth < 1024, schedule);
        renderer.current = next;
        contextAvailable = true;
        size();
        await next.prepare();
        if (stopped || token !== generation) { next.dispose(false); return; }
        prepared = true; schedule();
      } catch {
        if (!stopped && token === generation) {
          renderer.current?.dispose(false); renderer.current = null;
          setMode('fallback');
        }
      }
    };
    const lost = (event: Event) => { event.preventDefault(); contextAvailable = false; cancelAnimationFrame(raf); raf = 0; setMode('fallback'); };
    const preferenceChanged = () => { void initialise(); };
    surface.addEventListener('webglcontextlost', lost);
    surface.addEventListener('webglcontextrestored', preferenceChanged);
    reduce?.addEventListener('change', preferenceChanged);
    compactMedia?.addEventListener('change', preferenceChanged);
    const resized = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(size) : null;
    resized?.observe(element);
    window.addEventListener('resize', size);
    document.addEventListener('visibilitychange', schedule);
    const intersection = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver((entries) => {
      // Rapid scroll/resize can queue several visibility changes for this target.
      const entry = entries.reduce<IntersectionObserverEntry | undefined>((latest, next) => {
        if (next.target !== element) return latest;
        return !latest || next.time >= latest.time ? next : latest;
      }, undefined);
      if (!entry) return;
      visible = entry.isIntersecting;
      if (visible) schedule(); else { cancelAnimationFrame(raf); raf = 0; }
    }, { rootMargin: '100px' }) : null;
    intersection?.observe(element);
    void initialise();
    return () => {
      stopped = true; generation++; wake.current = () => {};
      cancelAnimationFrame(raf); resized?.disconnect(); intersection?.disconnect();
      window.removeEventListener('resize', size); document.removeEventListener('visibilitychange', schedule);
      reduce?.removeEventListener('change', preferenceChanged); compactMedia?.removeEventListener('change', preferenceChanged);
      surface.removeEventListener('webglcontextlost', lost); surface.removeEventListener('webglcontextrestored', preferenceChanged);
      renderer.current?.dispose(true); renderer.current = null;
    };
  }, []);

  const rotate = (amount: number) => { momentum.current = 0; target.current.yaw = clampRotation(target.current.yaw + amount); wake.current(); };
  const reset = () => { momentum.current = 0; target.current = { yaw: 0, pitch: 0 }; wake.current(); };

  return (
    <div ref={host} className={styles.gallery} data-gallery-mode={mode}>
      <div className={styles.stageInput} tabIndex={mode === 'webgl' ? 0 : -1} role="group"
        aria-label={vn ? 'Trưng bày Asset 3D tương tác' : 'Interactive 3D Asset gallery'} aria-describedby="gallery-instructions gallery-keyboard-instructions"
        onKeyDown={(event) => {
          if (mode !== 'webgl') return;
          if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); rotate(event.key === 'ArrowLeft' ? -0.08 : 0.08); }
          if (event.key === 'Home') { event.preventDefault(); reset(); }
        }}
        onPointerDown={(event) => {
          if (mode !== 'webgl' || event.button !== 0) return;
          gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY, lastX: event.clientX, lastY: event.clientY, kind: event.pointerType, rotating: false };
          momentum.current = 0;
          if (event.pointerType !== 'touch') event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          const drag = gesture.current;
          if (!drag || drag.id !== event.pointerId) return;
          const intent = dragIntent(event.clientX - drag.x, event.clientY - drag.y, drag.kind);
          if (!drag.rotating && intent === 'scroll') { gesture.current = null; return; }
          if (intent === 'pending') return;
          if (!drag.rotating) { drag.rotating = true; event.currentTarget.setPointerCapture(event.pointerId); }
          const delta = (event.clientX - drag.lastX) * 0.0018;
          target.current.yaw = clampRotation(target.current.yaw + delta);
          target.current.pitch = Math.max(-0.08, Math.min(0.08, target.current.pitch + (event.clientY - drag.lastY) * 0.0006));
          momentum.current = delta * 0.25;
          drag.lastX = event.clientX; drag.lastY = event.clientY; wake.current();
        }}
        onPointerUp={() => { gesture.current = null; wake.current(); }}
        onPointerCancel={() => { gesture.current = null; momentum.current = 0; }}
        onLostPointerCapture={() => { gesture.current = null; }}>
        <canvas ref={canvas} className={styles.canvas} aria-hidden="true" />
      </div>
      <div className={styles.fallback} aria-hidden={mode === 'webgl'}>
        {HERO_ASSETS.map((asset) => <div key={asset.format} className={`${styles.fallbackCard} ${styles[asset.kind]}`}>
          <div className={styles.fallbackArt}>{'image' in asset ? <Image src={asset.image} alt="" fill unoptimized sizes="(max-width: 1023px) 45vw, 380px" /> : asset.kind === 'code' ? <Code2 /> : asset.kind === 'geometry' ? <Box /> : <AudioLines />}</div>
          <span>{asset.title}<small>{asset.format}</small></span>
        </div>)}
      </div>
      <p id="gallery-instructions" className={styles.instructions}>{mode === 'static' || mode === 'fallback'
        ? <span>{vn ? 'Mã nguồn, thiết kế, 3D và âm thanh. Dấu ấn của bạn.' : 'Code, design, 3D and sound. Your digital signature.'}</span>
        : <><span><Hand size={19} />{vn ? 'Kéo ngang để xoay' : 'Drag to rotate'}</span><span><Mouse size={19} />{vn ? 'Cuộn để khám phá' : 'Scroll to explore'}</span></>}</p>
      <span id="gallery-keyboard-instructions" className="sr-only">{vn ? 'Dùng phím mũi tên trái/phải để xoay, Home để đặt lại. ' : 'Use left/right arrows to rotate, Home to reset. '}{HERO_ASSETS.map((a) => `${a.title} (${a.format})`).join(', ')}</span>
    </div>
  );
}
