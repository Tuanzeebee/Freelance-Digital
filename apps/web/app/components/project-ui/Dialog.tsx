import React, { useId, useRef } from 'react';

import { useDialogFocus } from '../../../lib/useDialogFocus';

/** Button styles of a dialog's action row. */
export const DIALOG_BTN = {
  cancel:
    'px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold cursor-pointer',
  primary: 'px-4 py-2 rounded-xl bg-brand-cobalt hover:opacity-90 text-white text-xs font-extrabold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed',
  danger: 'px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed',
};

interface DialogProps {
  /** Also the dialog's accessible name. */
  title: React.ReactNode;
  children?: React.ReactNode;
  /** The button row, right-aligned. */
  actions: React.ReactNode;
  onClose: () => void;
  /** The element that opened it; focus goes back there on close. */
  returnFocusTo?: HTMLElement | null;
  /** 'wide' for a list to read (default: a small confirmation). */
  size?: 'default' | 'wide';
}

/** A small centred modal: focus moves in and is kept inside, Escape and a click outside close it. */
export default function Dialog({ title, children, actions, onClose, returnFocusTo, size = 'default' }: DialogProps) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useDialogFocus(ref, onClose, returnFocusTo);
  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/40 backdrop-blur-sm p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`w-full ${size === 'wide' ? 'max-w-2xl' : 'max-w-md'} outline-none bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800 rounded-3xl shadow-xl p-6 space-y-4 text-left`}
      >
        <h2 id={titleId} className="text-base font-extrabold text-slate-950 dark:text-white font-heading break-words">
          {title}
        </h2>
        {children}
        <div className="flex justify-end gap-2.5">{actions}</div>
      </div>
    </div>
  );
}
