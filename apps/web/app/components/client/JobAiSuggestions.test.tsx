import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';

import { parseJobAiOutput, type ApplyContext } from '@/lib/jobAi';
import JobAiSuggestions from './JobAiSuggestions';

afterEach(cleanup);

const F = (value: unknown, status = 'found', reason = '') => ({ value, status, reason });
const output = parseJobAiOutput(JSON.stringify({
  title: F('Logo quán cà phê', 'found', 'Ghi ở dòng đầu'),
  level: F(null, 'unclear', 'Tài liệu không nói'),
  budget_min_vnd: F(null, 'unclear'),
  budget_max_vnd: F(null, 'unclear'),
  target_audience: F('Khách trẻ', 'inferred', 'Quán gần trường đại học'),
  deliverables: [{ name: 'Logo', explanation: 'Biểu tượng chính', expected_result: 'File SVG', status: 'found' }],
  missing: ['level', 'budget_min_vnd', 'deadline'],
}))!;
const labels = { title: 'Tiêu đề', level: 'Cấp độ', budget: 'Ngân sách', target_audience: 'Đối tượng', deliverables: 'Sản phẩm bàn giao', deadline: 'Hạn chót', budget_min_vnd: 'Ngân sách' };
const ctx = (over: Partial<ApplyContext> = {}): ApplyContext => ({
  filled: {}, deliverables: [], skills: [], today: '2026-11-21', deadlineTouched: false, ...over,
});

function setup(mode: 'assist' | 'import', over: Partial<ApplyContext> = {}, out = output) {
  const onApply = vi.fn();
  const onClose = vi.fn();
  render(<JobAiSuggestions lang="VN" mode={mode} output={out} labels={labels} current={{ title: 'Logo của tôi' }}
    ctx={ctx(over)} balance={240} onApply={onApply} onClose={onClose} />);
  return { onApply, onClose };
}

describe('JobAiSuggestions', () => {
  it('assist mode: nothing ticked, Apply disabled until something is', () => {
    const { onApply } = setup('assist');
    const boxes = screen.getAllByRole('checkbox') as HTMLInputElement[];
    expect(boxes.every((b) => !b.checked)).toBe(true);
    const apply = screen.getByRole('button', { name: 'Áp dụng 0 mục đã chọn' }) as HTMLButtonElement;
    expect(apply.disabled).toBe(true);
    fireEvent.click(screen.getByLabelText('Đối tượng', { selector: 'input[type=checkbox]' }));
    fireEvent.click(screen.getByRole('button', { name: 'Áp dụng 1 mục đã chọn' }));
    expect(onApply).toHaveBeenCalledWith({ targetAudience: 'Khách trẻ' });
  });

  it('import mode: found items start ticked but the form changes only on Apply', () => {
    const { onApply, onClose } = setup('import');
    expect((screen.getByLabelText('Tiêu đề', { selector: 'input[type=checkbox]' }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText('Đối tượng', { selector: 'input[type=checkbox]' }) as HTMLInputElement).checked).toBe(false);
    expect(onApply).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Đóng gợi ý' }));
    expect(onClose).toHaveBeenCalled();
    expect(onApply).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Áp dụng 2 mục đã chọn' }));
    expect(onApply).toHaveBeenCalledWith({ title: 'Logo quán cà phê', deliverables: ['Logo'] });
  });

  it('a filled field shows Keep / Replace with Keep selected, and is kept unless Replace', () => {
    const { onApply } = setup('import', { filled: { title: true } });
    screen.getByText('Logo của tôi');
    expect((screen.getByRole('radio', { name: 'Giữ nguyên' }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: /Áp dụng/ }));
    expect(onApply).toHaveBeenLastCalledWith({ deliverables: ['Logo'] });
    fireEvent.click(screen.getByRole('radio', { name: 'Thay thế' }));
    fireEvent.click(screen.getByRole('button', { name: /Áp dụng/ }));
    expect(onApply).toHaveBeenLastCalledWith({ title: 'Logo quán cà phê', deliverables: ['Logo'] });
  });

  it('shows the three badges and lists what the document did not say, with no checkbox', () => {
    setup('import');
    screen.getAllByText('Từ tài liệu');
    screen.getByText('AI suy đoán');
    const todo = screen.getByRole('heading', { name: 'Bạn cần tự điền' }).parentElement!;
    within(todo).getByText('Cấp độ');
    within(todo).getByText('Ngân sách');
    within(todo).getByText('Hạn chót');
    expect(within(todo).queryByRole('checkbox')).toBeNull();
    expect(screen.queryByLabelText('Cấp độ', { selector: 'input[type=checkbox]' })).toBeNull();
  });

  it('explains each deliverable and lets the user edit its name', () => {
    const { onApply } = setup('assist');
    screen.getByText('Biểu tượng chính');
    screen.getByText('File SVG');
    fireEvent.change(screen.getByRole('textbox', { name: 'Tên sản phẩm bàn giao' }), { target: { value: 'Logo chính' } });
    fireEvent.click(screen.getByLabelText('Logo', { selector: 'input[type=checkbox]' }));
    fireEvent.click(screen.getByRole('button', { name: /Áp dụng/ }));
    expect(onApply).toHaveBeenCalledWith({ deliverables: ['Logo chính'] });
  });

  it('shows the remaining Credit balance after the run', () => {
    setup('assist');
    screen.getByText('Còn 240 Credit');
  });

  it('empty suggestions show the empty state', () => {
    setup('assist', {}, parseJobAiOutput(JSON.stringify({ deliverables: [], missing: [] }))!);
    screen.getByText(/AI không tìm thấy đề xuất nào/);
    expect((screen.getByRole('button', { name: /Áp dụng/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('says so instead of Keep / Replace when the suggestion equals the form', () => {
    const onApply = vi.fn();
    render(<JobAiSuggestions lang="VN" mode="import" output={output} labels={labels} current={{ title: 'Logo quán cà phê' }}
      ctx={ctx({ filled: { title: true } })} onApply={onApply} onClose={() => {}} />);
    screen.getByText('Giống giá trị đang có trong form.');
    expect(screen.queryByRole('radio', { name: 'Giữ nguyên' })).toBeNull();
  });
});
