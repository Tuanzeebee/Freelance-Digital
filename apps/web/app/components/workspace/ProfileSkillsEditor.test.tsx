import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { api, ApiError } from '../../../lib/api';
import ProfileSkillsEditor, { MAX_SKILLS } from './ProfileSkillsEditor';

const s = vi.hoisted(() => ({ seller: true }));
vi.mock('../../../lib/api', async original => ({ ...await original<typeof import('../../../lib/api')>(), api: vi.fn() }));
vi.mock('../../../lib/session', () => ({ useSession: () => ({ accountId: 'self', roles: ['FREELANCER'] }), canSell: () => s.seller }));

const catalog = [
  { id: 'react', name: 'React', category: 'frontend' },
  { id: 'vue', name: 'Vue.js', category: 'frontend' },
  { id: 'solidity', name: 'Solidity', category: 'blockchain' },
  { id: 'figma', name: 'Figma', category: 'design' },
  { id: 'rust', name: 'Rust', category: 'systems' },
];
let mySkills: { skill_id: string; name: string; level?: string; years?: number; status?: string }[] = [];

function mount(onSaved = vi.fn()) {
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ProfileSkillsEditor lang="EN" onSaved={onSaved} /></QueryClientProvider>);
  return onSaved;
}
const chip = (name: string) => screen.getByRole('button', { name });
const putBody = () => vi.mocked(api).mock.calls.find(([, opts]) => opts?.method === 'PUT')?.[1]?.body;

beforeEach(() => {
  s.seller = true;
  mySkills = [{ skill_id: 'solidity', name: 'Solidity', level: 'expert', years: 4 }];
  vi.mocked(api).mockImplementation(async (path, opts) => {
    if (path === '/skills') return catalog;
    if (opts?.method === 'PUT') return { skills: [] };
    return { id: 'self', username: 'self', skills: mySkills };
  });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('ProfileSkillsEditor', () => {
  it('groups the catalog by category, filters by category and search, and shows the saved pick', async () => {
    mount();
    await screen.findByRole('button', { name: 'React' });
    expect(screen.getByRole('heading', { name: 'Frontend' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Systems' })).toBeTruthy(); // a category the labels do not know yet
    expect(chip('Solidity').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText(`1/${MAX_SKILLS} selected`)).toBeTruthy();

    fireEvent.click(within(screen.getByRole('group', { name: 'Filter by category' })).getByRole('button', { name: 'Design' }));
    expect(screen.queryByRole('button', { name: 'React' })).toBeNull();
    expect(chip('Figma')).toBeTruthy();

    fireEvent.click(within(screen.getByRole('group', { name: 'Filter by category' })).getByRole('button', { name: 'All' }));
    fireEvent.change(screen.getByLabelText('Search skills'), { target: { value: 'vu' } });
    expect(chip('Vue.js')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'React' })).toBeNull();
    fireEvent.change(screen.getByLabelText('Search skills'), { target: { value: 'zzz' } });
    expect(screen.getByText(/"zzz" isn't in the list yet/)).toBeTruthy(); // ADR-049: offered as a new skill
  });

  it('saves each skill with its level and years, then reports success', async () => {
    const onSaved = mount();
    await screen.findByRole('button', { name: 'React' });
    expect((screen.getByRole('button', { name: 'Save skills' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(chip('React'));
    fireEvent.change(screen.getByLabelText('React: level'), { target: { value: 'intermediate' } });
    fireEvent.change(screen.getByLabelText('React: years of experience'), { target: { value: '7' } });
    expect(screen.getByText('You have unsaved changes.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save skills' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith('Skills saved successfully!'));
    expect(putBody()).toEqual({ skills: [
      { skill_id: 'solidity', level: 'expert', years: 4 },
      { skill_id: 'react', level: 'intermediate', years: 7 },
    ] });
  });

  it('discards unsaved changes back to the saved skills', async () => {
    mount();
    await screen.findByRole('button', { name: 'React' });
    fireEvent.click(chip('React'));
    fireEvent.click(screen.getByRole('button', { name: 'Remove Solidity' }));
    expect(chip('Solidity').getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
    expect(chip('Solidity').getAttribute('aria-pressed')).toBe('true');
    expect(chip('React').getAttribute('aria-pressed')).toBe('false');
    expect(screen.queryByText('You have unsaved changes.')).toBeNull();
  });

  it('keeps the draft and shows the error when saving fails, without a success toast', async () => {
    vi.mocked(api).mockImplementation(async (path, opts) => {
      if (path === '/skills') return catalog;
      if (opts?.method === 'PUT') throw new ApiError(400, 'VALIDATION_ERROR', 'Too many skills');
      return { id: 'self', username: 'self', skills: mySkills };
    });
    const onSaved = mount();
    await screen.findByRole('button', { name: 'React' });
    fireEvent.click(chip('React'));
    fireEvent.click(screen.getByRole('button', { name: 'Save skills' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Too many skills');
    expect(chip('React').getAttribute('aria-pressed')).toBe('true');
    expect(onSaved).not.toHaveBeenCalled();
  });

  it(`locks the other skills at ${MAX_SKILLS}`, async () => {
    mySkills = Array.from({ length: MAX_SKILLS - 1 }, (_, i) => ({ skill_id: `old-${i}`, name: `Old ${i}` }));
    mount();
    await screen.findByRole('button', { name: 'React' });
    fireEvent.click(chip('React'));
    expect(screen.getByText(`${MAX_SKILLS}/${MAX_SKILLS} selected`)).toBeTruthy();
    expect((chip('Vue.js') as HTMLButtonElement).disabled).toBe(true);
    expect((chip('React') as HTMLButtonElement).disabled).toBe(false); // a picked one can still be removed
    expect(screen.getByText(/maximum of 20 skills/)).toBeTruthy();
  });

  it('is read-only for an account without the Freelancer role', async () => {
    s.seller = false;
    mount();
    await screen.findByRole('button', { name: 'React' });
    expect((chip('React') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByRole('button', { name: 'Save skills' })).toBeNull();
    expect((screen.getByLabelText('Solidity: level') as HTMLSelectElement).disabled).toBe(true);
    expect((screen.getByLabelText('Solidity: years of experience') as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByText(/apply to the Freelancer role/)).toBeTruthy();
  });

  it('TestSkillLevel_IsASelectWithThreeLevels', async () => {
    mount();
    await screen.findByRole('button', { name: 'React' });
    fireEvent.click(chip('React'));
    const level = screen.getByLabelText('React: level') as HTMLSelectElement;
    expect(level.tagName).toBe('SELECT');
    expect([...level.options].map(o => o.textContent)).toEqual(['Beginner', 'Intermediate', 'Expert']);
    expect(level.value).toBe('beginner');
  });

  it('TestSkillSliders_YearsAtMax_Shows20Plus', async () => {
    mount();
    await screen.findByRole('button', { name: 'React' });
    fireEvent.click(chip('React'));
    const years = screen.getByLabelText('React: years of experience') as HTMLInputElement;
    expect(years.max).toBe('20');
    fireEvent.change(years, { target: { value: '20' } });
    expect(years.getAttribute('aria-valuetext')).toBe('20+ yrs');
    expect(screen.getAllByText('20+ yrs').length).toBeGreaterThan(0);
  });

  it('TestSkillSliders_OldYearsAbove20_KeptOnSave', async () => {
    mySkills = [{ skill_id: 'solidity', name: 'Solidity', level: 'expert', years: 35 }];
    const onSaved = mount();
    await screen.findByRole('button', { name: 'React' });
    expect(screen.getAllByText('20+ yrs').length).toBeGreaterThan(0);
    fireEvent.change(screen.getByLabelText('Solidity: level'), { target: { value: 'intermediate' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save skills' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(putBody()).toEqual({ skills: [{ skill_id: 'solidity', level: 'intermediate', years: 35 }] });
  });

  it('TestSkillsEditor_Compact_HidesTheIntro', async () => {
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ProfileSkillsEditor lang="EN" compact /></QueryClientProvider>);
    await screen.findByRole('button', { name: 'React' });
    expect(screen.queryByText(/AI Matching uses skill/)).toBeNull();
  });
});

describe('ProfileSkillsEditor new skill (ADR-049)', () => {
  const search = (text: string) => fireEvent.change(screen.getByLabelText('Search skills'), { target: { value: text } });
  const addButton = (name: string) => screen.queryByRole('button', { name: `Add "${name}" to my profile` });
  const proposeWith = (reply: () => Promise<unknown>) => {
    const base = vi.mocked(api).getMockImplementation()!;
    vi.mocked(api).mockImplementation(async (path, opts) => (path === '/profiles/me/skills/proposals' ? reply() : base(path, opts)));
  };
  const postBody = () => vi.mocked(api).mock.calls.find(([path]) => path === '/profiles/me/skills/proposals')?.[1]?.body;

  it('TestSkillProposal_NoMatch_ShowsAddButton', async () => {
    mount();
    await screen.findByRole('button', { name: 'React' });
    search('Tailwind CSS');
    expect(addButton('Tailwind CSS')).toBeTruthy();
    // Nothing in the catalog matches: one line says the skill can be added, not a dead end.
    expect(screen.getByText(/isn't in the list yet\. You can add it to your profile/)).toBeTruthy();
    expect(screen.queryByText('No matching skills.')).toBeNull();
  });

  it('TestSkillProposal_PartialMatch_OffersToAddTheExactName', async () => {
    mount();
    await screen.findByRole('button', { name: 'React' });
    search('Reac');
    expect(screen.getByRole('button', { name: 'React' })).toBeTruthy();
    expect(screen.getByText(/Not the skill you need\?/)).toBeTruthy();
    expect(addButton('Reac')).toBeTruthy();
  });

  it('TestSkillProposal_ExactMatchIgnoringCase_NoAddButton', async () => {
    mount();
    await screen.findByRole('button', { name: 'React' });
    search('  figma ');
    expect(screen.queryByRole('button', { name: /to my profile/ })).toBeNull();
    search('a');
    expect(screen.queryByRole('button', { name: /to my profile/ })).toBeNull(); // too short to propose
  });

  it('TestSkillProposal_Add_PicksWithPendingBadge', async () => {
    proposeWith(async () => ({ id: 'tw', name: 'Tailwind CSS', category: 'frontend', status: 'pending' }));
    const onSaved = mount();
    await screen.findByRole('button', { name: 'React' });
    search('Tailwind CSS');
    fireEvent.click(addButton('Tailwind CSS')!);
    fireEvent.change(screen.getByLabelText('Category of the new skill'), { target: { value: 'frontend' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await screen.findByText('Pending review');
    expect(postBody()).toEqual({ name: 'Tailwind CSS', category: 'frontend' });
    const selected = screen.getByText('Tailwind CSS', { selector: 'span' }).closest('li')!;
    expect(within(selected).getByText('Pending review')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save skills' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(putBody()).toEqual({ skills: [{ skill_id: 'solidity', level: 'expert', years: 4 }, { skill_id: 'tw', level: 'beginner', years: 0 }] });
  });

  it('TestSkillProposal_NoFittingCategory_DefaultsToOther', async () => {
    proposeWith(async () => ({ id: 'tax', name: 'Tax accounting', category: 'other', status: 'pending' }));
    mount();
    await screen.findByRole('button', { name: 'React' });
    search('Tax accounting');
    fireEvent.click(addButton('Tax accounting')!);
    const select = screen.getByLabelText('Category of the new skill') as HTMLSelectElement;
    expect(select.value).toBe('other');
    expect([...select.options].at(-1)?.textContent).toBe('Other');
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await screen.findByText('Pending review');
    expect(postBody()).toEqual({ name: 'Tax accounting', category: 'other' });
  });

  it('TestSkillProposal_ServerReturnsApproved_NoBadge', async () => {
    proposeWith(async () => ({ id: 'react', name: 'React', category: 'frontend', status: 'approved' }));
    mount();
    await screen.findByRole('button', { name: 'React' });
    search('React.js');
    fireEvent.click(addButton('React.js')!);
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'React' }).getAttribute('aria-pressed')).toBe('true'));
    expect(screen.queryByText('Pending review')).toBeNull();
  });

  it('TestSkillProposal_Limit_ShowsMessageKeepsQuery', async () => {
    proposeWith(async () => { throw new ApiError(429, 'SKILL_PROPOSAL_LIMIT', 'limit'); });
    mount();
    await screen.findByRole('button', { name: 'React' });
    search('Tailwind CSS');
    fireEvent.click(addButton('Tailwind CSS')!);
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect((await screen.findByRole('alert')).textContent).toContain('5 skills under review');
    expect((screen.getByLabelText('Search skills') as HTMLInputElement).value).toBe('Tailwind CSS');
  });

  it('TestSkillsEditor_SavedPending_ShowsBadge', async () => {
    mySkills = [{ skill_id: 'tw', name: 'Tailwind CSS', level: 'beginner', years: 1, status: 'pending' }];
    mount();
    expect(await screen.findByText('Pending review')).toBeTruthy();
  });

  it('TestSkillProposal_ReadOnly_NoAddButton', async () => {
    s.seller = false;
    mount();
    await screen.findByRole('button', { name: 'React' });
    search('Tailwind CSS');
    expect(addButton('Tailwind CSS')).toBeNull();
    expect(screen.getByText('No matching skills.')).toBeTruthy();
  });
});
