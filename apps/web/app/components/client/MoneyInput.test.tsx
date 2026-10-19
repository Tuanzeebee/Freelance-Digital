import React, { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import MoneyInput from './MoneyInput';

function Harness({ initial = '' }: { initial?: string }) {
  const [v, setV] = useState(initial);
  return (
    <>
      <MoneyInput value={v} onChange={setV} ariaLabel="Ngân sách cố định" />
      <output data-testid="raw">{v}</output>
    </>
  );
}

describe('MoneyInput', () => {
  afterEach(cleanup);

  it('groups thousands while typing and keeps the value as plain digits', () => {
    render(<Harness />);
    const input = screen.getByLabelText('Ngân sách cố định') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '8000000', selectionStart: 7 } });
    expect(input.value).toBe('8.000.000');
    expect(screen.getByTestId('raw').textContent).toBe('8000000');
  });

  it('ignores letters, separators and leading zeros', () => {
    render(<Harness />);
    const input = screen.getByLabelText('Ngân sách cố định') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '00a1.500,000đ' } });
    expect(screen.getByTestId('raw').textContent).toBe('1500000');
    expect(input.value).toBe('1.500.000');
  });

  it('shows an existing amount grouped and highlights the currency', () => {
    render(<Harness initial="25000000" />);
    expect((screen.getByLabelText('Ngân sách cố định') as HTMLInputElement).value).toBe('25.000.000');
    expect(screen.getByText('VND')).toBeTruthy();
  });

  it('can be disabled and flagged invalid with a pointer to the message', () => {
    render(<MoneyInput value="" onChange={() => {}} ariaLabel="Mức phạt" disabled invalid describedBy="why" />);
    const input = screen.getByLabelText('Mức phạt') as HTMLInputElement;
    expect(input.disabled).toBe(true);
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toBe('why');
  });
});
