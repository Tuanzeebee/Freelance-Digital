import React, { useRef, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import { useDialogFocus } from './useDialogFocus';

function Dialog({ onClose, returnFocusTo }: { onClose: () => void; returnFocusTo?: HTMLElement | null }) {
  const ref = useRef<HTMLDivElement>(null);
  useDialogFocus(ref, onClose, returnFocusTo);
  return (
    <div ref={ref} role="dialog" aria-modal="true" tabIndex={-1}>
      <button type="button">first</button>
      <input aria-label="middle" />
      <button type="button">last</button>
    </div>
  );
}

/** A trigger outside the dialog, and the dialog shown or not. */
function Page({ open, onClose = () => {}, passTrigger = true }: { open: boolean; onClose?: () => void; passTrigger?: boolean }) {
  const [trigger, setTrigger] = useState<HTMLButtonElement | null>(null);
  return (
    <>
      <button type="button" ref={setTrigger}>
        trigger
      </button>
      {open && <Dialog onClose={onClose} returnFocusTo={passTrigger ? trigger : undefined} />}
    </>
  );
}

const btn = (name: string) => screen.getByRole('button', { name });

describe('useDialogFocus', () => {
  afterEach(cleanup);

  it('TestUseDialogFocus_Mount_FocusesTheFirstButton', () => {
    render(<Page open />);
    expect(document.activeElement).toBe(btn('first'));
  });

  it('TestUseDialogFocus_TabOnLast_WrapsToFirst', () => {
    render(<Page open />);
    btn('last').focus();
    expect(fireEvent.keyDown(btn('last'), { key: 'Tab' })).toBe(false); // default prevented
    expect(document.activeElement).toBe(btn('first'));
  });

  it('TestUseDialogFocus_ShiftTabOnFirst_WrapsToLast', () => {
    render(<Page open />);
    expect(document.activeElement).toBe(btn('first'));
    expect(fireEvent.keyDown(btn('first'), { key: 'Tab', shiftKey: true })).toBe(false);
    expect(document.activeElement).toBe(btn('last'));
  });

  it('TestUseDialogFocus_ShiftTabOnTheDialogItself_WrapsToLast', () => {
    render(<Page open />);
    const dialog = screen.getByRole('dialog');
    dialog.focus();
    expect(fireEvent.keyDown(dialog, { key: 'Tab', shiftKey: true })).toBe(false);
    expect(document.activeElement).toBe(btn('last'));
  });

  it('TestUseDialogFocus_TabInTheMiddle_IsLeftToTheBrowser', () => {
    render(<Page open />);
    const middle = screen.getByLabelText('middle');
    middle.focus();
    expect(fireEvent.keyDown(middle, { key: 'Tab' })).toBe(true);
    expect(fireEvent.keyDown(middle, { key: 'Tab', shiftKey: true })).toBe(true);
    expect(document.activeElement).toBe(middle);
  });

  it('TestUseDialogFocus_TabWithFocusOutsideTheDialog_PullsItBackIn', () => {
    render(<Page open />);
    (document.activeElement as HTMLElement).blur(); // e.g. after selecting text
    expect(document.activeElement).toBe(document.body);
    expect(fireEvent.keyDown(document.body, { key: 'Tab' })).toBe(false);
    expect(document.activeElement).toBe(btn('first'));

    btn('trigger').focus();
    expect(fireEvent.keyDown(btn('trigger'), { key: 'Tab', shiftKey: true })).toBe(false);
    expect(document.activeElement).toBe(btn('last'));
  });

  it('TestUseDialogFocus_Escape_CallsOnCloseAndStopsAtDocument', () => {
    const onClose = vi.fn();
    const onWindowKey = vi.fn();
    window.addEventListener('keydown', onWindowKey);
    try {
      render(<Page open onClose={onClose} />);
      fireEvent.keyDown(document.body, { key: 'Escape' }); // focus need not be inside the dialog
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(onWindowKey).not.toHaveBeenCalled(); // DashboardHeader's window listener must not also see it
      fireEvent.keyDown(document, { key: 'a' });
      expect(onClose).toHaveBeenCalledTimes(1);
    } finally {
      window.removeEventListener('keydown', onWindowKey);
    }
  });

  it('TestUseDialogFocus_OnCloseChangesBetweenRenders_TheLatestOneIsCalled', () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = render(<Page open onClose={first} />);
    rerender(<Page open onClose={second} />);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('TestUseDialogFocus_Unmount_ReturnsFocusToTheTrigger', () => {
    const { rerender } = render(<Page open={false} />);
    btn('trigger').focus();
    rerender(<Page open />);
    expect(document.activeElement).toBe(btn('first'));
    rerender(<Page open={false} />);
    expect(document.activeElement).toBe(btn('trigger'));
  });

  it('TestUseDialogFocus_UnmountWithoutATrigger_ReturnsFocusToWhoeverHadItOnMount', () => {
    const { rerender } = render(<Page open={false} passTrigger={false} />);
    btn('trigger').focus();
    rerender(<Page open passTrigger={false} />);
    rerender(<Page open={false} passTrigger={false} />);
    expect(document.activeElement).toBe(btn('trigger'));
  });

  it('TestUseDialogFocus_AfterUnmount_KeysAreIgnored', () => {
    const onClose = vi.fn();
    const { rerender } = render(<Page open onClose={onClose} />);
    rerender(<Page open={false} onClose={onClose} />);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
  });
});
