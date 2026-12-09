import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';

import { parseAssetAiOutput, type AssetAiForm } from '@/lib/assetAi';
import { blankDrafts } from '@/lib/licenses';
import AssetAiSuggestions from './AssetAiSuggestions';

const f = (value: unknown, status = 'found', reason = '') => ({ value, status, reason });
const output = (over: Record<string, unknown> = {}) => parseAssetAiOutput(JSON.stringify({
  title: f('Inventory admin kit'),
  description: f('Next.js dashboard for stock.', 'inferred', 'From the README'),
  category: { ...f('dashboard-admin', 'inferred'), new_name: null },
  asset_type: f('source_code', 'inferred'),
  tags: f(['nextjs', 'admin']),
  license: f(null, 'unclear', 'No license in the README'),
  suggested_price_vnd: f(null, 'unclear'),
  reference_price_vnd: { value: 1_500_000, low: 900_000, high: 2_400_000, source: 'baseline' },
  missing: ['license'],
  ...over,
}))!;
const CATS = [
  { slug: 'dashboard-admin', name_vi: 'Dashboard quản trị', name_en: 'Admin dashboard' },
  { slug: 'other', name_vi: 'Khác', name_en: 'Other' },
];
const blank = (): AssetAiForm => ({ title: '', description: '', category: '', customCategory: '', asset_type: 'source_code', tags: [], licenses: blankDrafts() });

afterEach(() => { cleanup(); vi.clearAllMocks(); });

const renderIt = (form = blank(), out = output()) => {
  const onApply = vi.fn();
  render(<AssetAiSuggestions lang="VN" output={out} categories={CATS} form={form} onApply={onApply} onClose={() => {}} />);
  return onApply;
};
const apply = () => fireEvent.click(screen.getByRole('button', { name: /^Điền vào form/ }));

describe('AssetAiSuggestions', () => {
  it('ticks every row with a value and fills nothing until Apply', () => {
    const onApply = renderIt();
    expect((screen.getByRole('checkbox', { name: 'Tiêu đề' }) as HTMLInputElement).checked).toBe(true);
    expect(onApply).not.toHaveBeenCalled();
    apply();
    expect(onApply).toHaveBeenCalledWith(expect.objectContaining({ title: 'Inventory admin kit', category: 'dashboard-admin', tags: ['nextjs', 'admin'] }));
  });

  it('sends only the ticked rows', () => {
    const onApply = renderIt();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Tiêu đề' }));
    apply();
    expect(onApply.mock.calls[0][0].title).toBeUndefined();
  });

  it('keeps a title the seller typed unless Replace is chosen', () => {
    const onApply = renderIt({ ...blank(), title: 'My title' });
    screen.getByText('My title');
    const keep = screen.getAllByRole('radio', { name: 'Giữ nguyên' })[0] as HTMLInputElement;
    expect(keep.checked).toBe(true);
    apply();
    expect(onApply.mock.calls[0][0].title).toBeUndefined();
    fireEvent.click(screen.getAllByRole('radio', { name: 'Thay thế' })[0]);
    apply();
    expect(onApply.mock.calls[1][0].title).toBe('Inventory admin kit');
  });

  it('lets the seller edit the title before applying', () => {
    const onApply = renderIt();
    fireEvent.change(screen.getByRole('textbox', { name: 'Tiêu đề' }), { target: { value: 'Edited kit' } });
    apply();
    expect(onApply.mock.calls[0][0].title).toBe('Edited kit');
  });

  it('lists the license as needing confirmation, with the reference price as a hint only', () => {
    const onApply = renderIt();
    const todo = screen.getByRole('region', { name: 'Bạn cần tự điền' });
    within(todo).getByText('Giấy phép & giá');
    within(todo).getByText(/Giá tham khảo: 1\.500\.000/);
    expect(screen.queryByRole('checkbox', { name: 'Giấy phép & giá' })).toBeNull();
    apply();
    expect(onApply.mock.calls[0][0].licenses).toBeUndefined();
  });

  it('shows a new category by the AI name and applies other + that name', () => {
    const onApply = renderIt(blank(), output({ category: { ...f('other'), new_name: 'Chatbot AI' } }));
    screen.getByText(/Chatbot AI/);
    screen.getByText(/danh mục mới/);
    apply();
    expect(onApply.mock.calls[0][0]).toMatchObject({ category: 'other', customCategory: 'Chatbot AI' });
  });

  it('does not let Enter in an input submit the surrounding upload form', () => {
    renderIt();
    const ev = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    screen.getByRole('textbox', { name: 'Tiêu đề' }).dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
  });
});
