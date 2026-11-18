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
    expect(onSubmit).toHaveBeenCalledWith({ category: 'missing_files', reason: 'the assets folder is empty', files: [] });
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

const pick = (files: File[]) => fireEvent.change(screen.getByLabelText('Add evidence'), { target: { files } });
const fill = () => {
  fireEvent.change(screen.getByLabelText('What kind of problem'), { target: { value: 'not_working' } });
  fireEvent.change(screen.getByLabelText('What is wrong with the bundle'), { target: { value: 'the API returns 500 in my project' } });
  fireEvent.click(screen.getByRole('checkbox'));
};

describe('DisputeForm evidence (ADR-053)', () => {
  it('DisputeForm_PickedFiles_ListedRemovableAndSent', () => {
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    const { onSubmit, send } = mount();
    expect(screen.getByText(/PNG, JPG, MP4, PDF, TXT, LOG, ZIP/)).toBeTruthy();
    const shot = new File(['x'], 'error.png', { type: 'image/png' });
    const log = new File(['y'], 'console.log', { type: 'text/plain' });
    pick([shot, log]);
    expect(screen.getByText('error.png')).toBeTruthy();
    expect(screen.getByText('console.log')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'error.png' })).toBeTruthy(); // images get a thumbnail
    fireEvent.click(screen.getByRole('button', { name: 'Remove console.log' }));
    expect(screen.queryByText('console.log')).toBeNull();
    fill();
    fireEvent.click(send());
    expect(onSubmit).toHaveBeenCalledWith({ category: 'not_working', reason: 'the API returns 500 in my project', files: [shot] });
  });

  it('DisputeForm_BadFiles_RefusedWithAReason', () => {
    mount();
    pick([new File(['x'], 'setup.exe')]);
    expect(screen.getByRole('alert').textContent).toMatch(/PNG, JPG/);
    expect(screen.queryByText('setup.exe')).toBeNull();
    const big = Object.defineProperty(new File(['x'], 'video.mp4'), 'size', { value: (50 << 20) + 1 });
    pick([big]);
    expect(screen.getByRole('alert').textContent).toMatch(/50 MB/);
    pick(Array.from({ length: 11 }, (_, i) => new File(['x'], `${i}.txt`)));
    expect(screen.getByRole('alert').textContent).toMatch(/10 files/);
  });

  it('DisputeForm_Progress_ShowsEachFileState', () => {
    const { rerender } = render(<DisputeForm lang="EN" pending onSubmit={() => {}} onCancel={() => {}} />);
    pick([new File(['x'], 'a.txt'), new File(['y'], 'b.txt')]);
    rerender(<DisputeForm lang="EN" pending onSubmit={() => {}} onCancel={() => {}} progress={{ 0: 'done', 1: 'failed' }} />);
    expect(screen.getByText('Uploaded')).toBeTruthy();
    expect(screen.getByText('Not uploaded')).toBeTruthy();
  });
});

describe('DisputeForm after completion (ADR-053)', () => {
  const mountClaim = () => {
    const onSubmit = vi.fn();
    render(<DisputeForm lang="EN" pending={false} onSubmit={onSubmit} onCancel={() => {}} claim={{ maxAmount: '13800', currency: 'VND' }} />);
    return { onSubmit, send: () => screen.getByRole('button', { name: 'Send problem report' }) as HTMLButtonElement };
  };

  it('DisputeForm_Claim_AmountDefaultsToTheMaximumAndIsSent', () => {
    const { onSubmit, send } = mountClaim();
    const amount = screen.getByLabelText('Amount to get back') as HTMLInputElement;
    expect(amount.value).toBe('13800');
    expect(screen.getByText(/at most 13[.,]800/)).toBeTruthy();
    fill();
    fireEvent.change(amount, { target: { value: '5000' } });
    fireEvent.click(send());
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ requestedAmount: '5000' }));
  });

  it('DisputeForm_Claim_ZeroOrAboveMaximum_CannotSend', () => {
    const { send } = mountClaim();
    fill();
    const amount = screen.getByLabelText('Amount to get back');
    for (const v of ['0', '13801', 'abc', '']) {
      fireEvent.change(amount, { target: { value: v } });
      expect(send().disabled, v).toBe(true);
    }
    fireEvent.change(amount, { target: { value: '13800' } });
    expect(send().disabled).toBe(false);
  });

  it('DisputeForm_Claim_ReasonPlaceholderAsksForStepsToReproduce', () => {
    mountClaim();
    expect((screen.getByLabelText('What is wrong with the bundle') as HTMLTextAreaElement).placeholder).toMatch(/steps/);
  });
  it('ClaimOnATestnetOrder_TypesAvaxAndSendsWei', () => {
    const onSubmit = vi.fn();
    render(<DisputeForm lang="EN" pending={false} onSubmit={onSubmit} onCancel={() => {}} claim={{ maxAmount: '920000000000000', currency: 'AVAX_WEI' }} />);
    const amount = screen.getByLabelText('Amount to get back') as HTMLInputElement;
    expect(amount.value).toBe('0.00092');
    expect(screen.getByText(/at most 0\.00092 AVAX/)).toBeTruthy();
    fireEvent.change(amount, { target: { value: '0,001' } });
    expect(amount.getAttribute('aria-invalid')).toBe('true'); // above what is held
    fireEvent.change(amount, { target: { value: '0.0005' } });
    expect(amount.getAttribute('aria-invalid')).toBe('false');
  });
});
