"use client";

import { useEffect, useRef, type RefObject } from 'react';

const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

/**
 * Keyboard and focus handling of a modal dialog (`role="dialog"` `aria-modal`), for as long as the component using it is mounted:
 * focus moves to the first button on mount, Tab and Shift+Tab stay inside `ref`'s element, Escape calls `onClose`,
 * and on unmount focus goes back to `returnFocusTo`, or to whatever had focus on mount when none is given
 * (pass the trigger itself: Safari does not focus a button on click).
 */
export function useDialogFocus(ref: RefObject<HTMLElement | null>, onClose: () => void, returnFocusTo?: HTMLElement | null): void {
  // Latest callback without re-subscribing the listener on every render.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    const trigger = returnFocusTo ?? (document.activeElement as HTMLElement | null);
    const dialog = ref.current;
    dialog?.querySelector<HTMLElement>('button')?.focus();

    // On document, not on the dialog: clicking plain text can leave focus on <body>, where a dialog-level handler never fires.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        // Not a no-op: it keeps the key from bubbling on to window, where DashboardHeader also listens for Escape.
        e.stopPropagation();
        onCloseRef.current();
      } else if (e.key === 'Tab' && dialog) {
        const els = dialog.querySelectorAll<HTMLElement>(FOCUSABLE);
        if (!els.length) return;
        const first = els[0];
        const last = els[els.length - 1];
        const active = document.activeElement;
        if (!dialog.contains(active)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        } else if (e.shiftKey && (active === first || active === dialog)) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && active === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      trigger?.focus();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once per open
  }, []);
}
