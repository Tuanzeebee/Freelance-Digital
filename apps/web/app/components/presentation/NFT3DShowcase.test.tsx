import React from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import NFT3DShowcase from './NFT3DShowcase';

beforeAll(() => {
  class TestPointerEvent extends MouseEvent {
    pointerId = 1;
    pointerType = 'mouse';
    isPrimary = true;
  }
  vi.stubGlobal('PointerEvent', TestPointerEvent);
  window.matchMedia = vi.fn().mockImplementation(() => ({
    matches: false, addListener: vi.fn(), removeListener: vi.fn(),
    addEventListener: vi.fn(), removeEventListener: vi.fn(),
  }));
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe('NFT3DShowcase', () => {
  it('automatically advances every five seconds and wraps around', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    render(<NFT3DShowcase lang="EN" />);
    const status = screen.getByRole('status');
    act(() => { vi.advanceTimersByTime(4999); });
    expect(status.textContent).toContain('Web3 Dashboard UI');
    act(() => { vi.advanceTimersByTime(1); });
    expect(status.textContent).toContain('Blue Motion Study');
    act(() => { vi.advanceTimersByTime(5000); });
    expect(status.textContent).toContain('Orbit Sound Pack');
    act(() => { vi.advanceTimersByTime(5000); });
    expect(status.textContent).toContain('Smart Contract Kit');
  });

  it('pauses for hover and keyboard focus, then resumes with a full countdown', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    render(<NFT3DShowcase lang="EN" />);
    const carousel = screen.getByRole('region', { name: 'Digital asset showcase' });
    const next = screen.getByRole('button', { name: 'Next asset' });
    fireEvent.pointerEnter(carousel);
    act(() => { vi.advanceTimersByTime(10000); });
    expect(screen.getByRole('status').textContent).toContain('Web3 Dashboard UI');
    fireEvent.pointerLeave(carousel);
    fireEvent.focus(next);
    act(() => { vi.advanceTimersByTime(10000); });
    expect(screen.getByRole('status').textContent).toContain('Web3 Dashboard UI');
    fireEvent.blur(next, { relatedTarget: document.body });
    act(() => { vi.advanceTimersByTime(5000); });
    expect(screen.getByRole('status').textContent).toContain('Blue Motion Study');
  });

  it('restarts the countdown after manual navigation', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    render(<NFT3DShowcase lang="EN" />);
    act(() => { vi.advanceTimersByTime(4000); });
    fireEvent.click(screen.getByRole('button', { name: 'Next asset' }));
    act(() => { vi.advanceTimersByTime(1000); });
    expect(screen.getByRole('status').textContent).toContain('Blue Motion Study');
    act(() => { vi.advanceTimersByTime(4000); });
    expect(screen.getByRole('status').textContent).toContain('Orbit Sound Pack');
    act(() => { vi.advanceTimersByTime(5000); });
    expect(screen.getByRole('status').textContent).toContain('Smart Contract Kit');
  });

  it('stops while the page is hidden and starts a fresh countdown when visible', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const hidden = vi.spyOn(document, 'hidden', 'get');
    render(<NFT3DShowcase lang="EN" />);
    act(() => { vi.advanceTimersByTime(4000); });
    hidden.mockReturnValue(true);
    fireEvent(document, new Event('visibilitychange'));
    act(() => { vi.advanceTimersByTime(10000); });
    expect(screen.getByRole('status').textContent).toContain('Web3 Dashboard UI');
    hidden.mockReturnValue(false);
    fireEvent(document, new Event('visibilitychange'));
    act(() => { vi.advanceTimersByTime(4999); });
    expect(screen.getByRole('status').textContent).toContain('Web3 Dashboard UI');
    act(() => { vi.advanceTimersByTime(1); });
    expect(screen.getByRole('status').textContent).toContain('Blue Motion Study');
  });

  it('lets visitors explore all five demo assets with buttons and wraps around', () => {
    render(<NFT3DShowcase lang="EN" />);
    const status = screen.getByRole('status');
    expect(status.textContent).toContain('Web3 Dashboard UI');
    fireEvent.click(screen.getByRole('button', { name: 'Next asset' }));
    expect(status.textContent).toContain('Blue Motion Study');
    fireEvent.click(screen.getByRole('button', { name: 'Previous asset' }));
    expect(status.textContent).toContain('Web3 Dashboard UI');
    fireEvent.click(screen.getByRole('button', { name: 'Show Smart Contract Kit' }));
    fireEvent.click(screen.getByRole('button', { name: 'Previous asset' }));
    expect(status.textContent).toContain('Orbit Sound Pack');
  });

  it('supports keyboard navigation and direct selection without dragging', () => {
    render(<NFT3DShowcase lang="EN" />);
    const carousel = screen.getByRole('region', { name: 'Digital asset showcase' });
    fireEvent.keyDown(carousel, { key: 'ArrowRight' });
    expect(screen.getByRole('status').textContent).toContain('Blue Motion Study');
    fireEvent.keyDown(carousel, { key: 'Home' });
    expect(screen.getByRole('status').textContent).toContain('Smart Contract Kit');
    fireEvent.keyDown(carousel, { key: 'End' });
    expect(screen.getByRole('status').textContent).toContain('Orbit Sound Pack');
    fireEvent.click(screen.getByRole('button', { name: 'Show Glass Geometry' }));
    expect(screen.getByRole('status').textContent).toContain('Glass Geometry');
  });

  it('localizes controls without claiming verified ownership', () => {
    render(<NFT3DShowcase lang="VN" />);
    expect(screen.getByRole('button', { name: 'Tài sản tiếp theo' })).toBeTruthy();
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByText(/On-Chain Verified|Xác Minh On-Chain/i)).toBeNull();
  });

  it('changes assets on a horizontal drag without treating its release as a card click', async () => {
    render(<NFT3DShowcase lang="EN" />);
    const card = screen.getByRole('button', { name: 'Select Web3 Dashboard UI' });
    await act(async () => {
      fireEvent.pointerDown(card, { clientX: 250, clientY: 180 });
      fireEvent.pointerMove(window, { clientX: 150, clientY: 180 });
      await new Promise(requestAnimationFrame);
      fireEvent.pointerUp(window, { clientX: 150, clientY: 180 });
      await new Promise(requestAnimationFrame);
    });
    expect(screen.getByRole('status').textContent).toContain('Blue Motion Study');
    fireEvent.click(card);
    expect(screen.getByRole('status').textContent).toContain('Blue Motion Study');
  });
});
