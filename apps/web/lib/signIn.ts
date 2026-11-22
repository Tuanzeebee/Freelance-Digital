'use client';
// "Sign in to buy / apply" on the public products page opens the sign-in modal over that page
// (ClientLayout listens), so the guest comes back to the asset or job they had open.
import { useWindowEvent } from './nav';

const SIGN_IN_EVENT = 'prova:sign-in';

/** Opens the sign-in modal over the screen a guest is on (the public products page), so they come back to it. */
export function requestSignIn(): void {
  window.dispatchEvent(new Event(SIGN_IN_EVENT));
}

/** onClick of a guest's "Sign in to …" link: open the modal here instead of following its /?v=login fallback. */
export function signIn(e: { preventDefault(): void; stopPropagation(): void }): void {
  e.preventDefault();
  e.stopPropagation(); // a card behind the link opens the asset
  requestSignIn();
}

export function useSignInRequests(handler: () => void): void {
  useWindowEvent(SIGN_IN_EVENT, handler);
}
