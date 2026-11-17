import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

import ReportVerifyView from './ReportVerifyView';
import { api, ApiError } from '../../../lib/api';

vi.mock('../../../lib/api', async (original) => ({ ...await original<typeof import('../../../lib/api')>(), api: vi.fn() }));

const TOKEN = 'b'.repeat(43);
const open = (search: string) => window.history.replaceState(null, '', `/reports/verify${search}`);

beforeEach(() => {
  vi.mocked(api).mockReset();
  localStorage.setItem('lang', 'EN');
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('ReportVerifyView', () => {
  it('ReportVerify_Opened_DoesNotConfirmUntilTheGuestPresses', async () => {
    open(`?token=${TOKEN}`);
    render(<ReportVerifyView />);
    await screen.findByRole('button', { name: 'Confirm report' });
    // Opening the link (what a mail scanner does) must not redeem it.
    expect(api).not.toHaveBeenCalled();
    // The one-time token leaves the address bar as soon as it is read.
    expect(window.location.search).toBe('');
  });

  it('ReportVerify_Confirm_ShowsCaseNumberAndPublicHistoryLink', async () => {
    open(`?token=${TOKEN}`);
    vi.mocked(api).mockResolvedValue({ report_id: 'r', status: 'received', case_no: 'VIO-2026-000007' } as never);
    render(<ReportVerifyView />);
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm report' }));
    expect(await screen.findByText('Report received')).toBeTruthy();
    expect(screen.getByText('VIO-2026-000007')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'View history' }).getAttribute('href')).toBe('/verify?case=VIO-2026-000007');
    expect(api).toHaveBeenCalledTimes(1);
  });

  it('ReportVerify_ExpiredOrUsedLink_ExplainsAndOffersNoRetry', async () => {
    open(`?token=${TOKEN}`);
    vi.mocked(api).mockRejectedValue(new ApiError(404, 'NOT_FOUND', 'link expired, already used or invalid'));
    render(<ReportVerifyView />);
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm report' }));
    expect(await screen.findByText('This link has expired or was already used')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('ReportVerify_ServerError_RetriesWithTheSameToken', async () => {
    open(`?token=${TOKEN}`);
    vi.mocked(api)
      .mockRejectedValueOnce(new ApiError(500, 'SERVER_ERROR', 'boom'))
      .mockResolvedValueOnce({ report_id: 'r', status: 'received', case_no: 'VIO-2026-000008' } as never);
    render(<ReportVerifyView />);
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm report' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.getByText('VIO-2026-000008')).toBeTruthy());
    expect(vi.mocked(api).mock.calls.map((c) => c[1])).toEqual([
      { body: { token: TOKEN }, noRefresh: true },
      { body: { token: TOKEN }, noRefresh: true },
    ]);
  });

  it('ReportVerify_NoToken_ExplainsTheLinkIsIncomplete', async () => {
    open('');
    render(<ReportVerifyView />);
    expect(await screen.findByText('Incomplete link')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Confirm report' })).toBeNull();
  });

  it('ReportVerify_Vietnamese_ByDefault', async () => {
    localStorage.clear();
    open(`?token=${TOKEN}`);
    render(<ReportVerifyView />);
    expect(await screen.findByRole('button', { name: 'Xác nhận báo cáo' })).toBeTruthy();
  });
});
