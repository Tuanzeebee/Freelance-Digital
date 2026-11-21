import React, { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { onlineManager } from '@tanstack/react-query';

import { ApiError } from '@/lib/api';
import AiOptimizeButton, { aiProgress } from './AiConfirmDialog';
import { catalog, renderWithQuery } from './test-utils';

const h = vi.hoisted(() => ({ api: vi.fn(), generate: vi.fn(), generation: vi.fn(), open: vi.fn() }));
vi.mock('@/lib/api', async (o) => ({ ...(await o<typeof import('@/lib/api')>()), api: h.api }));
vi.mock('@/lib/session', () => ({ useSession: () => ({ accountId: 'a1' }) }));
vi.mock('@/lib/nav', () => ({ requestOpen: h.open }));

function Field({ initial }: { initial: string }) {
  const [v, setV] = useState(initial);
  return (
    <>
      <textarea aria-label="desc" value={v} onChange={(e) => setV(e.target.value)} />
      <AiOptimizeButton lang="VN" action="asset_description_optimize" text={v} onApply={setV} />
    </>
  );
}

beforeEach(() => {
  h.generate.mockResolvedValue({ generation_id: 'g1', status: 'pending', cost: 15 });
  h.generation.mockResolvedValue({ id: 'g1', status: 'succeeded', cost: 15, output: 'Bản mô tả đã tối ưu' });
  h.api.mockImplementation(async (path: string, opts?: unknown) => {
    if (path === '/billing/plans') return catalog;
    if (path.startsWith('/billing/ai/quote')) {
      const chars = Number(new URLSearchParams(path.split('?')[1]).get('chars'));
      return { cost: chars > 1000 ? 15 : 10, balance: 210 };
    }
    if (path === '/billing/ai/generations') return h.generate(opts);
    if (path === '/billing/ai/generations/g1') return h.generation();
    throw new Error(`unexpected ${path}`);
  });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const long = 'ệ'.repeat(1240);

describe('AiOptimizeButton', () => {
  it('never runs by itself and Cancel calls nothing', async () => {
    renderWithQuery(<Field initial={long} />);
    const btn = await screen.findByRole('button', { name: 'Tối ưu bằng AI, 15 Credit' });
    expect(h.generate).not.toHaveBeenCalled();
    fireEvent.click(btn);
    const dialog = await screen.findByRole('dialog', { name: 'Tối ưu bằng AI?' });
    within(dialog).getByText('1.240 ký tự');
    await within(dialog).findByText('210 còn 195');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Huỷ' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(h.generate).not.toHaveBeenCalled();
  });

  it('is disabled until there is something to polish', async () => {
    renderWithQuery(<Field initial="" />);
    const btn = (await screen.findByRole('button', { name: 'Tối ưu bằng AI, 10 Credit' })) as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
  });

  it('confirms, waits for the result and fills the field', async () => {
    renderWithQuery(<Field initial={long} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Tối ưu bằng AI, 15 Credit' }));
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByText('210 còn 195');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Dùng 15 Credit' }));
    await waitFor(() => expect((screen.getByLabelText('desc') as HTMLTextAreaElement).value).toBe('Bản mô tả đã tối ưu'));
    const sent = h.generate.mock.calls[0][0] as { body: Record<string, unknown>; headers: Record<string, string> };
    expect(sent.body).toEqual({ action: 'asset_description_optimize', input: long, lang: 'vi', expected_cost: 15 });
    expect(sent.headers['Idempotency-Key']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('reopens with the new price on 409 COST_CHANGED', async () => {
    h.generate.mockRejectedValueOnce(new ApiError(409, 'COST_CHANGED', 'changed', { cost: 15, balance: 210 }));
    renderWithQuery(<Field initial="ngắn" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Tối ưu bằng AI, 10 Credit' }));
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByText('210 còn 200');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Dùng 10 Credit' }));
    await screen.findByText('Số Credit cần dùng vừa thay đổi, hãy xác nhận lại.');
    screen.getByRole('button', { name: 'Dùng 15 Credit' });
  });

  it('points to the plans on 402', async () => {
    h.generate.mockRejectedValueOnce(new ApiError(402, 'INSUFFICIENT_CREDITS', 'short', { cost: 15, balance: 4 }));
    renderWithQuery(<Field initial={long} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Tối ưu bằng AI, 15 Credit' }));
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByText('210 còn 195');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Dùng 15 Credit' }));
    const short = await screen.findByRole('dialog', { name: 'Không đủ AI Credit' });
    fireEvent.click(within(short).getByRole('button', { name: 'Xem gói' }));
    expect(h.open).toHaveBeenCalledWith({ tab: 'billing' });
  });

  it('says the Credits were refunded when the run failed, and Try again reopens the dialog', async () => {
    h.generation.mockResolvedValue({ id: 'g1', status: 'failed', cost: 15, error_code: 'PROVIDER_ERROR' });
    renderWithQuery(<Field initial={long} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Tối ưu bằng AI, 15 Credit' }));
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByText('210 còn 195');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Dùng 15 Credit' }));
    await screen.findByText(/Chưa tối ưu được\. Đã hoàn 15 Credit\./);
    expect((screen.getByLabelText('desc') as HTMLTextAreaElement).value).toBe(long);
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    await screen.findByRole('dialog', { name: 'Tối ưu bằng AI?' });
  });

  it('uses the labels of another action and opens from a ref', async () => {
    const ref = React.createRef<HTMLButtonElement>();
    const labels = { idle: 'Trợ lý AI', running: 'AI đang gợi ý…', title: 'Dùng Trợ lý AI?', failed: (c: number) => `Hoàn ${c}`, note: 'Ghi chú' };
    renderWithQuery(<AiOptimizeButton lang="VN" action="job_suggest_skills" text="{}" onApply={() => {}} labels={labels} buttonRef={ref} />);
    await screen.findByRole('button', { name: 'Trợ lý AI, 15 Credit' });
    ref.current?.click();
    const dialog = await screen.findByRole('dialog', { name: 'Dùng Trợ lý AI?' });
    within(dialog).getByText('Ghi chú');
  });

  it('confirm button disabled while sending', async () => {
    let release: (v: unknown) => void = () => {};
    h.generate.mockImplementationOnce(() => new Promise((r) => { release = r; }));
    renderWithQuery(<Field initial={long} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Tối ưu bằng AI, 15 Credit' }));
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByText('210 còn 195');
    const use = within(dialog).getByRole('button', { name: 'Dùng 15 Credit' }) as HTMLButtonElement;
    fireEvent.click(use);
    await waitFor(() => expect(use.disabled).toBe(true));
    fireEvent.click(use);
    expect(h.generate).toHaveBeenCalledTimes(1);
    release({ generation_id: 'g1', status: 'pending', cost: 15 });
  });

  it('shows a progress bar under the button while the AI runs, gone when it ends', async () => {
    let done: (v: unknown) => void = () => {};
    h.generation.mockImplementation(() => new Promise((r) => { done = r; }));
    renderWithQuery(<Field initial={long} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Tối ưu bằng AI, 15 Credit' }));
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByText('210 còn 195');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Dùng 15 Credit' }));
    const bar = await screen.findByRole('progressbar');
    expect(Number(bar.getAttribute('aria-valuenow'))).toBeLessThan(100);
    screen.getByText(/giữ trang này mở/);
    done({ id: 'g1', status: 'succeeded', cost: 15, output: 'xong' });
    await waitFor(() => expect(screen.queryByRole('progressbar')).toBeNull());
  });
});

describe('aiProgress', () => {
  it('rises fast, slows down and never claims to be done', () => {
    expect(aiProgress(0)).toBe(0);
    expect(aiProgress(5)).toBeGreaterThan(20);
    expect(aiProgress(15)).toBeGreaterThan(aiProgress(5));
    expect(aiProgress(600)).toBeLessThanOrEqual(92);
    expect(aiProgress(-3)).toBe(0);
  });

  describe('a run survives a reload (ADR-059 D9)', () => {
    beforeEach(() => localStorage.clear());
    const Resumable = ({ onApply }: { onApply: (s: string) => void }) => (
      <AiOptimizeButton lang="VN" action="asset_description_optimize" text={long} onApply={onApply} resumeKey="k1" />
    );

    it('TestAiRun_ReloadWhileRunning_ResumesAndApplies', async () => {
      h.generation.mockResolvedValue({ id: 'g1', status: 'pending', cost: 15 });
      const first = renderWithQuery(<Resumable onApply={vi.fn()} />);
      fireEvent.click(await screen.findByRole('button', { name: 'Tối ưu bằng AI, 15 Credit' }));
      fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Dùng 15 Credit' }));
      await screen.findByRole('progressbar');
      expect(JSON.parse(localStorage.getItem('prova.ai.run.a1.k1')!)).toMatchObject({ id: 'g1', cost: 15 });
      first.unmount(); // the reload

      h.generation.mockResolvedValue({ id: 'g1', status: 'succeeded', cost: 15, output: 'Kết quả' });
      const onApply = vi.fn();
      renderWithQuery(<Resumable onApply={onApply} />);
      await screen.findByText(/vẫn đang chạy, kết quả sẽ hiện ở đây/);
      await waitFor(() => expect(onApply).toHaveBeenCalledWith('Kết quả'));
      expect(h.generate).toHaveBeenCalledTimes(1);
      expect(localStorage.getItem('prova.ai.run.a1.k1')).toBeNull();
    });

    it('TestAiRun_ResumedRunFailed_SaysRefunded', async () => {
      localStorage.setItem('prova.ai.run.a1.k1', JSON.stringify({ id: 'g1', cost: 15, at: Date.now() }));
      h.generation.mockResolvedValue({ id: 'g1', status: 'failed', cost: 15 });
      renderWithQuery(<Resumable onApply={vi.fn()} />);
      await screen.findByText(/Đã hoàn 15 Credit/);
      expect(localStorage.getItem('prova.ai.run.a1.k1')).toBeNull();
    });

    it('TestAiRun_OldOrOtherKey_NotResumed', async () => {
      localStorage.setItem('prova.ai.run.a1.k1', JSON.stringify({ id: 'g1', cost: 15, at: Date.now() - 25 * 3600_000 }));
      localStorage.setItem('prova.ai.run.a1.k2', JSON.stringify({ id: 'g1', cost: 15, at: Date.now() }));
      renderWithQuery(<Resumable onApply={vi.fn()} />);
      await screen.findByRole('button', { name: 'Tối ưu bằng AI, 15 Credit' });
      expect(screen.queryByRole('progressbar')).toBeNull();
      expect(h.generation).not.toHaveBeenCalled();
    });

    it('TestAiRun_Offline_ShowsNote', async () => {
      localStorage.setItem('prova.ai.run.a1.k1', JSON.stringify({ id: 'g1', cost: 15, at: Date.now() }));
      onlineManager.setOnline(false);
      try {
        renderWithQuery(<Resumable onApply={vi.fn()} />);
        await screen.findByText(/Mất kết nối. AI vẫn chạy trên máy chủ/);
      } finally {
        onlineManager.setOnline(true);
      }
    });
  });
});
