import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import MyCasesView from './MyCasesView';
import { api } from '../../../lib/api';
import { downloadFrom } from '../../../lib/jobs';

vi.mock('../../../lib/api', async (original) => ({ ...await original<typeof import('../../../lib/api')>(), api: vi.fn() }));
vi.mock('../../../lib/jobs', () => ({ downloadFrom: vi.fn() }));

const NO = 'DSP-2026-000042';
const base = {
  case_no: NO, kind: 'order_dispute', status: 'AWAITING_SELLER', asset_id: 'a', seller_id: 's', buyer_id: 'b', category: 'not_as_described',
  currency: 'VND', amount: '150000', seller_silent: false, policy_version: 'v1', created_at: '2026-11-05T00:00:00Z', updated_at: '2026-11-05T00:00:00Z',
};
let detail: Record<string, unknown>;

const mount = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MyCasesView lang="EN" initialCase={NO} />
  </QueryClientProvider>,
);

beforeEach(() => {
  vi.mocked(api).mockReset();
  vi.mocked(api).mockImplementation((async (p: string, o?: { body?: unknown }) => {
    if (p === `/cases/${NO}`) return detail;
    if (p === `/cases/${NO}/timeline`) return { events: [] };
    if (p === '/orders/payment-methods') return { methods: ['vietqr'], sandbox: true };
    if (o) return {};
    throw new Error('unexpected ' + p);
  }) as never);
});
afterEach(cleanup);

describe('MyCasesView', () => {
  it('MyCases_Seller_ContestsWithAMessageAndSeesTheServerCountdown', async () => {
    // demo clock 3 days ahead: the deadline is 2 hours away on it, not 3 days + 2 hours
    const now = new Date(Date.now() + 3 * 86_400_000).toISOString();
    detail = { case: { ...base, deadline_at: new Date(Date.now() + 3 * 86_400_000 + 2 * 3600_000 + 30_000).toISOString() }, your_role: 'seller', messages: null, evidence: null, decisions: null, now };
    mount();
    expect(await screen.findByText('2h left')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Contest/ }));
    fireEvent.change(screen.getByLabelText(/Why the bundle is as described/), { target: { value: 'The build includes /src, see the archive listing.' } });
    fireEvent.click(screen.getByRole('button', { name: /Send answer/ }));
    await waitFor(() => expect(api).toHaveBeenCalledWith(`/cases/${NO}/seller-response`, { body: { action: 'contest', message: 'The build includes /src, see the archive listing.' } }));
  });

  it('MyCases_BuyerWhoLost_AppealsOnlyWithEvidenceAddedAfterTheRuling', async () => {
    detail = {
      case: { ...base, status: 'APPEAL_WINDOW', deadline_at: new Date(Date.now() + 86_400_000).toISOString() }, your_role: 'buyer', messages: null,
      evidence: [
        { id: 'old', party: 'buyer', kind: 'text', text: 'before the ruling', content_hash: '', scan_status: 'clean', visibility: 'parties_and_staff', created_at: '2026-11-01T00:00:00Z' },
        { id: 'new', party: 'buyer', kind: 'link', url: 'https://example.org/proof', content_hash: '', scan_status: 'clean', visibility: 'parties_and_staff', created_at: '2026-11-03T00:00:00Z' },
      ],
      decisions: [{ stage: 'first', decided_via: 'moderator', outcome: 'favor_seller', rationale: 'x'.repeat(60), policy_version: 'v1', created_at: '2026-11-02T00:00:00Z' }],
    };
    mount();
    expect(await screen.findByText('Appeal (once)')).toBeTruthy();
    expect(screen.getAllByRole('checkbox')).toHaveLength(1); // only the evidence after the ruling
    const send = screen.getByRole('button', { name: /Send appeal/ }) as HTMLButtonElement;
    fireEvent.change(screen.getByLabelText('Appeal reason'), { target: { value: 'r'.repeat(120) } });
    expect(send.disabled).toBe(true); // no evidence picked yet
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(send);
    await waitFor(() => expect(api).toHaveBeenCalledWith(`/cases/${NO}/appeals`, { body: { reason: 'r'.repeat(120), evidence_ids: ['new'] } }));
  });

  it('MyCases_WinnerInAppealWindow_CanOnlyAccept', async () => {
    detail = {
      case: { ...base, status: 'APPEAL_WINDOW' }, your_role: 'seller', messages: null, evidence: null,
      decisions: [{ stage: 'first', decided_via: 'moderator', outcome: 'favor_seller', rationale: 'x'.repeat(60), policy_version: 'v1', created_at: '2026-11-02T00:00:00Z' }],
    };
    mount();
    expect(await screen.findByRole('button', { name: /Accept the ruling/ })).toBeTruthy();
    expect(screen.queryByText('Appeal (once)')).toBeNull();
  });
});

describe('MyCasesView, C3', () => {
  const vio = { ...base, kind: 'violation', category: 'copyright', amount: undefined, currency: undefined, buyer_id: undefined };
  const question = { id: 'm1', author_id: 'mod', party: 'moderator', body: 'Which theme did the bundle copy?', created_at: '2026-11-06T00:00:00Z' };

  it('MyCases_AskedForInfo_TellsThePartyToAnswer', async () => {
    detail = { case: { ...vio, status: 'AWAITING_INFO', awaiting_party: 'reporter', deadline_at: new Date(Date.now() + 2 * 86_400_000).toISOString() },
      your_role: 'reporter', messages: [question], evidence: null, decisions: null };
    mount();
    const banner = await screen.findByRole('region', { name: 'The moderator needs more information' });
    expect(banner.textContent).toContain('Your answer returns the case to review');
    expect(banner.textContent).toMatch(/left\./);
    expect(screen.getByText(/Answer the moderator's question/)).toBeTruthy();
    expect(screen.getByText('Which theme did the bundle copy?')).toBeTruthy();
  });

  it('MyCases_SomeoneElseAsked_NoBanner', async () => {
    detail = { case: { ...vio, status: 'AWAITING_INFO', awaiting_party: 'seller' }, your_role: 'reporter', messages: [question], evidence: null, decisions: null };
    mount();
    await screen.findByText('Which theme did the bundle copy?');
    expect(screen.queryByRole('region', { name: 'The moderator needs more information' })).toBeNull();
    expect(screen.getByText(/Nothing waits for you now/)).toBeTruthy();
  });

  it('MyCases_CleanFile_DownloadsThroughTheCase', async () => {
    vi.mocked(downloadFrom).mockReset();
    vi.mocked(downloadFrom).mockResolvedValue(undefined);
    detail = {
      case: { ...base, status: 'IN_REVIEW' }, your_role: 'buyer', messages: null, decisions: null,
      evidence: [
        { id: 'f1', party: 'seller', kind: 'file', filename: 'build.zip', content_hash: '', scan_status: 'clean', visibility: 'parties_and_staff', created_at: '2026-11-03T00:00:00Z' },
        { id: 'f2', party: 'buyer', kind: 'file', filename: 'bad.exe', content_hash: '', scan_status: 'infected', visibility: 'parties_and_staff', created_at: '2026-11-03T00:00:00Z' },
        { id: 't1', party: 'buyer', kind: 'text', text: 'note', content_hash: '', scan_status: 'clean', visibility: 'parties_and_staff', created_at: '2026-11-03T00:00:00Z' },
      ],
    };
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Download build.zip' }));
    expect(screen.queryByRole('button', { name: 'Download bad.exe' })).toBeNull();
    await waitFor(() => expect(downloadFrom).toHaveBeenCalledWith(`/cases/${NO}/evidence/f1/content`, 'build.zip'));
  });

  it('MyCases_DownloadFails_ShowsTheError', async () => {
    vi.mocked(downloadFrom).mockReset();
    vi.mocked(downloadFrom).mockRejectedValue(new Error('gone'));
    detail = {
      case: { ...base, status: 'IN_REVIEW' }, your_role: 'buyer', messages: null, decisions: null,
      evidence: [{ id: 'f1', party: 'seller', kind: 'file', filename: 'build.zip', content_hash: '', scan_status: 'clean', visibility: 'parties_and_staff', created_at: '2026-11-03T00:00:00Z' }],
    };
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Download build.zip' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
  });

  it('MyCases_Appeal_ShownToTheOtherParty', async () => {
    detail = {
      case: { ...base, status: 'APPEALED' }, your_role: 'buyer', messages: null, evidence: null,
      decisions: [{ stage: 'initial', decided_via: 'moderator', outcome: 'favor_buyer', rationale: 'x'.repeat(60), policy_version: 'v1', created_at: '2026-11-02T00:00:00Z' }],
      appeals: [{ party: 'seller', reason: 'The log I added shows the bundle builds cleanly.', new_evidence_ids: ['e1'], created_at: '2026-11-03T00:00:00Z' }],
    };
    mount();
    expect(await screen.findByText("The seller's appeal")).toBeTruthy();
    expect(screen.getByText('The log I added shows the bundle builds cleanly.')).toBeTruthy();
  });
});
