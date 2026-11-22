import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useAuthIntent } from './authIntent';

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
});

function setup() {
  document.body.innerHTML = '<button data-auth-intent><span id="inner">Login</span></button><button id="other">Other</button>';
  const onIntent = vi.fn();
  const hook = renderHook(() => useAuthIntent(onIntent));
  return { onIntent, hook, inner: document.getElementById('inner')!, other: document.getElementById('other')! };
}

describe('useAuthIntent', () => {
  it.each(['pointerover', 'focusin', 'touchstart'])('reports %s on a sign-in button', (type) => {
    const { onIntent, inner } = setup();
    inner.dispatchEvent(new Event(type, { bubbles: true }));
    expect(onIntent).toHaveBeenCalledTimes(1);
  });

  it('ignores other elements', () => {
    const { onIntent, other } = setup();
    other.dispatchEvent(new Event('pointerover', { bubbles: true }));
    expect(onIntent).not.toHaveBeenCalled();
  });

  it('stops listening after unmount', () => {
    const { onIntent, hook, inner } = setup();
    hook.unmount();
    inner.dispatchEvent(new Event('focusin', { bubbles: true }));
    expect(onIntent).not.toHaveBeenCalled();
  });
});
