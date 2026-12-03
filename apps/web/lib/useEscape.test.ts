import { describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';

import { useEscape } from './useEscape';

const press = (key: string) => document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));

describe('useEscape', () => {
  it('TestUseEscape_Open_EscapeCallsClose_OtherKeysDoNot', () => {
    const close = vi.fn();
    renderHook(() => useEscape(true, close));
    press('Enter');
    expect(close).not.toHaveBeenCalled();
    press('Escape');
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('TestUseEscape_Closed_IgnoresEscape', () => {
    const close = vi.fn();
    renderHook(() => useEscape(false, close));
    press('Escape');
    expect(close).not.toHaveBeenCalled();
  });

  it('TestUseEscape_Unmounted_StopsListening', () => {
    const close = vi.fn();
    const { unmount } = renderHook(() => useEscape(true, close));
    unmount();
    press('Escape');
    expect(close).not.toHaveBeenCalled();
  });
});
