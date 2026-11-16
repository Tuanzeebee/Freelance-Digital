import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ProfilePortfolioPanel from './ProfilePortfolioPanel';
import { api } from '../../../lib/api';
import { requestOpen } from '../../../lib/nav';

const s = vi.hoisted(() => ({ session: null as null | { roles: string[] } }));
vi.mock('../../../lib/api', async original => ({ ...await original<typeof import('../../../lib/api')>(), api: vi.fn() }));
vi.mock('../../../lib/nav', async original => ({ ...await original<typeof import('../../../lib/nav')>(), requestOpen: vi.fn() }));
vi.mock('../../../lib/session', async original => ({ ...await original<typeof import('../../../lib/session')>(), useSession: () => s.session }));

const tx = '0x' + 'b'.repeat(64);
const counts = { asset_registered: 0, nft_owned: 1, asset_sold: 2, asset_listed: 0 };
const nft = { id: 'n1', kind: 'nft_owned', title: 'Logo pack', token_id: '42', tx_hash: tx, chain_id: 43113, occurred_at: '2026-10-20T00:00:00Z' };
const sold = { id: 's1', kind: 'asset_sold', title: 'UI kit', thumbnail_url: 'https://cdn.example/ui.png', tx_hash: 'not-a-hash', chain_id: 43113 };
const unsafe = { id: 's2', kind: 'asset_sold', title: 'Script', thumbnail_url: 'javascript:alert(1)' };

/** Answers like user-service: the kind filter is applied server side, counts always cover every kind. */
function serve(items: object[] = [nft, sold, unsafe], reviews: object[] = []) {
  vi.mocked(api).mockImplementation(async (path: string) => {
    if (path.includes('/reviews')) return { reviews };
    const kind = new URLSearchParams(path.split('?')[1]).get('kind');
    return { items: kind ? items.filter(i => (i as { kind: string }).kind === kind) : items, counts };
  });
}
const mount = (props: Partial<React.ComponentProps<typeof ProfilePortfolioPanel>> = {}) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <ProfilePortfolioPanel account="acc" username="alice" lang="EN" {...props} />
  </QueryClientProvider>,
);
const paths = () => vi.mocked(api).mock.calls.map(([p]) => p as string);

beforeEach(() => { vi.resetAllMocks(); s.session = null; });
afterEach(cleanup);

describe('on-chain portfolio', () => {
  it('shows the server counts on the summary and the tabs', async () => {
    serve();
    mount({ rating: '4.50', reviewCount: 3 });
    expect(await screen.findByRole('button', { name: 'Certified assets: 0' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: /NFT/ })).toBeTruthy(); // the wallet holds one
    expect(screen.getByRole('button', { name: 'Assets sold: 2' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Listed now: 0' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Reviews: 4.5' })).toBeTruthy();
    expect(within(screen.getByRole('tab', { name: /All/ })).getByText('3')).toBeTruthy();
    expect(within(screen.getByRole('tab', { name: /Reviews/ })).getByText('3')).toBeTruthy();
  });

  it('asks the server for one kind per tab', async () => {
    serve();
    mount();
    await screen.findByText('Logo pack');
    expect(paths()).toEqual(['/profiles/alice/portfolio?limit=12&offset=0']);
    fireEvent.click(screen.getByRole('tab', { name: /Sold/ }));
    await screen.findByText('UI kit');
    expect(paths()).toContain('/profiles/alice/portfolio?limit=12&offset=0&kind=asset_sold');
    expect(screen.queryByText('Logo pack')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Certified assets/ }));
    expect(screen.getByRole('tab', { name: /Certified/, selected: true })).toBeTruthy();
    expect(paths()).toContain('/profiles/alice/portfolio?limit=12&offset=0&kind=asset_registered');
  });

  it('TestPortfolio_CertifiedAsset_CountedAndVerifiable_NoEmptyNFTTab', async () => {
    const certified = { id: 'r1', kind: 'asset_registered', title: 'ed-vision', tx_hash: tx, chain_id: 43113 };
    vi.mocked(api).mockImplementation(async (path: string) => (path.includes('/reviews') ? { reviews: [] }
      : { items: [certified], counts: { asset_registered: 1, nft_owned: 0, asset_sold: 0, asset_listed: 0 } }));
    mount();
    expect(await screen.findByRole('button', { name: 'Certified assets: 1' })).toBeTruthy();
    expect(screen.queryByRole('tab', { name: /NFT/ })).toBeNull();
    const card = (await screen.findByText('ed-vision')).closest('article')!;
    expect(within(card).getByText('Certified')).toBeTruthy();
    expect(within(card).getByRole('link', { name: /Verify on Snowtrace/ }).getAttribute('href')).toBe('https://testnet.snowtrace.io/tx/' + tx);
  });

  it('draws artwork for items without a safe thumbnail and links only real transactions', async () => {
    serve();
    const { container } = mount();
    await screen.findByText('Logo pack');
    expect(container.querySelectorAll('img')).toHaveLength(1);
    expect(container.querySelector('img')!.getAttribute('src')).toBe('https://cdn.example/ui.png');
    expect(screen.getAllByTestId('artwork')).toHaveLength(2);
    expect(screen.getByText('#42')).toBeTruthy();
    const links = screen.getAllByRole('link', { name: /Verify on Snowtrace/ });
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute('href')).toBe('https://testnet.snowtrace.io/tx/' + tx);
  });

  it('shows reviews with stars', async () => {
    serve([], [{ id: 'r', reviewer_display_name: 'Bob Tran', reviewer_username: 'bob', rating: 4, comment: 'Great work', created_at: '2026-10-21T00:00:00Z' }]);
    mount({ rating: '4.00', reviewCount: 1 });
    fireEvent.click(screen.getByRole('tab', { name: /Reviews/ }));
    expect(await screen.findByText('Great work')).toBeTruthy();
    expect(screen.getByRole('img', { name: '4/5' })).toBeTruthy();
    expect(screen.getByText('BT')).toBeTruthy();
  });

  it('shows a skeleton while loading and a per-tab empty state', async () => {
    serve([]);
    mount();
    expect(screen.getByRole('status', { name: 'Loading' })).toBeTruthy();
    expect(await screen.findByText('No assets in this portfolio yet.')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: /Listed/ }));
    expect(await screen.findByText('No assets listed right now.')).toBeTruthy();
  });

  it('invites only a seller on their own profile to list an asset', async () => {
    serve([]);
    s.session = { roles: ['FREELANCER'] };
    mount({ isOwn: true });
    fireEvent.click(await screen.findByRole('button', { name: 'List your first asset' }));
    expect(requestOpen).toHaveBeenCalledWith({ role: 'freelancer', tab: 'asset-upload' });
    cleanup();
    mount({ isOwn: false });
    await screen.findByText('No assets in this portfolio yet.');
    expect(screen.queryByRole('button', { name: 'List your first asset' })).toBeNull();
    cleanup();
    s.session = { roles: ['CLIENT'] };
    mount({ isOwn: true });
    await screen.findByText('No assets in this portfolio yet.');
    expect(screen.queryByRole('button', { name: 'List your first asset' })).toBeNull();
  });

  it('pages through a tab with load more', async () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ id: 'x' + i, kind: 'nft_owned', title: 'Item ' + i }));
    vi.mocked(api).mockImplementation(async (path: string) => ({ items: path.includes('offset=0') ? many : [{ id: 'last', kind: 'nft_owned', title: 'Item last' }], counts }));
    mount();
    await screen.findByText('Item 0');
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
    expect(await screen.findByText('Item last')).toBeTruthy();
    expect(paths()).toContain('/profiles/alice/portfolio?limit=12&offset=12');
  });
});
