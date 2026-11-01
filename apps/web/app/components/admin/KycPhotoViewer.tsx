'use client';
// Full-screen view of a document photo. It shows the blobs the review screen already holds, so opening it
// reads nothing from the server and adds no entry to the image access log. Rotating only changes how a
// photo is shown: the stored photo and the automatic reading stay as they were.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, Minus, Plus, RotateCcw, RotateCcwSquare, RotateCwSquare, X } from 'lucide-react';
import type { KycSide } from '../../../lib/kyc';

type Lang = 'VN' | 'EN';

const MIN_ZOOM = 1;
const MAX_ZOOM = 6;
const ZOOM_STEP = 0.5;
const CENTERED = { x: 0, y: 0 };
const QUARTER_TURN = 90;

interface KycPhotoViewerProps {
  photos: { side: KycSide; url: string; title: string }[];
  start: KycSide;
  lang: Lang;
  onClose: () => void;
}

export default function KycPhotoViewer({ photos, start, lang, onClose }: KycPhotoViewerProps) {
  const tr = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const [index, setIndex] = useState(() => Math.max(0, photos.findIndex(p => p.side === start)));
  const [zoom, setZoom] = useState(MIN_ZOOM);
  const [offset, setOffset] = useState(CENTERED);
  const [turns, setTurns] = useState<Partial<Record<KycSide, number>>>({});
  const [fit, setFit] = useState(1);
  const stage = useRef<HTMLDivElement>(null);
  const shown = useRef<HTMLImageElement>(null);
  const drag = useRef<{ pointerX: number; pointerY: number; x: number; y: number } | null>(null);
  const photo = photos[index];
  const side = photo.side;
  const rotation = turns[side] ?? 0;
  const sideways = rotation % 180 !== 0;

  const zoomBy = useCallback((change: number) => {
    setZoom(current => {
      const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, current + change));
      if (next === MIN_ZOOM) setOffset(CENTERED);
      return next;
    });
  }, []);
  const center = useCallback(() => {
    setZoom(MIN_ZOOM);
    setOffset(CENTERED);
  }, []);
  const reset = useCallback(() => {
    center();
    setTurns(current => ({ ...current, [side]: 0 }));
  }, [center, side]);
  const turn = useCallback((by: number) => {
    setIndex(current => (current + by + photos.length) % photos.length);
    center();
  }, [center, photos.length]);
  const rotate = useCallback((by: number) => {
    setTurns(current => ({ ...current, [side]: ((current[side] ?? 0) + by + 360) % 360 }));
  }, [side]);

  // A CSS transform does not reflow the photo, so a sideways one is shrunk to stay inside the stage.
  const measure = useCallback(() => {
    const box = stage.current;
    const img = shown.current;
    if (!box || !img?.offsetWidth) return;
    setFit(sideways ? Math.min(1, box.clientWidth / img.offsetHeight, box.clientHeight / img.offsetWidth) : 1);
  }, [sideways]);
  useEffect(() => {
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [measure, photo.url]);

  // Read while rendering: by the time an effect runs, autoFocus has already moved focus to the close button.
  const [opener] = useState(() => document.activeElement);
  useEffect(() => () => { if (opener instanceof HTMLElement) opener.focus(); }, [opener]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowLeft') turn(-1);
      else if (e.key === 'ArrowRight') turn(1);
      else if (e.key === '+' || e.key === '=') zoomBy(ZOOM_STEP);
      else if (e.key === '-') zoomBy(-ZOOM_STEP);
      else if (e.key === '0') reset();
      else if (e.key === 'r' || e.key === 'R') rotate(QUARTER_TURN);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, reset, rotate, turn, zoomBy]);

  // React's wheel listener is passive, and the page behind must not scroll while zooming.
  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomBy(e.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP);
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, [zoomBy]);

  const button = 'w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed';

  return createPortal(<div role="dialog" aria-modal="true" aria-label={photo.title} className="fixed inset-0 z-[120] bg-black/90 flex flex-col text-left">
    <div className="flex items-center gap-2 p-3">
      <p className="flex-1 min-w-0 truncate text-sm font-bold text-white">{photo.title}</p>
      <button type="button" onClick={() => zoomBy(-ZOOM_STEP)} disabled={zoom <= MIN_ZOOM} aria-label={tr('Thu nhỏ', 'Zoom out')} className={button}><Minus className="w-4 h-4" /></button>
      <span aria-live="polite" className="w-12 text-center text-xs font-bold text-white">{Math.round(zoom * 100)}%</span>
      <button type="button" onClick={() => zoomBy(ZOOM_STEP)} disabled={zoom >= MAX_ZOOM} aria-label={tr('Phóng to', 'Zoom in')} className={button}><Plus className="w-4 h-4" /></button>
      <button type="button" onClick={() => rotate(-QUARTER_TURN)} aria-label={tr('Xoay trái', 'Rotate left')} className={button}><RotateCcwSquare className="w-4 h-4" /></button>
      <button type="button" onClick={() => rotate(QUARTER_TURN)} aria-label={tr('Xoay phải', 'Rotate right')} className={button}><RotateCwSquare className="w-4 h-4" /></button>
      <button type="button" onClick={reset} aria-label={tr('Về mặc định', 'Reset')} className={button}><RotateCcw className="w-4 h-4" /></button>
      <button type="button" onClick={onClose} autoFocus aria-label={tr('Đóng', 'Close')} className={button}><X className="w-4 h-4" /></button>
    </div>
    <div
      ref={stage}
      onPointerDown={e => {
        if (zoom <= MIN_ZOOM) return;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        drag.current = { pointerX: e.clientX, pointerY: e.clientY, x: offset.x, y: offset.y };
      }}
      onPointerMove={e => {
        const from = drag.current;
        if (from) setOffset({ x: from.x + e.clientX - from.pointerX, y: from.y + e.clientY - from.pointerY });
      }}
      onPointerUp={() => { drag.current = null; }}
      onPointerCancel={() => { drag.current = null; }}
      className={`relative flex-1 min-h-0 overflow-hidden flex items-center justify-center touch-none select-none ${zoom > MIN_ZOOM ? 'cursor-grab active:cursor-grabbing' : ''}`}
    >
      <img ref={shown} src={photo.url} alt={photo.title} draggable={false} onLoad={measure} style={{ transform: `translate(${offset.x}px, ${offset.y}px) rotate(${rotation}deg) scale(${zoom * fit})` }} className="max-w-full max-h-full object-contain" />
      {photos.length > 1 && <>
        <button type="button" onClick={() => turn(-1)} aria-label={tr('Ảnh trước', 'Previous photo')} className={`${button} absolute left-3 top-1/2 -translate-y-1/2`}><ChevronLeft className="w-5 h-5" /></button>
        <button type="button" onClick={() => turn(1)} aria-label={tr('Ảnh sau', 'Next photo')} className={`${button} absolute right-3 top-1/2 -translate-y-1/2`}><ChevronRight className="w-5 h-5" /></button>
      </>}
    </div>
  </div>, document.body);
}
