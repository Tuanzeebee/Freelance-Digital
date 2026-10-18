import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';

import type { AccessEntry, Attachment, Job, JobView } from '../../../lib/jobs';
import JobAccessLogPanel from './JobAccessLogPanel';

const m = vi.hoisted(() => ({
  log: { data: undefined as unknown, isLoading: false, error: null as unknown, refetch: vi.fn() },
}));

vi.mock('../../../lib/jobs', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../../lib/jobs')>();
  return { ...real, useAccessLog: () => m.log };
});

const job = { id: 'j1', title: 'Brief mật', visibility: 'nda' } as Job;
const attachment = (over: Partial<Attachment>): Attachment => ({
  id: 'att1', job_id: 'j1', filename: 'brief.pdf', size_bytes: 10, mime_type: 'application/pdf', scan_status: 'clean',
  reject_reason: '', scanned_at: null, created_at: '2026-10-01T03:00:00Z', ...over,
});
const view = (attachments: Attachment[] = [attachment({})]): JobView => ({ job, attachments, applicants_count: 0, access: 'full' });
const entry = (over: Partial<AccessEntry>): AccessEntry => ({
  id: 'e1', job_id: 'j1', account_id: 'a1b2c3d4-eeee-4fff-8000-000000000001', attachment_id: null, action: 'view_details',
  at: '2026-10-05T03:04:00Z', ...over,
});
const when = (iso: string) => new Date(iso).toLocaleString('vi-VN', { dateStyle: 'medium', timeStyle: 'short' });

function renderPanel(v: JobView = view(), onClose = vi.fn()) {
  render(<JobAccessLogPanel lang="VN" view={v} onClose={onClose} />);
  return onClose;
}

describe('JobAccessLogPanel', () => {
  beforeEach(() => {
    m.log = { data: { items: [] }, isLoading: false, error: null, refetch: vi.fn() };
  });
  afterEach(cleanup);

  it('lists each entry with the first 8 chars of the account, the action and the vi-VN time, in server order', () => {
    m.log.data = {
      items: [
        entry({ id: 'e2', account_id: 'bbbbbbbb-1111-4222-8333-444444444444', action: 'download', attachment_id: 'att1', at: '2026-10-06T08:00:00Z' }),
        entry({ id: 'e1' }),
      ],
    };
    renderPanel();
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Ai đã xem / tải' })).toBeTruthy();
    const rows = within(dialog).getAllByRole('listitem');
    expect(rows).toHaveLength(2); // newest first, exactly as the API returned them
    expect(within(rows[0]).getByText('bbbbbbbb')).toBeTruthy();
    expect(within(rows[0]).getByText('Tải tệp brief.pdf')).toBeTruthy();
    expect(within(rows[0]).getByText(when('2026-10-06T08:00:00Z'))).toBeTruthy();
    expect(within(rows[1]).getByText('a1b2c3d4')).toBeTruthy();
    expect(within(rows[1]).getByText('Xem chi tiết')).toBeTruthy();
    expect(within(rows[1]).getByText(when('2026-10-05T03:04:00Z'))).toBeTruthy();
    expect(dialog.textContent).not.toContain('a1b2c3d4-eeee'); // only the short id is shown
  });

  it('a download of a file that is no longer attached shows a neutral label', () => {
    m.log.data = { items: [entry({ action: 'download', attachment_id: 'gone' }), entry({ id: 'e2', action: 'download', attachment_id: null })] };
    renderPanel();
    expect(screen.getAllByText('Tải tệp (đã xoá)')).toHaveLength(2);
  });

  it('an empty log says nobody opened the documents yet', () => {
    renderPanel();
    expect(screen.getByText('Chưa ai mở tài liệu của job này.')).toBeTruthy();
  });

  it('says it shows only the latest 50 entries when the server has more (next_cursor), and not otherwise', () => {
    m.log.data = { items: [entry({})] };
    renderPanel();
    expect(screen.queryByText(/Đang hiện 50/)).toBeNull();
    cleanup();

    m.log.data = { items: [entry({})], next_cursor: 'c2' };
    renderPanel();
    expect(screen.getByText('Đang hiện 50 lượt mới nhất.')).toBeTruthy();
    cleanup();

    render(<JobAccessLogPanel lang="EN" view={view()} onClose={vi.fn()} />);
    expect(screen.getByText('Showing the latest 50 entries.')).toBeTruthy();
  });

  it('has no IP column (the server never sends one)', () => {
    m.log.data = { items: [entry({})] };
    renderPanel();
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).queryByRole('columnheader')).toBeNull();
    expect(dialog.textContent).not.toMatch(/\bIP\b/i);
  });

  it('shows loading, then an error with a retry button', () => {
    m.log.isLoading = true;
    renderPanel();
    expect(screen.getByRole('status').textContent).toBe('Đang tải...');
    cleanup();

    m.log = { data: undefined, isLoading: false, error: new Error('boom'), refetch: vi.fn() };
    renderPanel();
    expect(screen.getByRole('alert')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(m.log.refetch).toHaveBeenCalled();
  });

  it('Escape and the close button close it', () => {
    const onClose = renderPanel();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Đóng' }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
