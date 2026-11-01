import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import KycHandoffView from './KycHandoffView';
import { api, ApiError } from '../../../lib/api';

vi.mock('../../../lib/api', async original => ({ ...await original<typeof import('../../../lib/api')>(), api: vi.fn() }));
vi.mock('../shared/KycSelfieCamera', () => ({
  default: ({ code, onConfirm }: { code: string; onConfirm: (b: Blob) => Promise<void> }) => <button onClick={() => void onConfirm(new Blob(['selfie'])).catch(() => undefined)}>camera {code}</button>,
}));

beforeEach(() => {
  vi.mocked(api).mockReset();
  window.history.replaceState(null, '', '/kyc-selfie#secret-token');
});
afterEach(cleanup);

describe('selfie on a phone', () => {
  it('uses the link without a session and removes the token from the address bar', async () => {
    vi.mocked(api).mockResolvedValue({ code: 'ABC234', captured: false, expires_at: '2099-01-01T00:00:00Z' });
    render(<KycHandoffView />);
    fireEvent.click(await screen.findByRole('button', { name: 'camera ABC234' }));
    expect(window.location.hash).toBe('');
    expect(api).toHaveBeenCalledWith('/kyc/handoff/secret-token', { noRefresh: true });
    expect(await screen.findByRole('status')).toBeTruthy();
    expect(api).toHaveBeenCalledWith('/kyc/handoff/secret-token/selfie', { body: expect.any(FormData), noRefresh: true });
  });

  it('says so when the link has expired or was used', async () => {
    vi.mocked(api).mockRejectedValue(new ApiError(400, 'KYC_CHALLENGE_INVALID', 'x'));
    render(<KycHandoffView />);
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('asks nothing of the server without a token', () => {
    window.history.replaceState(null, '', '/kyc-selfie');
    render(<KycHandoffView />);
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(api).not.toHaveBeenCalled();
  });
});
