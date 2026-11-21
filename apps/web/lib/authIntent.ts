'use client';
// Pointing at, focusing or touching a [data-auth-intent] button starts loading Privy before the
// click, so its invisible Turnstile has a token by the time the user picks a method (ADR-056 keeps
// Privy off pages where nobody is about to sign in).
import { useEffect, useRef } from 'react';

const EVENTS = ['pointerover', 'focusin', 'touchstart'] as const;

export function useAuthIntent(onIntent: () => void): void {
  const cb = useRef(onIntent);
  useEffect(() => {
    cb.current = onIntent;
  });
  useEffect(() => {
    const listener = (e: Event) => {
      if (e.target instanceof Element && e.target.closest('[data-auth-intent]')) cb.current();
    };
    for (const type of EVENTS) document.addEventListener(type, listener, { passive: true });
    return () => {
      for (const type of EVENTS) document.removeEventListener(type, listener);
    };
  }, []);
}
