import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('@/lib/wagmi', () => ({ CHAIN: { id: 43113, name: 'Avalanche Fuji' } }));
vi.mock('./AddToCartButton', () => ({ default: () => <div data-testid="add-to-cart" /> })); // has its own tests
const pay = vi.hoisted(() => ({ methods: undefined as string[] | undefined }));
vi.mock('@/lib/orders', async (original) => ({
  ...(await original<typeof import('@/lib/orders')>()),
  usePaymentMethods: () => ({ data: pay.methods }),
  useMyOrders: () => ({ data: fixture.orders }),
  useLicenseAvailability: () => ({ data: undefined }),
}));
vi.mock('./CheckoutPanel', () => ({ CheckoutPanel: () => null, DownloadButton: () => null }));
vi.mock('./VerifyNFTOwnershipView', () => ({ OwnershipCard: () => null }));
vi.mock('./AssetPages', () => ({ usePreviewTabs: () => ({}) })); // watermarked preview tabs have their own tests
vi.mock('./VerificationReport', () => ({ default: ({ assetId }: { assetId: string }) => <div data-testid="verification-report">{assetId}</div> })); // has its own tests

const fixture = vi.hoisted(() => ({
  asset: {
    id: 'asset-ui', title: 'Aster Ledger — Fintech Dashboard Kit', description: 'A production-ready fintech dashboard template.',
    category: 'fintech', asset_type: 'template_web', tags: ['React', 'Next.js', 'TypeScript'], version: 2,
    license: 'commercial', price_vnd: 2400000, price_avax_wei: '22000000000000000000',
    file_count: 128, size_bytes: 245000000, seller_id: 'seller-ui', seller_wallet: '0x1111111111111111111111111111111111111111',
    onchain_asset_id: '0x1287', listed_at: '2026-01-12T00:00:00Z',
    preview: { tree: [{ path: 'src/app.tsx', size: 1024 }], languages: { tsx: 1 }, readme: { path: 'README.md', text: 'Setup instructions' } },
  } as import('@/lib/assets').PublicAsset | import('@/lib/assets').Asset,
  list: vi.fn(), unlist: vi.fn(),
  session: { accountId: 'buyer-ui' } as { accountId: string; roles?: string[] } | null,
  openConversation: vi.fn(), openConversationAbout: vi.fn(), requestOpen: vi.fn(),
  orders: [] as { order: { order_id: string; status: string }; asset_title: string }[],
}));
vi.mock('@/lib/session', async (original) => ({
  ...await original<typeof import('@/lib/session')>(),
  useSession: () => fixture.session,
}));
vi.mock('@/lib/chat', async (original) => ({
  ...await original<typeof import('@/lib/chat')>(),
  openConversation: fixture.openConversation,
  openConversationAbout: fixture.openConversationAbout,
}));
vi.mock('@/lib/nav', async (original) => ({
  ...await original<typeof import('@/lib/nav')>(),
  requestOpen: fixture.requestOpen,
}));
vi.mock('@/lib/assets', async (original) => ({
  ...await original<typeof import('@/lib/assets')>(),
  useAsset: () => ({ data: { asset: fixture.asset }, isLoading: false }),
  useCategories: () => ({ data: [{ slug: 'fintech', name_vi: 'Fintech', name_en: 'Fintech' }] }),
  useAssetMutations: () => ({ list: { mutate: fixture.list }, unlist: { mutate: fixture.unlist } }),
  track: vi.fn(),
}));

import AssetDetailsView, { Description } from './AssetDetailsView';

describe('AssetDetailsView', () => {
  afterEach(() => {
    cleanup();
    fixture.orders = [];
  });

  it('offers add-to-cart until the buyer has paid for the asset', () => {
    render(<AssetDetailsView lang="EN" assetId="asset-ui" onBack={() => undefined} />);
    expect(screen.getByTestId('add-to-cart')).toBeTruthy();
    cleanup();
    fixture.orders = [{ order: { order_id: 'o1', status: 'AWAITING_PAYMENT' }, asset_title: '' }];
    render(<AssetDetailsView lang="EN" assetId="asset-ui" onBack={() => undefined} />);
    expect(screen.getByTestId('add-to-cart')).toBeTruthy(); // unpaid: still offered
    cleanup();
    fixture.orders = [{ order: { order_id: 'o1', status: 'CLAIM_WINDOW' }, asset_title: '' }];
    render(<AssetDetailsView lang="EN" assetId="asset-ui" onBack={() => undefined} />);
    expect(screen.queryByTestId('add-to-cart')).toBeNull();
  });

  it('lets a sandbox account pay a demo asset by wallet only, and says why', () => {
    pay.methods = ['evm_escrow'];
    fixture.session = { accountId: 'buyer-ui', roles: ['SANDBOX'] };
    render(<AssetDetailsView lang="VN" assetId="asset-ui" onBack={() => undefined} />);
    expect((screen.getByRole('radio', { name: 'Ví testnet' }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByRole('radio', { name: 'VietQR' }) as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByText(/chỉ nhận token testnet/)).toBeTruthy();
    fixture.session = { accountId: 'buyer-ui' };
    pay.methods = undefined;
  });

  it('lets a sandbox account pay a regular asset by VietQR only', () => {
    pay.methods = ['vietqr'];
    fixture.session = { accountId: 'buyer-ui', roles: ['SANDBOX'] };
    render(<AssetDetailsView lang="VN" assetId="asset-ui" onBack={() => undefined} />);
    expect((screen.getByRole('radio', { name: 'VietQR' }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByRole('radio', { name: 'Ví testnet' }) as HTMLInputElement).disabled).toBe(true);
    fixture.session = { accountId: 'buyer-ui' };
    pay.methods = undefined;
  });

  it('shows a regular account no wallet choice', () => {
    pay.methods = ['vietqr'];
    render(<AssetDetailsView lang="VN" assetId="asset-ui" onBack={() => undefined} />);
    expect(screen.queryByRole('radio', { name: 'Ví testnet' })).toBeNull();
    pay.methods = undefined;
  });

  it('keeps a demo listing out of the cart (ADR-054)', () => {
    pay.methods = ['evm_escrow'];
    render(<AssetDetailsView lang="EN" assetId="asset-ui" onBack={() => undefined} />);
    expect(screen.queryByTestId('add-to-cart')).toBeNull();
    pay.methods = undefined;
  });

  it('lets the buyer pick one of the offered licenses, cheapest first (ADR-050)', () => {
    const publicAsset = fixture.asset;
    const row = { slots: null, attribution_required: false, prior_licenses: null, prior_licenses_note: null, warranty_at: null };
    fixture.asset = { ...publicAsset, price_vnd: 500000, licenses: [
      { ...row, tier: 'personal', price_vnd: 500000, price_avax_wei: '1' },
      { ...row, tier: 'extended', price_vnd: 5000000, price_avax_wei: '2', slots: 1, prior_licenses: 'none' },
    ] } as typeof publicAsset;
    try {
      render(<AssetDetailsView lang="EN" assetId="asset-ui" onBack={vi.fn()} />);
      const radios = screen.getAllByRole('radio');
      expect(radios).toHaveLength(2);
      expect(radios[0].getAttribute('aria-checked')).toBe('true');
      expect(screen.getByText('Exclusive', { selector: 'span' })).toBeTruthy();
      fireEvent.click(radios[1]);
      expect(radios[1].getAttribute('aria-checked')).toBe('true');
      fireEvent.click(screen.getAllByRole('button', { name: /Rights & terms/ })[1]);
      expect(screen.getByText(/does not affect licenses granted before it/)).toBeTruthy();
    } finally { fixture.asset = publicAsset; }
  });

  it('keeps the buyer preview, real download policy and back navigation', () => {
    const back = vi.fn();
    render(<AssetDetailsView lang="EN" assetId="asset-ui" onBack={back} />);
    expect(screen.getByRole('heading', { name: fixture.asset.title })).toBeTruthy();
    expect(screen.getByTestId('verification-report').textContent).toBe(fixture.asset.id); // the real report, not fixed ticks
    expect(screen.queryByText(/Verified|\d\/\d passed/)).toBeNull();
    expect(screen.getByText('Private link valid for 5 minutes, decrypted as it streams')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: /README/ }));
    expect(screen.getByText('Setup instructions')).toBeTruthy();
    const scroll = vi.fn();
    document.getElementById('asset-preview')!.scrollIntoView = scroll;
    fireEvent.click(screen.getByRole('button', { name: 'Preview files' }));
    expect(scroll).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /Marketplace/ }));
    expect(back).toHaveBeenCalledOnce();
  });

  it('puts the preview images in a Preview tab next to Files and README, not above the page', () => {
    const publicAsset = fixture.asset;
    fixture.asset = { ...publicAsset, images: [{ id: 'i1', w: 1600, h: 900 }, { id: 'i2', w: 1600, h: 900 }] } as typeof publicAsset;
    try {
      render(<AssetDetailsView lang="EN" assetId="asset-ui" onBack={vi.fn()} />);
      expect(screen.queryByRole('button', { name: /^Open image/ })).toBeNull();
      fireEvent.click(screen.getByRole('tab', { name: /Preview/ }));
      expect(screen.getAllByRole('button', { name: /^Open image/ })).toHaveLength(2);
    } finally {
      fixture.asset = publicAsset;
    }
  });

  it('has no Preview tab without images', () => {
    render(<AssetDetailsView lang="EN" assetId="asset-ui" onBack={vi.fn()} />);
    expect(screen.queryByRole('tab', { name: /^Preview/ })).toBeNull();
  });

  it('preserves owner pause, edit and new-version actions', () => {
    const publicAsset = fixture.asset;
    fixture.asset = { ...publicAsset, owner_id: 'seller-ui', status: 'REGISTERED', sale_status: 'LISTED', created_at: '', updated_at: '' };
    const edit = vi.fn();
    const version = vi.fn();
    try {
      render(<AssetDetailsView lang="EN" assetId="asset-ui" onBack={vi.fn()} onEdit={edit} onNewVersion={version} />);
      fireEvent.click(screen.getByRole('button', { name: 'Pause sales' }));
      expect(fixture.unlist).toHaveBeenCalledWith('asset-ui');
      fireEvent.click(screen.getByRole('button', { name: 'Edit details & price' }));
      expect(edit).toHaveBeenCalledWith('asset-ui');
      fireEvent.click(screen.getByRole('button', { name: 'Publish new version' }));
      expect(version).toHaveBeenCalledWith('asset-ui');
      expect(screen.queryByRole('button', { name: 'Message seller' })).toBeNull();
      // the owner never reports their own asset
      expect(screen.queryByRole('button', { name: 'Report a violation' })).toBeNull();
    } finally { fixture.asset = publicAsset; }
  });

  it('offers a violation report to anyone else, guests included', () => {
    const session = fixture.session;
    try {
      render(<AssetDetailsView lang="EN" assetId="asset-ui" onBack={vi.fn()} />);
      expect(screen.getByRole('button', { name: 'Report a violation' })).toBeTruthy();
      cleanup();
      fixture.session = null;
      render(<AssetDetailsView lang="EN" assetId="asset-ui" onBack={vi.fn()} />);
      fireEvent.click(screen.getByRole('button', { name: 'Report a violation' }));
      expect(screen.getByRole('dialog', { name: 'Report a violation' })).toBeTruthy();
      expect(screen.getByLabelText('Email')).toBeTruthy(); // a guest confirms by email
    } finally { fixture.session = session; }
  });

  it('opens a chat with the seller about this asset on the messages tab', async () => {
    fixture.openConversationAbout.mockResolvedValueOnce({ id: 'conv-1', context: { kind: 'asset', id: 'asset-ui' } });
    render(<AssetDetailsView lang="EN" assetId="asset-ui" onBack={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Message seller' }));
    await waitFor(() => expect(fixture.requestOpen).toHaveBeenCalledWith({ tab: 'messages', conversationId: 'conv-1', chatContext: 'asset:asset-ui' }));
    expect(fixture.openConversationAbout).toHaveBeenCalledWith({ kind: 'asset', id: 'asset-ui' }, undefined);
  });

  it('falls back to a plain chat when the asset cannot be a chat topic', async () => {
    const { ApiError } = await import('@/lib/api');
    fixture.openConversationAbout.mockRejectedValueOnce(new ApiError(404, 'NOT_FOUND', 'nope'));
    fixture.openConversation.mockResolvedValueOnce({ id: 'conv-2' });
    render(<AssetDetailsView lang="EN" assetId="asset-ui" onBack={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Message seller' }));
    await waitFor(() => expect(fixture.requestOpen).toHaveBeenCalledWith({ tab: 'messages', conversationId: 'conv-2' }));
    expect(fixture.openConversation).toHaveBeenCalledWith('seller-ui');
  });

  it('says so when the chat cannot be opened', async () => {
    fixture.openConversationAbout.mockRejectedValueOnce(new Error('down'));
    fixture.requestOpen.mockClear();
    render(<AssetDetailsView lang="EN" assetId="asset-ui" onBack={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Message seller' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Could not open the chat');
    expect(fixture.requestOpen).not.toHaveBeenCalled();
  });

  it('asks guests to sign in and hides the button on your own listing', () => {
    const session = fixture.session;
    try {
      fixture.session = null;
      render(<AssetDetailsView lang="EN" assetId="asset-ui" onBack={vi.fn()} />);
      expect(screen.getByRole('link', { name: 'Sign in to message' }).getAttribute('href')).toBe('/?v=login');
      cleanup();
      fixture.session = { accountId: 'seller-ui' };
      render(<AssetDetailsView lang="EN" assetId="asset-ui" onBack={vi.fn()} />);
      expect(screen.queryByRole('button', { name: 'Message seller' })).toBeNull();
    } finally { fixture.session = session; }
  });
});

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
