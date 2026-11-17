// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ session: { toursSeen: [] as string[] } as { toursSeen: string[] } | null, mark: vi.fn() }));
vi.mock('../../../lib/session', () => ({
  useSession: () => h.session,
  markTourSeen: (id: string) => { h.mark(id); return Promise.resolve(); },
}));
// One test-local screen tour next to the main tour.
vi.mock('../../../lib/tours', async (orig) => {
  const real = await orig<typeof import('../../../lib/tours')>();
  const step = (target: string) => ({ target, title: [target, target] as [string, string], body: ['b', 'b'] as [string, string] });
  const TOURS = [
    { id: 'main', roles: ['client'], screens: [] as string[], scope: undefined as string | undefined, title: ['Main', 'Main'], steps: [step('m1'), step('m2')] },
    { id: 'wallet', roles: ['client'], screens: ['wallet'], scope: 'w-step', title: ['Ví', 'Wallet'], steps: [step('w1')] },
  ];
  const tourById = (id: string) => TOURS.find((t) => t.id === id)!;
  const tourForScreen = (s: string, r: string, isVisible: (t: string) => boolean = () => true) =>
    TOURS.find((t) => t.roles.includes(r) && t.screens.includes(s) && (!t.scope || isVisible(t.scope)));
  const pickAutoTour = (a: { screen: string; role: string; seen: readonly string[] }) => {
    if (!a.seen.includes('main')) return 'main';
    const t = tourForScreen(a.screen, a.role);
    return t && !a.seen.includes(t.id) ? t.id : null;
  };
  return { ...real, TOURS, tourById, tourForScreen, pickAutoTour };
});

import { POLL_MS, requestTourHelp, TourProvider, useTour } from './TourProvider';

function targets(visible: string[]) {
  document.querySelectorAll('[data-tour]').forEach((e) => e.remove());
  for (const t of visible) {
    const el = document.createElement('div');
    el.setAttribute('data-tour', t);
    document.body.appendChild(el);
  }
}

function Replay() {
  const { start } = useTour();
  return <button type="button" onClick={() => start('main')}>replay</button>;
}

const mount = (screenId = 'home') =>
  render(<TourProvider role="client" screen={screenId} lang="VN"><Replay /></TourProvider>);
const tick = (n = 1) => act(() => { vi.advanceTimersByTime(POLL_MS * n); });

beforeEach(() => {
  vi.useFakeTimers();
  h.session = { toursSeen: [] };
  h.mark.mockReset();
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(
    { top: 10, left: 10, width: 50, height: 20, right: 60, bottom: 30, x: 10, y: 10, toJSON: () => ({}) } as DOMRect);
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('TourProvider', () => {
  it('TestTourProvider_UnseenMain_StartsOnTheNextTick', () => {
    targets(['m1']);
    mount();
    expect(screen.queryByRole('dialog')).toBeNull();
    tick();
    expect(screen.getByRole('heading').textContent).toBe('m1');
  });

  it('TestTourProvider_OtherModalOpen_WaitsUntilItCloses', () => {
    targets(['m1']);
    const modal = document.createElement('div');
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    document.body.appendChild(modal);
    mount();
    tick(3);
    expect(screen.queryByText('m1')).toBeNull();
    modal.remove();
    tick();
    expect(screen.getByRole('heading').textContent).toBe('m1');
  });

  it('TestTourProvider_AllTargetsHidden_DoesNotStartOrMark', () => {
    targets([]);
    mount();
    tick(4);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(h.mark).not.toHaveBeenCalled();
  });

  it('TestTourProvider_Skip_MarksSeenOnce', () => {
    targets(['m1', 'm2']);
    mount();
    tick();
    fireEvent.click(screen.getByText('Bỏ qua'));
    expect(h.mark).toHaveBeenCalledTimes(1);
    expect(h.mark).toHaveBeenCalledWith('main');
  });

  it('TestTourProvider_ReplayFromButton_RunsAlreadySeenTour', () => {
    h.session = { toursSeen: ['main', 'wallet'] };
    targets(['m1']);
    mount();
    tick(2);
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByText('replay'));
    tick();
    expect(screen.getByRole('heading').textContent).toBe('m1');
  });

  it('TestTourProvider_ScreenTour_LeavingScreenClosesUnseen', () => {
    h.session = { toursSeen: ['main'] };
    targets(['w1']);
    const r = mount('wallet');
    tick();
    expect(screen.getByRole('heading').textContent).toBe('w1');
    r.rerender(<TourProvider role="client" screen="contracts" lang="VN"><Replay /></TourProvider>);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(h.mark).not.toHaveBeenCalled();
  });

  it('TestTourProvider_ReplayWithoutTargets_GivesUpAfterPending', () => {
    h.session = { toursSeen: ['main'] };
    targets([]);
    mount();
    fireEvent.click(screen.getByText('replay'));
    tick(12);
    targets(['m1']);
    tick(2);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('TestTourProvider_HelpWhileTheStepAnimatesIn_OpensThatStepsTour', () => {
    h.session = { toursSeen: ['main', 'wallet'] };
    targets(['m1']); // the wizard step is not mounted yet when ? is pressed
    mount('wallet');
    act(() => requestTourHelp());
    tick(1);
    expect(screen.queryByRole('dialog')).toBeNull();
    targets(['m1', 'w-step', 'w1']);
    tick();
    expect(screen.getByRole('heading').textContent).toBe('w1');
  });

  it('TestTourProvider_HelpOnAScreenWithoutATour_OpensMainAfterTheWait', () => {
    h.session = { toursSeen: ['main'] };
    targets(['m1']);
    mount('settings');
    act(() => requestTourHelp());
    tick(3);
    expect(screen.getByRole('heading').textContent).toBe('m1');
  });

  it('TestTourProvider_NoSession_RendersChildrenOnly', () => {
    h.session = null;
    targets(['m1']);
    mount();
    tick(2);
    expect(screen.getByText('replay')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
