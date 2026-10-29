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
let mySkills: { skill_id: string; name: string; level?: string; years?: number }[] = [];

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
    expect(screen.getByText('No matching skills.')).toBeTruthy();
  });

  it('saves each skill with its level and years, then reports success', async () => {
    const onSaved = mount();
    await screen.findByRole('button', { name: 'React' });
    expect((screen.getByRole('button', { name: 'Save skills' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(chip('React'));
    fireEvent.change(screen.getByLabelText('React: level'), { target: { value: 'intermediate' } });
    fireEvent.change(screen.getByLabelText('React: years of experience'), { target: { value: '99' } });
    expect(screen.getByText('You have unsaved changes.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save skills' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith('Skills saved successfully!'));
    expect(putBody()).toEqual({ skills: [
      { skill_id: 'solidity', level: 'expert', years: 4 },
      { skill_id: 'react', level: 'intermediate', years: 50 }, // clamped to the server's 0-50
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
    expect(screen.getByText(/apply to the Freelancer role/)).toBeTruthy();
  });
});
