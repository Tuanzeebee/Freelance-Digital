"use client";

import React from 'react';
import { motion } from 'motion/react';
import { Loader2 } from 'lucide-react';

interface LoadingOverlayProps {
  message: string;
}

/** Floats over the current screen while a view switches or the session is restored:
 * a thin bar on top and a status chip, the page stays visible underneath. */
export default function LoadingOverlay({ message }: LoadingOverlayProps) {
  return (
    // Transparent shield: no click lands on the screen that is being left.
    <div className="fixed inset-0 z-[9999] cursor-progress">
      <div className="absolute top-0 inset-x-0 h-[3px] overflow-hidden bg-brand-cobalt/15">
        {/* CSS honors reduced motion without changing the server/client DOM. */}
        <div className="h-full w-1/3 bg-brand-cobalt motion-safe:animate-[prova-loading-slide_1.1s_ease-in-out_infinite] motion-reduce:w-full motion-reduce:bg-brand-cobalt/70" />
      </div>
      <motion.div
        role="status"
        aria-live="polite"
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="absolute top-5 left-1/2 -translate-x-1/2 max-w-[calc(100vw-2rem)] flex items-center gap-2.5 px-4 py-2.5 rounded-2xl bg-bg-primary/95 backdrop-blur border border-slate-200 dark:border-slate-800 shadow-lg text-sm font-bold text-text-primary"
      >
        <Loader2 className="w-4 h-4 shrink-0 text-brand-cobalt motion-safe:animate-spin" aria-hidden />
        <span className="truncate">{message}</span>
      </motion.div>
    </div>
  );
}
