import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import { api, ApiError } from '@/lib/api';
import ReportViolationButton from './ReportViolationButton';

const h = vi.hoisted(() => ({ session: null as null | { accountId: string } }));
vi.mock('@/lib/session', () => ({ useSession: () => h.session }));
vi.mock('@/lib/api', async (original) => ({ ...await original<typeof import('@/lib/api')>(), api: vi.fn() }));

const STATEMENT = 'The whole icon set is copied from my portfolio, file names included.';

const openDialog = () => {
  render(<ReportViolationButton lang="EN" assetId="asset-1" />);
  fireEvent.click(screen.getByRole('button', { name: 'Report a violation' }));
  return screen.getByRole('dialog', { name: 'Report a violation' });
};
const fill = (statement = STATEMENT) => {
  fireEvent.change(screen.getByLabelText('What is wrong'), { target: { value: statement } });
  fireEvent.click(screen.getByLabelText('I confirm this information is true and sent in good faith.'));
};
const send = () => fireEvent.click(screen.getByRole('button', { name: 'Send report' }));

beforeEach(() => {
  h.session = { accountId: 'me' };
  vi.mocked(api).mockReset();
});
afterEach(cleanup);

describe('ReportViolationButton', () => {
  it('ReportViolation_SignedIn_FilesAndShowsTheCase', async () => {
    vi.mocked(api).mockResolvedValue({ report_id: 'r', status: 'received', case_no: 'VIO-2026-000007' } as never);
    openDialog();
    expect(screen.queryByLabelText('Email')).toBeNull(); // the account is the reporter
    fireEvent.change(screen.getByLabelText('Kind of violation'), { target: { value: 'trademark' } });
    fireEvent.click(screen.getByLabelText('I own the rights, or act for the owner.'));
    fireEvent.change(screen.getByLabelText('Link to the original (optional)'), { target: { value: ' https://example.com/icons ' } });
    fill(`  ${STATEMENT}  `);
    send();
    expect(await screen.findByText(/filed in case VIO-2026-000007/)).toBeTruthy();
    expect(api).toHaveBeenCalledWith('/assets/asset-1/reports', {
      body: { claim_type: 'trademark', is_rights_holder: true, original_url: 'https://example.com/icons', statement: STATEMENT, good_faith_ack: true },
    });
  });

  it('ReportViolation_Guest_AsksForEmailAndSaysToConfirmIt', async () => {
    h.session = null;
    vi.mocked(api).mockResolvedValue({ report_id: 'r', status: 'awaiting_email_confirmation' } as never);
    openDialog();
    fill();
    send();
    expect(await screen.findByText('Enter a valid email address.')).toBeTruthy();
    expect(api).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'rights@example.com' } });
    send();
    expect(await screen.findByText(/Open the email we just sent/)).toBeTruthy();
    expect(vi.mocked(api).mock.calls[0][1]).toMatchObject({ body: { email: 'rights@example.com' } });
  });

  it('ReportViolation_ShortStatementOrNoGoodFaith_NotSent', async () => {
    openDialog();
    fireEvent.change(screen.getByLabelText('What is wrong'), { target: { value: 'copied' } });
    send();
    expect(await screen.findByText('Needs 30 to 5000 characters (now 6).')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('What is wrong'), { target: { value: STATEMENT } });
    send();
    expect(await screen.findByText('Required to send.')).toBeTruthy();
    expect(api).not.toHaveBeenCalled();
  });

  it('ReportViolation_BadLink_NotSent', async () => {
    openDialog();
    fill();
    fireEvent.change(screen.getByLabelText('Link to the original (optional)'), { target: { value: 'javascript:alert(1)' } });
    send();
    expect(await screen.findByText('The link must start with http:// or https://.')).toBeTruthy();
    expect(api).not.toHaveBeenCalled();
  });

  it('ReportViolation_BuyerWithOpenDispute_IsSentBackToIt', async () => {
    vi.mocked(api).mockRejectedValue(new ApiError(409, 'USE_DISPUTE', 'you have an open dispute on this asset'));
    openDialog();
    fill();
    send();
    expect((await screen.findByRole('alert')).textContent).toMatch(/open dispute on this asset\. Add your evidence/);
  });

  it('ReportViolation_RateLimited_Explains', async () => {
    vi.mocked(api).mockRejectedValue(new ApiError(429, 'RATE_LIMITED', 'too many reports today'));
    openDialog();
    fill();
    send();
    expect((await screen.findByRole('alert')).textContent).toMatch(/too many reports today/);
  });

  it('ReportViolation_Cancel_ClosesWithoutSending', () => {
    openDialog();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(api).not.toHaveBeenCalled();
  });
});
