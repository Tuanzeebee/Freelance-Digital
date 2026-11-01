import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ProfileSecurityPanel, { LOW_RECOVERY_CODES } from './ProfileSecurityPanel';
import { api, ApiError } from '../../../lib/api';

vi.mock('../../../lib/api', async original => ({ ...await original<typeof import('../../../lib/api')>(), api: vi.fn() }));
vi.mock('../../../lib/session', () => ({ useSession: () => ({ accountId: 'acc', email: 'a@example.com', wallets: ['0x1', '0x2'] }) }));
vi.mock('../auth/TwoFactorAuthView', () => ({
  default: ({ onEnabled, onDone }: { onEnabled?: () => void; onDone?: () => void }) => <div>
    <button onClick={onEnabled}>wizard enabled</button><button onClick={onDone}>wizard done</button>
  </div>,
}));

let status: object;
let action: () => unknown;
const on = (left = 8) => ({ enabled: true, enabled_at: '2026-10-01T00:00:00Z', recovery_codes_remaining: left });
const props = { onToast: vi.fn(), onOpenWallets: vi.fn() };
const mount = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <ProfileSecurityPanel lang="EN" {...props} />
  </QueryClientProvider>,
);
const typeCode = (dialog: HTMLElement, code: string) =>
  fireEvent.change(within(dialog).getByLabelText(/authenticator app/), { target: { value: code } });

beforeEach(() => {
  vi.resetAllMocks();
  status = { enabled: false, recovery_codes_remaining: 0 };
  action = () => ({});
  vi.mocked(api).mockImplementation((async (path: string, opts?: { method?: string; body?: unknown }) =>
    path === '/auth/2fa' && !opts?.method ? status : action()) as never);
});
afterEach(cleanup);

describe('account security page', () => {
  it('starts enrolment only on request, so opening the page does not replace a secret', async () => {
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Turn on 2FA' }));
    expect(api).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'wizard enabled' }));
    await waitFor(() => expect(api).toHaveBeenCalledTimes(2));
    expect(screen.getByRole('button', { name: 'wizard done' })).toBeTruthy();
    status = on(10);
    fireEvent.click(screen.getByRole('button', { name: 'wizard done' }));
    expect(props.onToast).toHaveBeenCalledWith('Two-factor authentication is on');
  });

  it('shows the enabled state with the codes left and how the account signs in', async () => {
    status = on(8);
    mount();
    expect(await screen.findByText('Two-factor authentication is on')).toBeTruthy();
    expect(screen.getByText('codes left', { exact: false }).textContent).toBe('/10 codes left');
    expect(screen.getByText('a@example.com')).toBeTruthy();
    expect(screen.getByText('2 linked wallets')).toBeTruthy();
    expect(screen.queryByRole('status')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Manage wallets' }));
    expect(props.onOpenWallets).toHaveBeenCalled();
  });

  it('warns when recovery codes run low and when they run out', async () => {
    status = on(LOW_RECOVERY_CODES);
    const first = mount();
    expect(await screen.findByText(/Only 2 recovery codes left/)).toBeTruthy();
    first.unmount();
    status = on(0);
    mount();
    expect(await screen.findByText(/no recovery codes left/)).toBeTruthy();
  });

  it('turns 2FA off with a code and refreshes the page', async () => {
    status = on();
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Turn off 2FA' }));
    const dialog = screen.getByRole('dialog', { name: 'Turn off two-factor authentication?' });
    const confirm = within(dialog).getByRole('button', { name: 'Turn off 2FA' }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    typeCode(dialog, ' 123456 ');
    status = { enabled: false, recovery_codes_remaining: 0 };
    fireEvent.click(confirm);
    fireEvent.submit(dialog.querySelector('form')!);
    expect(await screen.findByText('Two-factor authentication is off')).toBeTruthy();
    expect(api).toHaveBeenCalledWith('/auth/2fa', { method: 'DELETE', body: { code: '123456' } });
    expect(props.onToast).toHaveBeenCalledWith('Two-factor authentication is off');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('keeps the dialog open with a clear message on a wrong code or a lock', async () => {
    status = on();
    action = () => Promise.reject(new ApiError(400, 'MFA_INVALID_CODE', 'x'));
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Turn off 2FA' }));
    const dialog = screen.getByRole('dialog');
    typeCode(dialog, '000000');
    fireEvent.submit(dialog.querySelector('form')!);
    expect((await within(dialog).findByRole('alert')).textContent).toMatch(/wrong or already used/);
    action = () => Promise.reject(new ApiError(423, 'ACCOUNT_LOCKED', 'x'));
    fireEvent.submit(dialog.querySelector('form')!);
    await waitFor(() => expect(within(dialog).getByRole('alert').textContent).toMatch(/locked for 15 minutes/));
  });

  it('shows new recovery codes once and does not let Escape lose them', async () => {
    status = on(1);
    action = () => ({ recovery_codes: ['AAAA111111', 'BBBB222222'] });
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Create new codes' }));
    const dialog = screen.getByRole('dialog');
    typeCode(dialog, '123456');
    fireEvent.submit(dialog.querySelector('form')!);
    const codes = await screen.findByText('AAAA111111');
    expect(api).toHaveBeenCalledWith('/auth/2fa/recovery-codes', { body: { code: '123456' } });
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(codes.isConnected).toBe(true);
    const file = screen.getByRole('link', { name: 'Download .txt' }) as HTMLAnchorElement;
    expect(decodeURIComponent(file.href.split(',')[1])).toBe('AAAA111111\nBBBB222222');
    fireEvent.click(screen.getByRole('button', { name: 'I have saved them' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('offers a retry when the status cannot be loaded', async () => {
    vi.mocked(api).mockRejectedValueOnce(new ApiError(500, 'SERVER_ERROR', 'x'));
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('button', { name: 'Turn on 2FA' })).toBeTruthy();
  });
});
