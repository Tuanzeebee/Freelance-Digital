import React from 'react';
import { cleanup, render, screen, waitFor, fireEvent } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const list = vi.fn();
const revoke = vi.fn();
vi.mock('@/lib/oauthConsent', async (orig) => ({
  ...(await orig<typeof import('@/lib/oauthConsent')>()),
  listConnectedApps: () => list(),
  revokeConnectedApp: (id: string) => revoke(id),
}));

import ConnectedAppsPanel from './ConnectedAppsPanel';

const apps = [
  { grant_id: 'g1', client_name: 'Claude', verified_host: 'claude.ai', scopes: ['search', 'ai.generate'], created_at: '2026-11-20T00:00:00Z', last_used_at: null },
  { grant_id: 'g2', client_name: 'Inspector', verified_host: null, scopes: ['search'], created_at: '2026-11-20T00:00:00Z', last_used_at: null },
];

describe('ConnectedAppsPanel', () => {
  beforeEach(() => { list.mockReset(); revoke.mockReset(); });
  afterEach(cleanup);

  it('shows the verified host, marks DCR apps as not verified, and lists permissions in words', async () => {
    list.mockResolvedValue(apps);
    render(<ConnectedAppsPanel lang="VN" />);
    expect(await screen.findByText('claude.ai')).toBeTruthy();
    expect(screen.getByText('chưa xác minh')).toBeTruthy();
    expect(screen.getByText('Tìm job và freelancer, Yêu cầu AI Prova xử lý nội dung')).toBeTruthy();
  });

  it('disconnect calls DELETE and removes the row', async () => {
    list.mockResolvedValue(apps);
    revoke.mockResolvedValue({ revoked: true });
    render(<ConnectedAppsPanel lang="EN" />);
    await screen.findByText('Claude');
    fireEvent.click(screen.getAllByText('Disconnect')[0]);
    await waitFor(() => expect(screen.queryByText('Claude')).toBeNull());
    expect(revoke).toHaveBeenCalledWith('g1');
    expect(screen.getByText('Inspector')).toBeTruthy();
  });

  it('an empty list says how apps get here', async () => {
    list.mockResolvedValue([]);
    render(<ConnectedAppsPanel lang="EN" />);
    expect(await screen.findByText(/When you add Prova to Claude or ChatGPT/)).toBeTruthy();
  });
});
