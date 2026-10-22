import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Users } from 'lucide-react';

import { ChoiceChips, DetailsLayout, FilterTabs, ProgressBar, ProjectCard, StatCard } from '.';

describe('project-ui', () => {
  afterEach(cleanup);

  it('ChoiceChips: a labelled group of plain buttons, the matching one pressed, picking calls onPick', () => {
    const onPick = vi.fn();
    const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault());
    const { rerender } = render(
      <form onSubmit={onSubmit}>
        <ChoiceChips ariaLabel="Chọn nhanh ngày nghiệm thu" options={[3, 5, 7].map((n) => ({ value: n, label: `${n} ngày` }))} value={5} onPick={onPick} />
      </form>,
    );
    const group = screen.getByRole('group', { name: 'Chọn nhanh ngày nghiệm thu' });
    const chips = Array.from(group.querySelectorAll('button'));
    expect(chips.map((b) => b.getAttribute('type'))).toEqual(['button', 'button', 'button']);
    expect(chips.map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false']);
    fireEvent.click(screen.getByRole('button', { name: '7 ngày' }));
    expect(onPick).toHaveBeenCalledWith(7);
    expect(onSubmit).not.toHaveBeenCalled();
    rerender(
      <form onSubmit={onSubmit}>
        <ChoiceChips ariaLabel="Chọn nhanh ngày nghiệm thu" options={[{ value: 3, label: '3 ngày' }]} value={null} onPick={onPick} disabled />
      </form>,
    );
    const only = screen.getByRole('button', { name: '3 ngày' }) as HTMLButtonElement;
    expect(only.disabled).toBe(true);
    expect(only.getAttribute('aria-pressed')).toBe('false');
  });

  it('FilterTabs: a tablist whose active tab is selected, with counts, calling onChange', () => {
    const onChange = vi.fn();
    render(
      <FilterTabs
        ariaLabel="Lọc job"
        tabs={[{ id: 'all', label: 'Tất cả', count: 6 }, { id: 'draft', label: 'Nháp', count: 1 }]}
        active="all"
        onChange={onChange}
      />,
    );
    expect(screen.getByRole('tablist', { name: 'Lọc job' })).toBeTruthy();
    const all = screen.getByRole('tab', { name: /Tất cả/ });
    const draft = screen.getByRole('tab', { name: /Nháp/ });
    expect(all.getAttribute('aria-selected')).toBe('true');
    expect(draft.getAttribute('aria-selected')).toBe('false');
    expect(all.textContent).toContain('6');
    fireEvent.click(draft);
    expect(onChange).toHaveBeenCalledWith('draft');
  });

  it('ProgressBar: clamps and rounds aria-valuenow', () => {
    const { rerender } = render(<ProgressBar value={140} label="Độ phù hợp" />);
    const bar = screen.getByRole('progressbar', { name: 'Độ phù hợp' });
    expect(bar.getAttribute('aria-valuenow')).toBe('100');
    expect(bar.getAttribute('aria-valuemin')).toBe('0');
    expect(bar.getAttribute('aria-valuemax')).toBe('100');
    rerender(<ProgressBar value={42.6} label="Độ phù hợp" />);
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('43');
    rerender(<ProgressBar value={-5} label="Độ phù hợp" />);
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('0');
  });

  it('StatCard shows its label, value and sub line', () => {
    render(<StatCard label="Đang tuyển" value={2} sub="job đang mở" icon={Users} tone="amber" />);
    expect(screen.getByText('Đang tuyển')).toBeTruthy();
    expect(screen.getByText('2')).toBeTruthy();
    expect(screen.getByText('job đang mở')).toBeTruthy();
  });

  it('ProjectCard renders title, chip, meta, tags and actions', () => {
    render(
      <ProjectCard
        title="Landing page"
        chip="#ab12"
        description="Mô tả ngắn"
        badges={<span>Đang tuyển</span>}
        meta={[{ label: 'Ngân sách', value: '1–2 triệu' }, { label: 'Hạn chót', value: '30/10' }]}
        tags={['Figma', 'UI']}
        actions={<button type="button">Sửa</button>}
      />,
    );
    for (const text of ['Landing page', '#ab12', 'Mô tả ngắn', 'Đang tuyển', 'Ngân sách', '1–2 triệu', 'Figma', 'UI']) {
      expect(screen.getByText(text)).toBeTruthy();
    }
    expect(screen.getByRole('button', { name: 'Sửa' })).toBeTruthy();
  });

  it('DetailsLayout: back button with its label, main content and aside', () => {
    const onBack = vi.fn();
    render(
      <DetailsLayout title="Ứng viên" onBack={onBack} backLabel="Quay lại" aside={<p>Tóm tắt job</p>}>
        <p>Danh sách</p>
      </DetailsLayout>,
    );
    fireEvent.click(screen.getByRole('button', { name: /Quay lại/ }));
    expect(onBack).toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: 'Ứng viên' })).toBeTruthy();
    expect(screen.getByText('Danh sách')).toBeTruthy();
    expect(screen.getByText('Tóm tắt job')).toBeTruthy();
  });

  it('DetailsLayout without onBack has no back button', () => {
    render(<DetailsLayout title="X"><p>y</p></DetailsLayout>);
    expect(screen.queryByRole('button')).toBeNull();
  });
});
