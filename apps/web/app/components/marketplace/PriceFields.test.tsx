import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import { draftError } from '../../../lib/licenses';
import { Price, PriceFields } from './ui';

const h = vi.hoisted(() => ({ session: null as null | { roles: string[] } }));
vi.mock('wagmi', () => ({
  useAccount: () => ({}), useConnect: () => ({ connectors: [] }), useSwitchAccount: () => ({}), useSwitchChain: () => ({}),
  useSignMessage: () => ({}), useWaitForTransactionReceipt: () => ({}), useWriteContract: () => ({}),
}));
vi.mock('../../../lib/wagmi', () => ({ CHAIN: { id: 43113, name: 'Avalanche Fuji' } }));
vi.mock('../../../lib/session', () => ({ useSession: () => h.session, ensureWalletSession: vi.fn() }));

describe('prices without an exchange rate (ADR-011 D3, ADR-054)', () => {
  afterEach(() => { cleanup(); h.session = null; vi.unstubAllGlobals(); });

  it('a regular seller prices in VND only and nothing fetches a rate', () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    h.session = { roles: ['FREELANCER'] };
    render(<PriceFields lang="VN" vnd="" avax="" onChange={vi.fn()} />);
    expect(screen.getByLabelText(/^Giá \(VND\)/)).toBeTruthy();
    expect(screen.queryByLabelText(/AVAX/)).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('a sandbox seller types the testnet price separately', () => {
    h.session = { roles: ['FREELANCER', 'SANDBOX'] };
    const onChange = vi.fn();
    render(<PriceFields lang="VN" vnd="100.000" avax="" onChange={onChange} />);
    expect(screen.getByText(/Bản demo/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Giá testnet \(AVAX\)/), { target: { value: '0.05' } });
    expect(onChange).toHaveBeenCalledWith({ vnd: '100.000', avax: '0.05' }); // the VND price is untouched
  });

  it('never shows VND and a testnet price side by side', () => {
    h.session = { roles: ['SANDBOX'] };
    const { rerender, container } = render(<Price vnd={100000} wei="50000000000000000" />);
    expect(container.textContent).toContain('100.000');
    expect(container.textContent).not.toContain('AVAX'); // a real listing, even for a sandbox account
    rerender(<Price vnd={100000} wei="50000000000000000" demo />);
    expect(container.textContent).toBe('0.05 AVAX testnet');
  });

  it('a license needs a VND price, the testnet price is optional but must be valid', () => {
    const off = { on: false, price_vnd: '', price_avax: '', slots: 3, attribution: false, prior: '' as const, note: '' };
    const drafts = (price_avax: string) => ({ personal: { ...off, on: true, price_vnd: '100.000', price_avax }, commercial: off, extended: off });
    expect(draftError('EN', drafts(''))).toBeNull();
    expect(draftError('EN', drafts('0.05'))).toBeNull();
    expect(draftError('EN', drafts('abc'))).toMatch(/AVAX/);
  });
});
