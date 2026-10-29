import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

vi.mock('@/lib/wagmi', () => ({ CHAIN: { id: 43113, name: 'Avalanche Fuji' } }));
vi.mock('./CheckoutPanel', () => ({ CheckoutPanel: () => null, DownloadButton: () => null }));
vi.mock('./VerifyNFTOwnershipView', () => ({ OwnershipCard: () => null }));

import { Description } from './AssetDetailsView';

describe('Description', () => {
  afterEach(cleanup);

  it('shows short text in full without a toggle', () => {
    render(<Description lang="VN" text="Mô tả ngắn." />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('clamps long text and expands it on demand', () => {
    render(<Description lang="VN" text={'x'.repeat(400)} />);
    const toggle = screen.getByRole('button', { name: 'Xem thêm' });
    expect(screen.getByText('x'.repeat(400)).className).toContain('line-clamp-3');

    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(toggle.textContent).toBe('Thu gọn');
    expect(screen.getByText('x'.repeat(400)).className).not.toContain('line-clamp-3');
  });
});
