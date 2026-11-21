import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';

import FieldHelp from './FieldHelp';

afterEach(cleanup);

describe('FieldHelp', () => {
  it('opens the four parts, closes on Escape and returns focus', () => {
    render(<label>Khối lượng <FieldHelp field="effortDays" lang="VN" label="Khối lượng ước tính" /></label>);
    const btn = screen.getByRole('button', { name: 'Giải thích: Khối lượng ước tính' });
    expect(btn.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(btn);
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    const box = screen.getByRole('dialog', { name: 'Khối lượng ước tính' });
    for (const k of ['Là gì?', 'Vì sao cần?', 'Điền thế nào?', 'Ví dụ']) within(box).getByText(k);
    within(box).getByText(/8 giờ/);
    fireEvent.keyDown(box, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(btn);
  });

  it('tells work days apart from calendar days', () => {
    render(
      <>
        <FieldHelp field="effortDays" lang="EN" label="Effort" />
        <FieldHelp field="durationDays" lang="EN" label="Duration" />
      </>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'About: Effort' }));
    const effort = screen.getByRole('dialog', { name: 'Effort' }).textContent;
    fireEvent.click(screen.getByRole('button', { name: 'About: Duration' }));
    const duration = screen.getByRole('dialog', { name: 'Duration' }).textContent;
    expect(effort).toMatch(/8 hours/);
    expect(duration).toMatch(/calendar days/);
    expect(effort).not.toEqual(duration);
  });

  it('offers Smart Assist only when asked for and only on fields AI fills', () => {
    const ask = vi.fn();
    const { rerender } = render(<FieldHelp field="deliverables" lang="VN" label="Deliverables" />);
    fireEvent.click(screen.getByRole('button', { name: 'Giải thích: Deliverables' }));
    expect(screen.queryByRole('button', { name: /AI gợi ý/ })).toBeNull();

    rerender(<FieldHelp field="deliverables" lang="VN" label="Deliverables" onAskAi={ask} aiCost={50} />);
    fireEvent.click(screen.getByRole('button', { name: 'Để AI gợi ý (50 Credit)' }));
    expect(ask).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();

    rerender(<FieldHelp field="title" lang="VN" label="Tiêu đề" onAskAi={ask} aiCost={50} />);
    fireEvent.click(screen.getByRole('button', { name: 'Giải thích: Tiêu đề' }));
    expect(screen.queryByRole('button', { name: /AI gợi ý/ })).toBeNull();
  });

  it('does not focus the field when used inside its label', () => {
    render(<label>Tiêu đề <FieldHelp field="title" lang="VN" label="Tiêu đề" /><input aria-label="t" /></label>);
    fireEvent.click(screen.getByRole('button', { name: 'Giải thích: Tiêu đề' }));
    expect(document.activeElement).not.toBe(screen.getByLabelText('t'));
  });

  it('shows the AI link beside the "?" when asked, muted until Smart Assist has its input', () => {
    const ask = vi.fn();
    const { rerender } = render(<FieldHelp field="skills" lang="VN" label="Kỹ năng" onAskAi={ask} aiCost={50} inlineAi aiReady={false} />);
    const link = screen.getByRole('button', { name: 'AI gợi ý · 50 Credit' });
    expect(link.getAttribute('title')).toMatch(/Cần tiêu đề và mô tả/);
    fireEvent.click(link);
    expect(ask).toHaveBeenCalledTimes(1);
    rerender(<FieldHelp field="skills" lang="VN" label="Kỹ năng" onAskAi={ask} aiCost={50} inlineAi />);
    expect(screen.getByRole('button', { name: 'AI gợi ý · 50 Credit' }).getAttribute('title')).toMatch(/Một lần chạy gợi ý tất cả/);
    rerender(<FieldHelp field="title" lang="VN" label="Tiêu đề" onAskAi={ask} aiCost={50} inlineAi />);
    expect(screen.queryByRole('button', { name: /AI gợi ý/ })).toBeNull();
  });
});
