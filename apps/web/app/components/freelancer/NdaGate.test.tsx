import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { ApiError } from '../../../lib/api';
import { NDA_DISCLAIMER, type Job, type JobView } from '../../../lib/jobs';
import NdaGate from './NdaGate';

const HASH = 'ab'.repeat(32);
const TEXT = 'ĐIỀU 1. Bên nhận cam kết giữ bí mật.\nĐiều 2. Mức phạt 5.000.000 ₫.';

const m = vi.hoisted(() => ({
  accept: vi.fn(),
  refetch: vi.fn(),
  nda: {} as { data: unknown; isFetching: boolean; error: unknown; refetch: () => void },
  // what useJobNda returns for an older version (?version=K), and the versions asked for
  versions: {} as Record<number, { data: unknown; isFetching: boolean; error: unknown; refetch: () => void }>,
  asked: [] as number[],
}));

vi.mock('../../../lib/jobs', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../../lib/jobs')>();
  return {
    ...real,
    useJobNda: (_id: string, _enabled: boolean, version = 0) => {
      m.asked.push(version);
      return m.versions[version] ?? m.nda;
    },
    useJobMutations: () => ({ acceptNda: { mutateAsync: m.accept, isPending: false } }),
  };
});

const view: JobView = {
  applicants_count: 0,
  access: 'summary',
  attachments: [],
  job: {
    id: 'j1', client_id: '', visibility: 'nda', summary: 'Ứng dụng đặt lịch cho phòng khám', nda_penalty_vnd: 5_000_000, nda_extra_terms: '',
    nda_template: 'nda-v1', nda_mode: '', nda_articles: null, nda_file_id: null, nda_version: 1, status: 'open', title: 'Ứng dụng đặt lịch', category: 'programming', project_type: 'one_time', level: 'beginner',
    skills: ['React'], description: '', deliverables: [], target_audience: '', figma_url: '', budget_type: 'range', budget_min_vnd: 1_000_000,
    budget_max_vnd: 2_000_000, duration_days: 10, deadline: '2030-01-31', close_reason: '', published_at: '2026-10-01T03:00:00Z',
    closed_at: null, created_at: '2026-10-01T03:00:00Z', updated_at: '2026-10-01T03:00:00Z',
  } as Job,
};

// GET /jobs/:id/nda as the server sends it (ADR-014 shape); nda-v1 has no articles.
const terms = (over: Record<string, unknown> = {}) => ({
  version: 1, current: true, mode: 'template', template: 'nda-v1', text: TEXT, articles: [], file: null, penalty_vnd: 5_000_000,
  nda_hash: HASH, confirmed_at: '2026-10-01T03:00:00Z', accepted: false, signed_versions: [], ...over,
});

const openDialog = () => fireEvent.click(screen.getByRole('button', { name: 'Đọc và ký NDA' }));
const agree = () => screen.getByLabelText('Tôi đã đọc và đồng ý NDA này') as HTMLInputElement;
const signButton = () => screen.getByRole('button', { name: 'Ký NDA' }) as HTMLButtonElement;

describe('NdaGate', () => {
  beforeEach(() => {
    m.accept.mockReset().mockResolvedValue({});
    m.refetch.mockReset();
    m.nda = { data: terms(), isFetching: false, error: null, refetch: m.refetch };
    m.versions = {};
    m.asked = [];
  });
  afterEach(cleanup);

  it('says signing does not commit to apply but still binds (spec D3), right above the agree box', () => {
    render(<NdaGate lang="VN" view={view} />);
    openDialog();
    const vn = screen.getByText(
      'Ký NDA không bắt buộc bạn phải ứng tuyển. Dù không ứng tuyển, bạn vẫn phải giữ bí mật những gì đã xem và trả lại hoặc xoá tài liệu đúng thời hạn ghi trong NDA.',
    );
    expect(vn.compareDocumentPosition(agree()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    cleanup();
    render(<NdaGate lang="EN" view={view} />);
    fireEvent.click(screen.getByRole('button', { name: 'Read and sign the NDA' }));
    expect(
      screen.getByText(
        "Signing the NDA does not commit you to apply. Even if you don't, you must keep what you saw confidential and return or delete the materials within the periods the NDA sets.",
      ),
    ).toBeTruthy();
  });

  it('offers the public summary and a button, and keeps the NDA closed until asked', () => {
    render(<NdaGate lang="VN" view={view} />);
    expect(screen.getByRole('heading', { name: 'Ký NDA để xem chi tiết' })).toBeTruthy();
    expect(screen.getByText('Ứng dụng đặt lịch cho phòng khám')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Đọc và ký NDA' })).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('opens a labelled modal with the NDA text, the disclaimer, an unticked box and a disabled sign button', () => {
    render(<NdaGate lang="VN" view={view} />);
    openDialog();
    const dialog = screen.getByRole('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-labelledby')).toBeTruthy();
    expect(dialog.textContent).toContain('ĐIỀU 1. Bên nhận cam kết giữ bí mật.');
    expect(dialog.textContent).toContain(NDA_DISCLAIMER[0]);
    expect(agree().checked).toBe(false);
    expect(signButton().disabled).toBe(true);
  });

  it('does not call acceptNda while the box is unticked', () => {
    render(<NdaGate lang="VN" view={view} />);
    openDialog();
    fireEvent.click(signButton());
    expect(m.accept).not.toHaveBeenCalled();
  });

  it('signs the hash it was shown once the box is ticked, then closes the modal', async () => {
    render(<NdaGate lang="VN" view={view} />);
    openDialog();
    fireEvent.click(agree());
    expect(signButton().disabled).toBe(false);
    fireEvent.click(signButton());
    await waitFor(() => expect(m.accept).toHaveBeenCalledWith({ jobId: 'j1', ndaHash: HASH }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('on 409 NDA_CHANGED refetches the terms, asks to read again and clears the tick', async () => {
    m.accept.mockRejectedValue(new ApiError(409, 'NDA_CHANGED', 'changed'));
    render(<NdaGate lang="VN" view={view} />);
    openDialog();
    fireEvent.click(agree());
    fireEvent.click(signButton());
    expect((await screen.findByRole('alert')).textContent).toContain('NDA vừa thay đổi, vui lòng đọc lại.');
    expect(m.refetch).toHaveBeenCalledTimes(1);
    expect(agree().checked).toBe(false);
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('the former contractor of a reopened job is told why signing does not open it (Đợt 3 G2)', async () => {
    m.accept.mockRejectedValue(new ApiError(409, 'TERMINATED_ON_JOB', 'former'));
    render(<NdaGate lang="VN" view={view} />);
    openDialog();
    fireEvent.click(agree());
    fireEvent.click(signButton());
    expect((await screen.findByRole('alert')).textContent).toContain('Hợp đồng của bạn ở job này đã bị chấm dứt nên bạn không thể ứng tuyển lại.');
  });

  it('hides the text and the sign button while the terms are reloading', () => {
    m.nda = { ...m.nda, isFetching: true };
    render(<NdaGate lang="VN" view={view} />);
    openDialog();
    expect(screen.queryByText(/ĐIỀU 1/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Ký NDA' })).toBeNull();
  });

  it('asks a guest to sign in when the terms come back 401 (no raw error, no sign button)', () => {
    m.nda = { data: undefined, isFetching: false, error: new ApiError(401, 'UNAUTHORIZED', 'missing token'), refetch: m.refetch };
    render(<NdaGate lang="VN" view={view} />);
    openDialog();
    expect(screen.getByRole('alert').textContent).toContain('Đăng nhập để ký NDA');
    expect(screen.queryByRole('button', { name: 'Ký NDA' })).toBeNull();
    expect(screen.getByRole('dialog').textContent).toContain(NDA_DISCLAIMER[0]);
  });

  it('asks to sign in when the session ends between reading and signing', async () => {
    m.accept.mockRejectedValue(new ApiError(401, 'UNAUTHORIZED', 'expired'));
    render(<NdaGate lang="VN" view={view} />);
    openDialog();
    fireEvent.click(agree());
    fireEvent.click(signButton());
    expect((await screen.findByRole('alert')).textContent).toContain('Đăng nhập để ký NDA');
  });

  it('tells a client-only account that only freelancers can sign (FORBIDDEN)', async () => {
    m.accept.mockRejectedValue(new ApiError(403, 'FORBIDDEN', 'forbidden'));
    render(<NdaGate lang="VN" view={view} />);
    openDialog();
    fireEvent.click(agree());
    fireEvent.click(signButton());
    expect((await screen.findByRole('alert')).textContent).toContain('Chỉ tài khoản freelancer ký được NDA.');
    expect(m.refetch).not.toHaveBeenCalled();
  });

  it('closes on Escape and gives focus back to the button that opened it', () => {
    render(<NdaGate lang="VN" view={view} />);
    const trigger = screen.getByRole('button', { name: 'Đọc và ký NDA' });
    fireEvent.click(trigger);
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('speaks English when asked to', () => {
    render(<NdaGate lang="EN" view={view} />);
    expect(screen.getByRole('heading', { name: 'Sign the NDA to see the details' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Read and sign the NDA' }));
    expect(screen.getByRole('dialog').textContent).toContain(NDA_DISCLAIMER[1]);
    expect(screen.getByLabelText('I have read and agree to this NDA')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Sign NDA' })).toBeTruthy();
  });

  // ADR-014 C3: a signature of an older version no longer opens the job; the gate asks to sign again
  it('a signer of an older version is asked to sign again and can reread what they signed (read-only)', () => {
    m.nda = { data: terms({ version: 2, signed_versions: [1] }), isFetching: false, error: null, refetch: m.refetch };
    render(<NdaGate lang="VN" view={view} />);
    expect(screen.getByRole('heading', { name: 'NDA đã có phiên bản mới: cần ký lại' })).toBeTruthy();
    expect(screen.getByText(/Bạn đã ký phiên bản 1/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Đọc và ký phiên bản mới' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Xem lại bản bạn đã ký (phiên bản 1)' }));
    expect(screen.getByRole('dialog', { name: 'NDA phiên bản 1 (bạn đã ký)' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Ký NDA' })).toBeNull();
    expect(screen.queryByLabelText('Tôi đã đọc và đồng ý NDA này')).toBeNull();
  });

  // spec 2026-10-20-dot1 D17
  const article = (title: string, body: string) => ({ title, body, locked: false });
  it('a signer of version 1 compares it with version 2: loads ?version=1 and shows the penalty change in bold', () => {
    m.nda = {
      data: terms({ version: 2, template: 'general-v2', penalty_vnd: 20_000_000, signed_versions: [1], articles: [article('Điều 1', 'Phạt 20.000.000 ₫')] }),
      isFetching: false, error: null, refetch: m.refetch,
    };
    m.versions[1] = {
      data: terms({ version: 1, current: false, template: 'general-v2', penalty_vnd: 10_000_000, articles: [article('Điều 1', 'Phạt 10.000.000 ₫')] }),
      isFetching: false, error: null, refetch: m.refetch,
    };
    render(<NdaGate lang="VN" view={view} />);
    expect(m.asked).not.toContain(1);
    fireEvent.click(screen.getByRole('button', { name: 'So sánh với bản bạn đã ký (phiên bản 1)' }));
    expect(m.asked).toContain(1);
    const penalty = screen.getByText(/^Mức phạt: 10\.000\.000\s₫ → 20\.000\.000\s₫$/);
    expect(penalty.closest('strong')).toBeTruthy();
    expect(screen.getByText('Phạt 10.000.000 ₫')).toBeTruthy();
    expect(screen.getByText('Phạt 20.000.000 ₫')).toBeTruthy();
  });

  it('an older version without articles (nda-v1) cannot be compared article by article', () => {
    m.nda = { data: terms({ version: 2, signed_versions: [1], articles: [article('Điều 1', 'x')] }), isFetching: false, error: null, refetch: m.refetch };
    m.versions[1] = { data: terms({ version: 1, current: false }), isFetching: false, error: null, refetch: m.refetch };
    render(<NdaGate lang="VN" view={view} />);
    fireEvent.click(screen.getByRole('button', { name: 'So sánh với bản bạn đã ký (phiên bản 1)' }));
    expect(screen.getByText('Không so sánh từng điều được; hãy đọc lại toàn bộ')).toBeTruthy();
  });

  it('nobody who never signed gets a compare button', () => {
    render(<NdaGate lang="VN" view={view} />);
    expect(screen.queryByRole('button', { name: /So sánh/ })).toBeNull();
  });
});
