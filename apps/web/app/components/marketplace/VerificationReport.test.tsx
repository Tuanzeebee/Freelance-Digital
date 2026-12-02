import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const api = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), api }));

import type { Check, Verification } from '@/lib/verification';
import VerificationReport from './VerificationReport';

const check = (id: Check['id'], over: Partial<Check> = {}): Check => ({
  id, status: 'not_run', coverage: 'none', checked: {}, skipped: {}, not_checked: [], evidence: 'none',
  does_not_prove: ['originality'], legacy: false, ...over,
});

// A staging listing: 11 files, none of them in a supported language.
const report = (checks: Check[] = [
  check('integrity', { not_checked: ['sealed_file_not_rehashed'] }),
  check('archive', { status: 'passed', coverage: 'full', checked: { files: 11, bytes: 2048 }, evidence: 'status_history', performed_at: '2026-11-13T00:00:00Z', legacy: true, does_not_prove: ['content_completeness'] }),
  check('malware', { status: 'passed', coverage: 'partial', checked: { bytes: 2048 }, tool: { name: 'clamav' }, evidence: 'status_history', not_checked: ['signature_version_not_recorded'], legacy: true, does_not_prove: ['absence_of_backdoors'] }),
  check('catalogue_bundle', { status: 'passed', coverage: 'full', checked: { bundle_hash: 1 }, evidence: 'database_constraint', legacy: true, does_not_prove: ['absence_of_modified_copies'] }),
  check('catalogue_files'),
  check('similarity_reference', { status: 'not_covered', checked: { files: 0, of_files: 11, similar_files: 0 }, skipped: { not_source_ext: 11 }, not_checked: ['prova_catalogue'], evidence: 'detection_report', legacy: true }),
]): Verification => ({
  asset_id: 'a1', content_hash: 'a'.repeat(64), file_count: 11, evidence_status: 'unavailable', checks,
  not_checked: ['build', 'runtime_behaviour', 'dependency_vulnerabilities', 'dependency_licences', 'secrets', 'image_originality', 'document_originality', 'authorship'],
});

const show = (lang: 'VN' | 'EN' = 'EN') => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <VerificationReport lang={lang} assetId="a1" />
  </QueryClientProvider>,
);
const row = async (title: RegExp) => (await screen.findByText(title)).closest('li') as HTMLElement;

describe('VerificationReport', () => {
  beforeEach(() => { api.mockReset(); api.mockResolvedValue(report()); });
  afterEach(cleanup);

  it('reads the real endpoint', async () => {
    show();
    await row(/Code comparison/);
    expect(api.mock.calls[0][0]).toBe('/assets/a1/verification');
  });

  it('shows an uncompared bundle as Not checked, with 0 / 11, and never as passed', async () => {
    show();
    const li = await row(/Code comparison/);
    expect(within(li).getByText('Not checked: nothing to compare')).toBeTruthy();
    expect(within(li).getAllByText(/0 \/ 11 files/).length).toBeGreaterThan(0);
    expect(within(li).queryByText(/^Passed/)).toBeNull();
    expect(li.dataset.tone).toBe('muted');
  });

  it('every check says what was checked, what was not, the evidence and what it does not prove', async () => {
    show();
    await row(/Code comparison/);
    for (const li of screen.getAllByTestId('verification-check')) {
      for (const label of ['Checked', 'Not checked', 'Evidence', 'Does not prove']) {
        const dd = within(li).getByText(label, { selector: 'dt' }).nextElementSibling;
        expect(dd?.textContent?.trim(), `${label} in ${li.textContent}`).toBeTruthy();
      }
    }
    expect(screen.getAllByTestId('verification-check')).toHaveLength(6);
  });

  it('uses green only for passed with full coverage and always writes the status in words', async () => {
    show();
    await row(/Code comparison/);
    const tones = Object.fromEntries(screen.getAllByTestId('verification-check').map((li) => [li.dataset.check, li.dataset.tone]));
    expect(tones).toEqual({ integrity: 'muted', archive: 'good', malware: 'info', catalogue_bundle: 'good', catalogue_files: 'muted', similarity_reference: 'muted' });
    expect(within(await row(/Malware scan/)).getByText('Passed, partly checked')).toBeTruthy();
  });

  it('always shows what Prova never checks', async () => {
    show();
    const block = (await screen.findByText(/Prova does not check/)).closest('div') as HTMLElement;
    for (const label of [/builds/i, /behaves when it runs/i, /vulnerabilities/i, /licences/i, /secrets/i, /images/i, /documents/i, /author/i]) {
      expect(within(block).getByText(label)).toBeTruthy();
    }
  });

  it('has no total score or badge', async () => {
    show();
    await row(/Code comparison/);
    expect(document.body.textContent).not.toMatch(/\d\s*\/\s*[46]\s*(passed|đạt|checks)/i);
    expect(document.body.textContent).not.toMatch(/\bsafe\b|verified/i);
  });

  it('says there is no signed receipt', async () => {
    show();
    expect(await screen.findByText(/No signed receipt/)).toBeTruthy();
  });

  it('a receipt-backed line links to the receipt on /verify; sealed without receipts says pending', async () => {
    api.mockResolvedValue({ ...report([check('integrity', { status: 'passed', coverage: 'full', checked: { files: 11, bytes: 2048 }, evidence: 'rescan', receipt_id: 'r1' })]), evidence_status: 'available' });
    show();
    const link = within(await row(/Stored file integrity/)).getByRole('link', { name: 'Check the receipt yourself' });
    expect(link.getAttribute('href')).toBe('/verify?asset=a1#receipt-r1');
    cleanup();
    api.mockResolvedValue({ ...report(), evidence_status: 'pending' });
    show();
    expect(await screen.findByText(/Signed receipts are being made/)).toBeTruthy();
  });

  it('an empty or malformed report shows Not checked rows, not a pass', async () => {
    api.mockResolvedValue({ asset_id: 'a1' });
    show();
    expect(await screen.findByText(/No check is recorded/)).toBeTruthy();
    expect(screen.queryByText(/^Passed/)).toBeNull();
    cleanup();
    api.mockResolvedValue(report([{ id: 'malware', status: 'passed' } as Check]));
    show();
    const li = await row(/Malware scan/);
    expect(li.dataset.tone).toBe('muted');
    expect(within(li).getByText('Not checked', { selector: 'span' })).toBeTruthy();
  });

  it('offers a retry when the report cannot be loaded, and claims nothing meanwhile', async () => {
    api.mockRejectedValueOnce(new Error('down'));
    show();
    const retry = await screen.findByRole('button', { name: /again|retry/i });
    expect(screen.queryByText(/^Passed/)).toBeNull();
    fireEvent.click(retry);
    expect(await row(/Code comparison/)).toBeTruthy();
  });

  it('speaks Vietnamese', async () => {
    show('VN');
    const li = await row(/Đối chiếu mã nguồn/);
    expect(within(li).getByText('Chưa kiểm: không có gì để so')).toBeTruthy();
    expect(screen.getByText(/Prova không kiểm/)).toBeTruthy();
  });
});
