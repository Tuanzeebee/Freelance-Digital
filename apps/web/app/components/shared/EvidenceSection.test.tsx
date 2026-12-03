import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import { BundleError } from '@/lib/bundleHash';
import type { ReceiptsVerdict } from '@/lib/evidenceVerify';

const fx = vi.hoisted(() => ({ api: vi.fn(), verify: vi.fn(), hash: vi.fn() }));
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), api: fx.api }));
vi.mock('@/lib/evidenceVerify', async (original) => ({ ...(await original<typeof import('@/lib/evidenceVerify')>()), verifyReceipts: fx.verify, importKeys: async () => new Map() }));
vi.mock('@/lib/bundleHash', async (original) => ({ ...(await original<typeof import('@/lib/bundleHash')>()), hashBundle: fx.hash }));

import EvidenceSection from './EvidenceSection';

const ID = '2930e79a-c925-4db9-9e44-d8e7951bf181';
const CONTENT = 'ab'.repeat(32);
const ROOT = 'cd'.repeat(32);
const claims = { subject: { asset_id: ID, version: 1, content_hash: CONTENT, file_root: ROOT } };
const verdict = (v: ReceiptsVerdict['verdict'], state: 'ok' | 'pending' | 'bad' | 'unsupported' = 'ok', extra = {}): ReceiptsVerdict => ({
  verdict: v,
  receipts: [{ id: 'r1', seq: 1, level: 'L1_INTEGRITY', state, claims: state === 'ok' ? claims as never : undefined, tx: `0x${'ab'.repeat(32)}`, explorer: 'https://x', ...extra }],
});

beforeEach(() => {
  fx.api.mockImplementation(async (path: string) => (path.endsWith('receipt-keys') ? { keys: [] } : { receipts: [{}] }));
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const pick = (file: File) => fireEvent.change(screen.getByLabelText(/Chọn tệp .zip/), { target: { files: [file] } });

describe('EvidenceSection', () => {
  it('verified: banner, receipt row with its anchor tx, and no script nag', async () => {
    fx.verify.mockResolvedValue(verdict('verified'));
    render(<EvidenceSection lang="VN" assetId={ID} />);
    expect(await screen.findByText('Biên nhận đã kiểm chứng')).toBeTruthy();
    expect(screen.getByText('Tính nguyên vẹn của gói')).toBeTruthy();
    expect(screen.getByRole('link').getAttribute('href')).toBe('https://x');
    expect(screen.queryByText(/verify_asset\.mjs/)).toBeNull();
    expect(fx.api).toHaveBeenCalledWith(`/assets/${ID}/receipts`);
  });

  it('no Ed25519: no verdict, says why and offers the script', async () => {
    fx.verify.mockResolvedValue(verdict('unsupported', 'unsupported', { reason: 'no_ed25519' }));
    render(<EvidenceSection lang="EN" assetId={ID} />);
    expect(await screen.findByText('This browser cannot check the signatures')).toBeTruthy();
    expect(screen.getByText('This browser cannot check Ed25519 signatures.')).toBeTruthy();
    expect(screen.getAllByText(`node scripts/verify_asset.mjs ${ID} --file bundle.zip`).length).toBe(1);
    expect(screen.queryByText(/Receipts verified/)).toBeNull();
  });

  it('a bad receipt: failed with the reason', async () => {
    fx.verify.mockResolvedValue(verdict('failed', 'bad', { reason: 'bad_signature' }));
    render(<EvidenceSection lang="VN" assetId={ID} />);
    expect(await screen.findByText('Biên nhận không khớp')).toBeTruthy();
    expect(screen.getByText('Chữ ký không khớp: nội dung đã bị sửa.')).toBeTruthy();
  });

  it('no receipts: says so, no file check', async () => {
    fx.verify.mockResolvedValue({ verdict: 'none', receipts: [] });
    render(<EvidenceSection lang="VN" assetId={ID} />);
    expect(await screen.findByText('Chưa có biên nhận ký số cho tài sản này.')).toBeTruthy();
    expect(screen.queryByTestId('file-check')).toBeNull();
  });

  it('API error: shown, not a verdict', async () => {
    fx.api.mockRejectedValue(new Error('down'));
    render(<EvidenceSection lang="VN" assetId={ID} />);
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(fx.verify).not.toHaveBeenCalled();
  });
});

describe('FileCheck (inside EvidenceSection)', () => {
  it('matching bundle', async () => {
    fx.verify.mockResolvedValue(verdict('verified'));
    fx.hash.mockResolvedValue({ contentHash: CONTENT, fileRoot: ROOT, fileCount: 3, sizeBytes: 10 });
    render(<EvidenceSection lang="VN" assetId={ID} />);
    await screen.findByText('Biên nhận đã kiểm chứng');
    pick(new File(['x'], 'a.zip'));
    expect(await screen.findByText('Khớp với biên nhận ký số')).toBeTruthy();
  });

  it('another bundle', async () => {
    fx.verify.mockResolvedValue(verdict('verified'));
    fx.hash.mockResolvedValue({ contentHash: 'ee'.repeat(32), fileRoot: ROOT, fileCount: 3, sizeBytes: 10 });
    render(<EvidenceSection lang="VN" assetId={ID} />);
    await screen.findByText('Biên nhận đã kiểm chứng');
    pick(new File(['x'], 'a.zip'));
    expect(await screen.findByText('Không khớp: đây không phải gói đã được kiểm')).toBeTruthy();
  });

  it('over 200 MB: the script command instead', async () => {
    fx.verify.mockResolvedValue(verdict('verified'));
    fx.hash.mockRejectedValue(new BundleError('too_large', 'big'));
    render(<EvidenceSection lang="EN" assetId={ID} />);
    await screen.findByText('Receipts verified');
    fireEvent.change(screen.getByLabelText(/Choose a .zip file/), { target: { files: [new File(['x'], 'a.zip')] } });
    expect(await screen.findByText(/over 200 MB/)).toBeTruthy();
    expect(screen.getByText(`node scripts/verify_asset.mjs ${ID} --file bundle.zip`)).toBeTruthy();
  });

  it('password-protected bundle: a clear error', async () => {
    fx.verify.mockResolvedValue(verdict('verified'));
    fx.hash.mockRejectedValue(new BundleError('encrypted', 'pw'));
    render(<EvidenceSection lang="EN" assetId={ID} />);
    await screen.findByText('Receipts verified');
    fireEvent.change(screen.getByLabelText(/Choose a .zip file/), { target: { files: [new File(['x'], 'a.zip')] } });
    expect(await screen.findByText(/password-protected/)).toBeTruthy();
  });
});
