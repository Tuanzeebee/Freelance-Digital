'use client';
// Decides when a product tour runs (ADR-051). One rule covers every case:
// every POLL_MS, while no tour is open, take the tour asked for by ? or
// Settings (for PENDING_MS) or else the one pickAutoTour offers, and start it
// only once no other modal dialog is open and one of its targets is on screen.
// So the main tour waits for the profile dialog after onboarding to close, and
// a screen tour waits for its data to render.
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

import { markTourSeen, useSession } from '../../../lib/session';
import { pickAutoTour, tourById, tourForScreen, type TourId, type TourRole } from '../../../lib/tours';
import { isTargetVisible, TourOverlay } from './TourOverlay';

export const POLL_MS = 500;
export const PENDING_MS = 5000;
export const HELP_WAIT_MS = 1000;

/** The header's ? button lives outside the provider (ClientLayout), so it asks by event. */
export const TOUR_HELP_EVENT = 'prova:tour-help';
export function requestTourHelp() {
  window.dispatchEvent(new Event(TOUR_HELP_EVENT));
}

interface TourApi { start: (id: TourId) => void; active: TourId | null }
const TourContext = createContext<TourApi>({ start: () => {}, active: null });

/** Outside a provider: a no-op start, so headers and settings render anywhere. */
export function useTour(): TourApi {
  return useContext(TourContext);
}

function otherModalOpen() {
  return !!document.querySelector('[role="dialog"][aria-modal="true"]');
}

export function TourProvider({ role, screen, lang, children }: {
  role: TourRole; screen: string; lang: 'VN' | 'EN'; children: React.ReactNode;
}) {
  const session = useSession();
  const [active, setActive] = useState<TourId | null>(null);
  // 'help' (from ?) is resolved on each tick, not on click: a wizard step that is
  // still animating in is not on screen yet when the button is pressed.
  const pending = useRef<{ id: TourId | 'help'; until: number } | null>(null);
  const seen = session?.toursSeen;

  const start = useCallback((id: TourId | 'help') => {
    pending.current = { id, until: Date.now() + PENDING_MS };
  }, []);

  useEffect(() => {
    const onHelp = () => start('help');
    window.addEventListener(TOUR_HELP_EVENT, onHelp);
    return () => window.removeEventListener(TOUR_HELP_EVENT, onHelp);
  }, [start]);

  useEffect(() => {
    if (!session || active) return;
    const tick = () => {
      const p = pending.current;
      if (p && Date.now() > p.until) pending.current = null;
      const asked = pending.current;
      // A screen without its own tour gets the main tour, after HELP_WAIT_MS so a step change can finish.
      const id = asked?.id === 'help'
        ? tourForScreen(screen, role, isTargetVisible)?.id ?? (Date.now() > asked.until - PENDING_MS + HELP_WAIT_MS ? 'main' : null)
        : asked?.id ?? (seen ? pickAutoTour({ screen, role, seen, isVisible: isTargetVisible }) : null);
      if (!id || otherModalOpen()) return;
      if (!tourById(id).steps.some((s) => isTargetVisible(s.target))) return;
      pending.current = null;
      setActive(id);
    };
    const timer = window.setInterval(tick, POLL_MS);
    return () => window.clearInterval(timer);
  }, [session, active, screen, role, seen]);

  // Leaving the screen ends its tour unseen, so it is offered again next visit.
  const screenAtStart = useRef(screen);
  useEffect(() => {
    if (active) screenAtStart.current = screen;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- remember the screen only when a tour opens
  }, [active]);
  useEffect(() => {
    if (active && active !== 'main' && screen !== screenAtStart.current) setActive(null);
  }, [screen, active]);

  const close = useCallback(() => {
    if (active) void markTourSeen(active);
    setActive(null);
  }, [active]);

  return (
    <TourContext.Provider value={{ start, active }}>
      {children}
      {active && <TourOverlay key={active} tour={tourById(active)} lang={lang} onClose={close} />}
    </TourContext.Provider>
  );
}
