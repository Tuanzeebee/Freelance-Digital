import React, { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import SearchSelect from './SearchSelect';

const options = [
  { value: 'Hà Nội', label: 'Hà Nội' },
  { value: 'Hải Phòng', label: 'Hải Phòng' },
  { value: 'Đà Nẵng', label: 'Đà Nẵng' },
  { value: 'VN', label: 'Việt Nam', hint: 'VN' },
];
function Harness({ initial = '', onChange = vi.fn() }: { initial?: string; onChange?: (v: string) => void }) {
  const [value, setValue] = useState(initial);
  return <><label htmlFor="pick">Place</label>
    <SearchSelect id="pick" value={value} options={options} clearLabel="Clear" noResults="Nothing found" placeholder="Choose"
      onChange={v => { setValue(v); onChange(v); }} /></>;
}
afterEach(cleanup);

describe('SearchSelect', () => {
  it('filters ignoring case and Vietnamese diacritics, including the hint', () => {
    render(<Harness />);
    const box = screen.getByRole('combobox', { name: 'Place' });
    fireEvent.focus(box);
    expect(screen.getAllByRole('option')).toHaveLength(4);
    fireEvent.change(box, { target: { value: 'ha noi' } });
    expect(screen.getAllByRole('option').map(o => o.textContent)).toEqual(['Hà Nội']);
    fireEvent.change(box, { target: { value: 'da nang' } });
    expect(screen.getAllByRole('option').map(o => o.textContent)).toEqual(['Đà Nẵng']);
    fireEvent.change(box, { target: { value: 'vn' } });
    expect(screen.getAllByRole('option')[0].textContent).toContain('Việt Nam');
    fireEvent.change(box, { target: { value: 'paris' } });
    expect(screen.getByText('Nothing found')).toBeTruthy();
  });

  it('picks with the keyboard and closes with Escape', () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const box = screen.getByRole('combobox', { name: 'Place' });
    fireEvent.keyDown(box, { key: 'ArrowDown' });
    expect(box.getAttribute('aria-expanded')).toBe('true');
    fireEvent.keyDown(box, { key: 'ArrowDown' });
    expect(box.getAttribute('aria-activedescendant')).toBe(screen.getAllByRole('option')[1].id);
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledWith('Hải Phòng');
    expect((box as HTMLInputElement).value).toBe('Hải Phòng');
    fireEvent.keyDown(box, { key: 'ArrowDown' });
    fireEvent.keyDown(box, { key: 'Escape' });
    expect(box.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('picks with the mouse, marks the selection and clears it', () => {
    render(<Harness initial="Hà Nội" />);
    const box = screen.getByRole('combobox', { name: 'Place' });
    fireEvent.focus(box);
    expect(screen.getByRole('option', { name: 'Hà Nội' }).getAttribute('aria-selected')).toBe('true');
    fireEvent.click(screen.getByRole('option', { name: 'Đà Nẵng' }));
    expect((box as HTMLInputElement).value).toBe('Đà Nẵng');
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect((box as HTMLInputElement).value).toBe('');
  });

  it('still shows a stored value that is not in the list', () => {
    render(<Harness initial="Ho Chi Minh City" />);
    expect((screen.getByRole('combobox', { name: 'Place' }) as HTMLInputElement).value).toBe('Ho Chi Minh City');
  });
});
