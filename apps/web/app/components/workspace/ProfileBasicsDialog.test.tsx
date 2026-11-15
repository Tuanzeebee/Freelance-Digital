import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render as rtlRender, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { ApiError } from '../../../lib/api';
import ProfileBasicsDialog from './ProfileBasicsDialog';

const m = vi.hoisted(() => ({
  profile: { data: undefined as unknown },
  update: vi.fn(),
  sync: vi.fn(),
}));
vi.mock('../../../lib/profile', () => ({ useMyProfile: () => m.profile, updateMyProfile: m.update, MY_PROFILE_KEY: ['profiles', 'me'] }));
vi.mock('../../../lib/session', async (orig) => ({ ...(await orig<typeof import('../../../lib/session')>()), syncSessionProfile: m.sync }));
vi.mock('./ProfileSkillsEditor', () => ({ default: (p: { compact?: boolean }) => <div data-testid="skills-editor" data-compact={String(!!p.compact)} /> }));

const pickHeadline = (search: string, option: RegExp) => {
  const box = screen.getByRole('combobox', { name: /Tiêu đề hồ sơ/ });
  fireEvent.focus(box);
  fireEvent.change(box, { target: { value: search } });
  fireEvent.click(screen.getByRole('option', { name: option }));
};

function render(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return rtlRender(ui, { wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> });
}

beforeEach(() => {
  m.profile = { data: { id: 'self', username: 'minh', display_name: 'Minh Anh' } };
  m.update.mockReset().mockResolvedValue({ id: 'self', username: 'minh', display_name: 'Minh A.' });
  m.sync.mockReset();
});
afterEach(cleanup);

describe('ProfileBasicsDialog onboarding', () => {
  const view = (onClose = vi.fn(), onDone = vi.fn(), skills = true) =>
    <ProfileBasicsDialog lang="VN" mode="onboarding" fields={{ name: true, headline: true, skills }} onClose={onClose} onDone={onDone} />;

  it('TestBasics_Onboarding_PrefillsNameAndSavesBoth', async () => {
    const onDone = vi.fn();
    render(view(vi.fn(), onDone));
    expect(screen.getByRole('dialog', { name: 'Hoàn thiện hồ sơ cơ bản' })).toBeTruthy();
    const name = screen.getByLabelText('Tên hiển thị') as HTMLInputElement;
    expect(name.value).toBe('Minh Anh');
    fireEvent.change(name, { target: { value: ' Minh A. ' } });
    pickHeadline('ui/ux', /UI\/UX Designer/);
    fireEvent.click(screen.getByRole('button', { name: 'Lưu hồ sơ' }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(m.update).toHaveBeenCalledWith({ display_name: 'Minh A.', headline: 'UI/UX Designer' });
    expect(m.sync).toHaveBeenCalledWith('self', expect.objectContaining({ display_name: 'Minh A.' }));
  });

  it('TestBasics_Onboarding_LaterCloses', () => {
    const onClose = vi.fn();
    render(view(onClose));
    fireEvent.click(screen.getByRole('button', { name: 'Để sau' }));
    expect(onClose).toHaveBeenCalled();
    expect(m.update).not.toHaveBeenCalled();
  });

  it('TestBasics_Escape_Closes', () => {
    const onClose = vi.fn();
    render(view(onClose));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });

  it('TestBasics_ClientHasNoSkills', () => {
    render(view(vi.fn(), vi.fn(), false));
    expect(screen.queryByTestId('skills-editor')).toBeNull();
  });

  it('TestBasics_FreelancerGetsCompactSkills', () => {
    render(view());
    expect(screen.getByTestId('skills-editor').dataset.compact).toBe('true');
  });

  it('TestBasics_EmptyFields_SaveDisabled', () => {
    m.profile = { data: { id: 'self', username: 'minh' } };
    render(view());
    expect((screen.getByRole('button', { name: 'Lưu hồ sơ' }) as HTMLButtonElement).disabled).toBe(true);
    pickHeadline('khac', /^Khác...$/);
    fireEvent.change(screen.getByLabelText('Tiêu đề khác'), { target: { value: '   ' } });
    expect((screen.getByRole('button', { name: 'Lưu hồ sơ' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('TestBasics_SaveFails_ShowsErrorKeepsInput', async () => {
    m.update.mockRejectedValue(new ApiError(400, 'VALIDATION', 'bad'));
    const onDone = vi.fn();
    render(view(vi.fn(), onDone));
    pickHeadline('ui/ux', /UI\/UX Designer/);
    fireEvent.click(screen.getByRole('button', { name: 'Lưu hồ sơ' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect((screen.getByRole('combobox', { name: /Tiêu đề hồ sơ/ }) as HTMLInputElement).value).toBe('UI/UX Designer');
    expect(onDone).not.toHaveBeenCalled();
  });
});

describe('ProfileBasicsDialog apply', () => {
  it('TestBasics_Apply_SkillsOnly_NoSaveButton', () => {
    const onClose = vi.fn();
    render(<ProfileBasicsDialog lang="VN" mode="apply" fields={{ headline: false, skills: true }} onClose={onClose} />);
    expect(screen.getByRole('dialog', { name: 'Bổ sung hồ sơ để ứng tuyển' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Lưu và tiếp tục' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Quay lại job' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('TestBasics_EscapeOnOpenHeadlineList_ClosesOnlyTheList', () => {
    const onClose = vi.fn();
    render(<ProfileBasicsDialog lang="VN" mode="apply" fields={{ headline: true, skills: false }} onClose={onClose} />);
    const box = screen.getByRole('combobox', { name: /Tiêu đề hồ sơ/ });
    fireEvent.focus(box);
    expect(screen.getByRole('listbox')).toBeTruthy();
    fireEvent.keyDown(box, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(box, { key: 'Escape' }); // a second Escape closes the dialog
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('TestBasics_Apply_SavesHeadlineOnly', async () => {
    render(<ProfileBasicsDialog lang="VN" mode="apply" fields={{ headline: true, skills: false }} onClose={vi.fn()} />);
    expect(screen.queryByLabelText('Tên hiển thị')).toBeNull();
    pickHeadline('khac', /^Khác...$/);
    fireEvent.change(screen.getByLabelText('Tiêu đề khác'), { target: { value: ' Kiến trúc sư phần mềm ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu và tiếp tục' }));
    await waitFor(() => expect(m.update).toHaveBeenCalledWith({ headline: 'Kiến trúc sư phần mềm' }));
  });
});
