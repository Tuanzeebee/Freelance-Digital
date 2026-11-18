import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { nextVisibleStep, pickAutoTour, TOUR_IDS, TOURS, tourForScreen, toursForRole, type TourStep } from './tours';

const steps = (...targets: string[]): TourStep[] =>
  targets.map((target) => ({ target, title: ['t', 't'], body: ['b', 'b'] }));

describe('mobile tours', () => {
  it('TestPickAutoTour_MobileIds_NeverShownOnWeb', () => {
    expect(TOUR_IDS).not.toContain('mobile-home');
    expect(TOUR_IDS).not.toContain('mobile-post-job');
    expect(pickAutoTour({ screen: 'x', role: 'client', seen: ['mobile-home', 'mobile-post-job'] })).toBe('main');
  });
});

describe('tour data', () => {
  it('TestTourIds_MatchUserServiceEntityTourIDs', () => {
    // Same order as services/user-service/internal/entity/tour.go, which adds the mobile tours.
    expect(TOUR_IDS).toEqual(['main', 'manage-jobs', 'post-job', 'post-job-scope', 'post-job-budget',
      'post-job-pricing', 'post-job-review', 'ai-matching', 'job-list', 'my-proposals',
      'contracts', 'messages', 'wallet', 'asset-marketplace', 'asset-upload']);
  });

  it('TestTours_KnownUniqueIdsWithBothLanguages', () => {
    const ids = TOURS.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of TOURS) {
      expect(TOUR_IDS).toContain(t.id);
      expect(t.steps.length).toBeGreaterThan(0);
      for (const s of [t.title, ...t.steps.flatMap((x) => [x.title, x.body])]) {
        expect(s[0].trim()).not.toBe('');
        expect(s[1].trim()).not.toBe('');
      }
    }
  });

  it('TestToursForRole_MainFirst', () => {
    expect(toursForRole('client')[0].id).toBe('main');
    expect(toursForRole('freelancer')[0].id).toBe('main');
  });
});

describe('nextVisibleStep', () => {
  const s = steps('a', 'b', 'c');
  it('skips hidden targets forward', () => expect(nextVisibleStep(s, 0, 1, (t) => t !== 'a')).toBe(1));
  it('walks backward', () => expect(nextVisibleStep(s, 2, -1, (t) => t === 'a')).toBe(0));
  it('is -1 when nothing is visible', () => expect(nextVisibleStep(s, 0, 1, () => false)).toBe(-1));
  it('is -1 out of range', () => {
    expect(nextVisibleStep(s, 3, 1, () => true)).toBe(-1);
    expect(nextVisibleStep(s, -1, -1, () => true)).toBe(-1);
  });
});

describe('pickAutoTour', () => {
  it('offers the main tour first', () => expect(pickAutoTour({ screen: 'contracts', role: 'client', seen: [] })).toBe('main'));
  it('offers nothing on a screen without a tour', () =>
    expect(pickAutoTour({ screen: 'settings', role: 'client', seen: ['main'] })).toBeNull());
  it('a screen without a tour has none', () => expect(tourForScreen('settings', 'client')).toBeUndefined());
});

// DashboardView screen ids (sidebar roleItems/assetItems + post-job, opened from Manage jobs); a renamed screen fails here.
const SIDEBAR_IDS = ['manage-jobs', 'ai-matching', 'contracts', 'messages', 'spending', 'wallet', 'financial-report',
  'escrow', 'transactions', 'disputes', 'billing', 'settings', 'job-recommendations', 'job-list', 'my-proposals',
  'invitations', 'in-progress', 'asset-marketplace', 'asset-orders', 'asset-upload', 'asset-unlist', 'post-job'];

describe('screen tours', () => {
  it('TestTours_EveryScreenIsASidebarScreen_AndBelongsToOneTourPerScope', () => {
    const keys = TOURS.flatMap((t) => t.screens.map((s) => `${s}/${t.scope ?? ''}`));
    for (const t of TOURS) for (const s of t.screens) expect(SIDEBAR_IDS).toContain(s);
    expect(new Set(keys).size).toBe(keys.length);
    // A screen split by wizard step has a scope on every one of its tours.
    for (const t of TOURS.filter((x) => x.scope)) {
      for (const o of TOURS.filter((x) => x.screens.some((s) => t.screens.includes(s)))) expect(o.scope).toBeTruthy();
    }
  });

  it('TestTourForScreen_PostJobFollowsTheWizardStep', () => {
    const on = (step: string) => (target: string) => target === step;
    expect(tourForScreen('post-job', 'client', on('postjob-step-1'))?.id).toBe('post-job');
    expect(tourForScreen('post-job', 'client', on('postjob-step-2'))?.id).toBe('post-job-scope');
    expect(tourForScreen('post-job', 'client', on('postjob-step-3'))?.id).toBe('post-job-budget');
    expect(tourForScreen('post-job', 'client', on('postjob-step-4'))?.id).toBe('post-job-pricing');
    expect(tourForScreen('post-job', 'client', on('postjob-step-5'))?.id).toBe('post-job-review');
    expect(tourForScreen('post-job', 'client', () => false)).toBeUndefined(); // edit mode: no step marked
  });

  it('TestPickAutoTour_EachWizardStepOnce', () => {
    const isVisible = (target: string) => target === 'postjob-step-3';
    expect(pickAutoTour({ screen: 'post-job', role: 'client', seen: ['main', 'post-job'], isVisible })).toBe('post-job-budget');
    expect(pickAutoTour({ screen: 'post-job', role: 'client', seen: ['main', 'post-job-budget'], isVisible })).toBeNull();
  });

  it('TestToursForRole_SettingsListsOnlyTheFirstWizardStep', () => {
    const ids = toursForRole('client').map((t) => t.id);
    expect(ids).toContain('post-job');
    expect(ids).not.toContain('post-job-scope');
    expect(ids).not.toContain('post-job-review');
  });

  it('TestTours_EveryIdDefined', () => {
    expect(TOURS.map((t) => t.id).sort()).toEqual([...TOUR_IDS].sort());
  });

  it('TestTourForScreen_ByRole', () => {
    expect(tourForScreen('manage-jobs', 'client')?.id).toBe('manage-jobs');
    expect(tourForScreen('post-job', 'client')?.id).toBe('post-job');
    expect(tourForScreen('post-job', 'freelancer')).toBeUndefined();
    expect(tourForScreen('ai-matching', 'freelancer')).toBeUndefined();
    expect(tourForScreen('job-recommendations', 'freelancer')?.id).toBe('job-list');
    expect(tourForScreen('in-progress', 'client')?.id).toBe('contracts');
    expect(tourForScreen('asset-upload', 'freelancer')?.id).toBe('asset-upload');
    expect(tourForScreen('asset-upload', 'client')?.id).toBe('asset-upload');
  });

  it('TestPickAutoTour_ScreenTourOnceMainIsSeen', () => {
    expect(pickAutoTour({ screen: 'wallet', role: 'freelancer', seen: ['main'] })).toBe('wallet');
    expect(pickAutoTour({ screen: 'wallet', role: 'freelancer', seen: ['main', 'wallet'] })).toBeNull();
  });

  it('TestToursForRole_OnlyTheRolesTours', () => {
    const client = toursForRole('client').map((t) => t.id);
    const freelancer = toursForRole('freelancer').map((t) => t.id);
    expect(client).not.toContain('job-list');
    expect(client).not.toContain('my-proposals');
    expect(freelancer).not.toContain('manage-jobs');
    expect(freelancer).not.toContain('ai-matching');
    expect(client).toContain('wallet');
    expect(freelancer).toContain('contracts');
  });

  it('TestTours_WalletCopySaysCryptoIsAFujiDemo', () => {
    const body = TOURS.find((t) => t.id === 'wallet')!.steps.map((s) => s.body.join(' ')).join(' ');
    expect(body).toContain('VietQR');
    expect(body).toContain('Fuji');
    expect(body).toContain('demo');
  });
});

describe('tour targets exist in the source', () => {
  const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith('.tsx') && !e.name.endsWith('.test.tsx') ? [join(dir, e.name)] : []);
  const src = files(join(__dirname, '..', 'app', 'components')).map((f) => readFileSync(f, 'utf8')).join(' ');
  it.each(TOURS.flatMap((t) => t.steps.map((s) => [t.id, s.target])))('TestTourTarget_%s_%s_IsMarked', (_, target) => {
    expect(src.includes(`data-tour="${target}"`) || src.includes(`tourId: '${target}'`) || src.includes(`tour="${target}"`)).toBe(true);
  });
  it.each(TOURS.filter((t) => t.scope).map((t) => [t.id, t.scope!]))('TestTourScope_%s_%s_IsMarked', (_, scope) => {
    expect(src.includes(`data-tour="${scope}"`) || src.includes(`data-tour={edit ? undefined : '${scope}'}`)).toBe(true);
  });
});
