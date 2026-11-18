// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Tour } from '../../../lib/tours';
import { TourOverlay } from './TourOverlay';

const tour: Tour = {
  id: 'main', roles: ['client'], screens: [], title: ['Tour', 'Tour'],
  steps: ['a', 'b', 'c'].map((t) => ({ target: t, title: [`Bước ${t}`, `Step ${t}`], body: ['vi', 'en'] })),
};

/** Renders [data-tour] targets; `hidden` ones measure 0×0 like display:none. */
function page(targets: string[], hidden: string[] = []) {
  document.body.innerHTML = targets.map((t) => `<div data-tour="${t}" data-hidden="${hidden.includes(t)}"></div>`).join('');
}

beforeEach(() => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const shown = this.getAttribute('data-hidden') === 'false';
    return { top: 100, left: 100, width: shown ? 100 : 0, height: shown ? 40 : 0, right: 200, bottom: 140, x: 100, y: 100, toJSON: () => ({}) } as DOMRect;
  });
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

const mount = (onClose = vi.fn(), lang: 'VN' | 'EN' = 'VN') => {
  const r = render(<TourOverlay tour={tour} lang={lang} onClose={onClose} />, { container: document.body.appendChild(document.createElement('div')) });
  return { ...r, onClose };
};

describe('TourOverlay', () => {
  it('TestTourOverlay_NextBackDone_WalksTheSteps', () => {
    page(['a', 'b', 'c']);
    const { onClose } = mount();
    expect(screen.getByRole('heading').textContent).toBe('Bước a');
    expect(screen.getByText('Bước 1/3')).toBeTruthy();
    fireEvent.click(screen.getByText('Tiếp'));
    expect(screen.getByRole('heading').textContent).toBe('Bước b');
    fireEvent.click(screen.getByText('Quay lại'));
    expect(screen.getByRole('heading').textContent).toBe('Bước a');
    fireEvent.click(screen.getByText('Tiếp'));
    fireEvent.click(screen.getByText('Tiếp'));
    fireEvent.click(screen.getByText('Xong'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('TestTourOverlay_HiddenTarget_IsSkipped', () => {
    page(['a', 'b', 'c'], ['b']);
    mount();
    expect(screen.getByText('Bước 1/2')).toBeTruthy();
    fireEvent.click(screen.getByText('Tiếp'));
    expect(screen.getByRole('heading').textContent).toBe('Bước c');
  });

  it('TestTourOverlay_NoTargets_ClosesAndRendersNothing', () => {
    page([]);
    const { onClose } = mount();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('TestTourOverlay_Keys_EscClosesArrowsMove', () => {
    page(['a', 'b', 'c']);
    const { onClose } = mount();
    fireEvent.keyDown(document, { key: 'ArrowRight' });
    expect(screen.getByRole('heading').textContent).toBe('Bước b');
    fireEvent.keyDown(document, { key: 'ArrowLeft' });
    expect(screen.getByRole('heading').textContent).toBe('Bước a');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('TestTourOverlay_LanguageSwitch_KeepsTheStep', () => {
    page(['a', 'b', 'c']);
    const onClose = vi.fn();
    const { rerender } = mount(onClose);
    fireEvent.click(screen.getByText('Tiếp'));
    rerender(<TourOverlay tour={tour} lang="EN" onClose={onClose} />);
    expect(screen.getByRole('heading').textContent).toBe('Step b');
    expect(screen.getByText('Next')).toBeTruthy();
  });

  it('TestTourOverlay_DoubleDone_ClosesOnce', () => {
    page(['a']);
    const { onClose } = mount();
    const done = screen.getByText('Xong');
    act(() => {
      fireEvent.click(done);
      fireEvent.click(done);
      fireEvent.keyDown(document, { key: 'Escape' });
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
