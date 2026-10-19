import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import HelpTip from './HelpTip';

describe('HelpTip', () => {
  afterEach(cleanup);

  it('is a labelled button described by its tooltip text; Escape takes the focus away', () => {
    render(<HelpTip label="Giải thích: Mẫu NDA" text="Chọn mẫu gần nhất với loại job." />);
    const btn = screen.getByRole('button', { name: 'Giải thích: Mẫu NDA' });
    const tip = screen.getByRole('tooltip', { hidden: true });
    expect(btn.getAttribute('aria-describedby')).toBe(tip.id);
    expect(tip.textContent).toBe('Chọn mẫu gần nhất với loại job.');
    btn.focus();
    expect(document.activeElement).toBe(btn);
    fireEvent.keyDown(btn, { key: 'Escape' });
    expect(document.activeElement).not.toBe(btn);
  });
});
