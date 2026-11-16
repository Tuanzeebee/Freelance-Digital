import { afterEach, describe, expect, it, vi } from 'vitest';

import { api } from './api';
import { proposeSkill, reviewSkill, skillKey, skillProposals } from './skillProposals';

vi.mock('./api', async (orig) => ({ ...(await orig<typeof import('./api')>()), api: vi.fn() }));
afterEach(() => vi.mocked(api).mockReset());

describe('skillKey', () => {
  it('TestSkillKey_FoldsLikeTheServerSlug', () => {
    expect(skillKey('React.js')).toBe('reactjs');
    expect(skillKey(' react  JS ')).toBe('reactjs');
    expect(skillKey('Tiếng Việt')).toBe('tiengviet');
    expect(skillKey('Đồ hoạ 3D')).toBe('dohoa3d');
    expect(skillKey('C#')).toBe('c#');
    expect(skillKey('C++')).toBe('c++');
  });
});

describe('skill proposal calls', () => {
  it('TestProposeSkill_PostsNameAndCategory', async () => {
    vi.mocked(api).mockResolvedValue({ id: 's1', name: 'Tailwind CSS', category: 'frontend', status: 'pending' });
    expect(await proposeSkill('Tailwind CSS', 'frontend')).toEqual({ id: 's1', name: 'Tailwind CSS', category: 'frontend', status: 'pending' });
    expect(api).toHaveBeenCalledWith('/profiles/me/skills/proposals', { method: 'POST', body: { name: 'Tailwind CSS', category: 'frontend' } });
  });

  it('TestSkillProposals_ReadsThePendingList', async () => {
    vi.mocked(api).mockResolvedValue({ pending: null });
    expect(await skillProposals()).toEqual([]);
    expect(api).toHaveBeenCalledWith('/admin/skills/proposals?limit=50');
  });

  it('TestReviewSkill_PostsTheDecision', async () => {
    vi.mocked(api).mockResolvedValue({ id: 's1', status: 'rejected' });
    await reviewSkill('s1', { action: 'merge', merge_into: 's2' });
    expect(api).toHaveBeenCalledWith('/admin/skills/s1/review', { method: 'POST', body: { action: 'merge', merge_into: 's2' } });
  });
});
