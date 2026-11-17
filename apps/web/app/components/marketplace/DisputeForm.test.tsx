import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import DisputeForm, { reasonLength } from './DisputeForm';

afterEach(cleanup);

const mount = () => {
  const onSubmit = vi.fn();
  const onCancel = vi.fn();
  render(<DisputeForm lang="EN" pending={false} onSubmit={onSubmit} onCancel={onCancel} />);
  return { onSubmit, onCancel, send: () => screen.getByRole('button', { name: 'Send dispute' }) as HTMLButtonElement };
};

describe('DisputeForm', () => {
  it('DisputeForm_ShowsWhatADisputeIsAndIsNotFor_BeforeAnything', () => {
    mount();
    expect(screen.getByText(/You can dispute: the bundle differs from its description/)).toBeTruthy();
    expect(screen.getByText(/Not a reason to dispute: a change of mind/)).toBeTruthy();
  });

  it('DisputeForm_NeedsCategoryReasonAndAcknowledgement', () => {
    const { onSubmit, send } = mount();
    expect(send().disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('What kind of problem'), { target: { value: 'missing_files' } });
    fireEvent.change(screen.getByLabelText('What is wrong with the bundle'), { target: { value: '  the assets folder is empty  ' } });
    expect(send().disabled).toBe(true); // not acknowledged yet
    fireEvent.click(screen.getByLabelText('I understand a dispute is only for a problem with the bundle.'));
    expect(send().disabled).toBe(false);
    fireEvent.click(send());
    expect(onSubmit).toHaveBeenCalledWith({ category: 'missing_files', reason: 'the assets folder is empty' });
  });

  it('DisputeForm_ShortReason_StaysDisabledAndSaysHowMany', () => {
    const { send } = mount();
    fireEvent.change(screen.getByLabelText('What kind of problem'), { target: { value: 'not_working' } });
    fireEvent.change(screen.getByLabelText('What is wrong with the bundle'), { target: { value: 'broken' } });
    fireEvent.click(screen.getByLabelText('I understand a dispute is only for a problem with the bundle.'));
    expect(send().disabled).toBe(true);
    expect(screen.getByText('At least 10 characters (now 6).')).toBeTruthy();
  });

  it('DisputeForm_OffersEveryCategoryEscrowAccepts', () => {
    mount();
    const values = [...(screen.getByLabelText('What kind of problem') as HTMLSelectElement).options].map((o) => o.value).filter(Boolean);
    expect(values).toEqual(['not_as_described', 'not_working', 'missing_files', 'corrupted_file', 'malware', 'license_issue', 'other']);
  });

  it('DisputeForm_Cancel', () => {
    const { onCancel } = mount();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalled();
  });

  it('ReasonLength_CountsRunesAfterTrim', () => {
    expect(reasonLength('  ử😀  ')).toBe(2);
  });
});
