import React, { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import HeadlineSelect from './HeadlineSelect';

afterEach(cleanup);

function Harness({ initial = '', onChange = vi.fn() }: { initial?: string; onChange?: (v: string) => void }) {
  const [v, setV] = useState(initial);
  return <><label htmlFor="h">Tiêu đề hồ sơ</label><HeadlineSelect id="h" lang="VN" value={v} onChange={x => { setV(x); onChange(x); }} /></>;
}
const box = () => screen.getByRole('combobox', { name: 'Tiêu đề hồ sơ' }) as HTMLInputElement;
const other = () => screen.queryByLabelText('Tiêu đề khác') as HTMLInputElement | null;
const pick = (search: string, option: string | RegExp) => {
  fireEvent.focus(box());
  fireEvent.change(box(), { target: { value: search } });
  fireEvent.click(screen.getByRole('option', { name: option }));
};

describe('HeadlineSelect', () => {
  it('TestHeadline_SearchAndPick_SetsValue', () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    pick('ui/ux', /UI\/UX Designer/);
    expect(onChange).toHaveBeenLastCalledWith('UI/UX Designer');
    expect(other()).toBeNull();
  });

  it('TestHeadline_SearchByGroup_FindsItsTitles', () => {
    render(<Harness />);
    fireEvent.focus(box());
    fireEvent.change(box(), { target: { value: 'thiet ke' } }); // the group name, without diacritics
    const names = screen.getAllByRole('option').map(o => o.textContent);
    expect(names.some(n => n?.includes('UI/UX Designer'))).toBe(true);
    expect(names.some(n => n?.includes('Go Developer'))).toBe(false);
  });

  it('TestHeadline_Other_ShowsTextInput', () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    pick('khac', 'Khác...');
    expect(onChange).toHaveBeenLastCalledWith('');
    expect(other()).toBeTruthy();
    expect(other()!.maxLength).toBe(160);
    fireEvent.change(other()!, { target: { value: 'Kiến trúc sư phần mềm' } });
    expect(onChange).toHaveBeenLastCalledWith('Kiến trúc sư phần mềm');
    expect(other()).toBeTruthy(); // typing keeps the Other mode
  });

  it('TestHeadline_SavedCustomValue_OpensInOther', () => {
    render(<Harness initial="Kiến trúc sư phần mềm" />);
    expect(other()!.value).toBe('Kiến trúc sư phần mềm');
  });

  it('TestHeadline_SavedListValue_ShowsIt', () => {
    render(<Harness initial="Smart Contract Developer" />);
    expect(box().value).toBe('Smart Contract Developer');
    expect(other()).toBeNull();
  });

  it('TestHeadline_BackFromOtherToList_HidesInput', () => {
    const onChange = vi.fn();
    render(<Harness initial="Custom" onChange={onChange} />);
    pick('data an', /Data Analyst/);
    expect(onChange).toHaveBeenLastCalledWith('Data Analyst');
    expect(other()).toBeNull();
  });
});
