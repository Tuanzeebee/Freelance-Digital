import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { api, ApiError } from '../../../lib/api';
import type { SkillProposal } from '../../../lib/skillProposals';
import SkillProposalsView from './SkillProposalsView';

const m = vi.hoisted(() => ({ queue: [] as SkillProposal[], review: vi.fn(), list: vi.fn() }));
vi.mock('../../../lib/skillProposals', async (orig) => ({ ...(await orig<typeof import('../../../lib/skillProposals')>()), skillProposals: () => m.list(), reviewSkill: (id: string, b: unknown) => m.review(id, b) }));
vi.mock('../../../lib/api', async (orig) => ({ ...(await orig<typeof import('../../../lib/api')>()), api: vi.fn() }));

const row = (over: Partial<SkillProposal> = {}): SkillProposal => ({
  id: 'p1', name: 'Tailwnd CSS', slug: 'tailwndcss', category: 'frontend', status: 'pending',
  proposed_by: 'u1', proposed_at: '2026-11-16T03:00:00Z', proposer_username: 'minh', used_by: 3, ...over,
});

function mount() {
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><SkillProposalsView lang="VN" /></QueryClientProvider>);
}
const card = async (name: string) => (await screen.findByText(name)).closest('li') as HTMLElement;

beforeEach(() => {
  m.queue = [row()];
  m.list.mockReset().mockImplementation(async () => m.queue);
  m.review.mockReset().mockResolvedValue({});
  vi.mocked(api).mockImplementation(async (path) => (path === '/skills' ? [
    { id: 'react', name: 'React', category: 'frontend' },
    { id: 'tw', name: 'Tailwind CSS', category: 'frontend' },
    { id: 'figma', name: 'Figma', category: 'design' },
  ] : undefined));
});
afterEach(cleanup);

describe('SkillProposalsView', () => {
  it('TestSkillProposals_ListsPending', async () => {
    mount();
    const li = await card('Tailwnd CSS');
    expect(within(li).getByText(/@minh/)).toBeTruthy();
    expect(within(li).getByText(/3 hồ sơ/)).toBeTruthy();
    expect(within(li).getByText('Frontend')).toBeTruthy();
  });

  it('TestSkillProposals_ApproveWithRename_SendsBody', async () => {
    mount();
    const li = await card('Tailwnd CSS');
    fireEvent.click(within(li).getByRole('button', { name: 'Duyệt' }));
    fireEvent.change(within(li).getByLabelText('Tên kỹ năng'), { target: { value: 'Tailwind' } });
    fireEvent.change(within(li).getByLabelText('Nhóm'), { target: { value: 'design' } });
    m.queue = [];
    fireEvent.click(within(li).getByRole('button', { name: 'Xác nhận duyệt' }));
    await waitFor(() => expect(m.review).toHaveBeenCalledWith('p1', { action: 'approve', name: 'Tailwind', category: 'design' }));
    expect(await screen.findByRole('status')).toBeTruthy();
    expect(await screen.findByText('Không có kỹ năng nào đang chờ duyệt.')).toBeTruthy();
  });

  it('TestSkillProposals_ApproveUnchanged_SendsActionOnly', async () => {
    mount();
    const li = await card('Tailwnd CSS');
    fireEvent.click(within(li).getByRole('button', { name: 'Duyệt' }));
    fireEvent.click(within(li).getByRole('button', { name: 'Xác nhận duyệt' }));
    await waitFor(() => expect(m.review).toHaveBeenCalledWith('p1', { action: 'approve' }));
  });

  it('TestSkillProposals_MergePicksTarget_SendsMergeInto', async () => {
    mount();
    const li = await card('Tailwnd CSS');
    fireEvent.click(within(li).getByRole('button', { name: 'Gộp vào…' }));
    const box = within(li).getByRole('combobox', { name: 'Kỹ năng đích' });
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: 'tailwind' } });
    fireEvent.click(screen.getByRole('option', { name: /Tailwind CSS/ }));
    fireEvent.click(within(li).getByRole('button', { name: 'Gộp' }));
    await waitFor(() => expect(m.review).toHaveBeenCalledWith('p1', { action: 'merge', merge_into: 'tw' }));
  });

  it('TestSkillProposals_RejectNeedsConfirm', async () => {
    mount();
    const li = await card('Tailwnd CSS');
    fireEvent.click(within(li).getByRole('button', { name: 'Từ chối' }));
    expect(m.review).not.toHaveBeenCalled();
    expect(within(li).getByText(/gỡ khỏi 3 hồ sơ/)).toBeTruthy();
    fireEvent.click(within(li).getByRole('button', { name: 'Xác nhận từ chối' }));
    await waitFor(() => expect(m.review).toHaveBeenCalledWith('p1', { action: 'reject' }));
  });

  it('TestSkillProposals_ReviewFails_ShowsErrorInRow', async () => {
    m.review.mockRejectedValue(new ApiError(409, 'SKILL_NOT_PENDING', 'x'));
    mount();
    const li = await card('Tailwnd CSS');
    fireEvent.click(within(li).getByRole('button', { name: 'Từ chối' }));
    fireEvent.click(within(li).getByRole('button', { name: 'Xác nhận từ chối' }));
    expect((await within(li).findByRole('alert')).textContent).toContain('đã được duyệt');
  });

  it('TestSkillProposals_Empty', async () => {
    m.queue = [];
    mount();
    expect(await screen.findByText('Không có kỹ năng nào đang chờ duyệt.')).toBeTruthy();
  });

  it('TestSkillProposals_LoadError_Retry', async () => {
    m.list.mockRejectedValueOnce(new ApiError(500, 'INTERNAL', 'x'));
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Thử lại' }));
    expect(await card('Tailwnd CSS')).toBeTruthy();
  });
});
