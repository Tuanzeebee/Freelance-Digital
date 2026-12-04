"use client";

import { useEffect, useRef } from 'react';

/**
 * Escape closes an open popover (the header menus behind a click-outside backdrop). Not a modal:
 * focus is not trapped, the trigger keeps the focus it got from the click. For dialogs use useDialogFocus.
 */
export function useEscape(open: boolean, onEscape: () => void): void {
  const ref = useRef(onEscape);
  useEffect(() => {
    ref.current = onEscape;
  });
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Stops the key at document so DashboardHeader's window listener does not also act on it.
      e.stopPropagation();
      ref.current();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);
}
