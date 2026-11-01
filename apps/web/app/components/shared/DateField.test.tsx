import React, { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import DateField from './DateField';

afterEach(cleanup);

const mount = (value = '') => {
  const onChange = vi.fn();
  function Host() {
    const [iso, setIso] = useState(value);
    return <>
      <label htmlFor="d">Date</label>
      <DateField id="d" value={iso} onChange={(next, valid) => { setIso(next); onChange(next, valid); }} />
    </>;
  }
  render(<Host />);
  return { input: screen.getByLabelText('Date') as HTMLInputElement, onChange };
};

describe('DateField', () => {
  it('shows a stored date as dd/MM/yyyy', () => {
    expect(mount('1999-02-01').input.value).toBe('01/02/1999');
  });

  it('adds the slashes while typing', () => {
    const { input } = mount();
    fireEvent.change(input, { target: { value: '0102' } });
    expect(input.value).toBe('01/02');
    fireEvent.change(input, { target: { value: '01021999' } });
    expect(input.value).toBe('01/02/1999');
  });

  it('gives the caller a stored date once it is complete', () => {
    const { input, onChange } = mount();
    fireEvent.change(input, { target: { value: '01/02/199' } });
    expect(onChange).toHaveBeenLastCalledWith('', false);
    fireEvent.change(input, { target: { value: '01/02/1999' } });
    expect(onChange).toHaveBeenLastCalledWith('1999-02-01', true);
  });

  it('rejects a date that does not exist', () => {
    const { input, onChange } = mount();
    fireEvent.change(input, { target: { value: '31/02/1999' } });
    expect(onChange).toHaveBeenLastCalledWith('', false);
    expect(input.getAttribute('aria-invalid')).toBe('true');
  });

  it('keeps what was typed while it is incomplete', () => {
    const { input } = mount('1999-02-01');
    fireEvent.change(input, { target: { value: '01/02/19' } });
    expect(input.value).toBe('01/02/19');
  });

  it('treats an empty field as valid', () => {
    const { input, onChange } = mount('1999-02-01');
    fireEvent.change(input, { target: { value: '' } });
    expect(onChange).toHaveBeenLastCalledWith('', true);
    expect(input.value).toBe('');
  });

  it('ignores anything but digits', () => {
    const { input } = mount();
    fireEvent.change(input, { target: { value: 'ab01x02' } });
    expect(input.value).toBe('01/02');
  });

  it('follows a value set from outside until the user types', () => {
    const { rerender } = render(<DateField id="x" value="" onChange={vi.fn()} />);
    rerender(<DateField id="x" value="2039-02-01" onChange={vi.fn()} />);
    expect((document.getElementById('x') as HTMLInputElement).value).toBe('01/02/2039');
  });
});
