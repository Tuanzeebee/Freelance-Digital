import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { nextVisibleStep, pickAutoTour, TOUR_IDS, TOURS, tourForScreen, toursForRole, type TourStep } from './tours';

const steps = (...targets: string[]): TourStep[] =>
  targets.map((target) => ({ target, title: ['t', 't'], body: ['b', 'b'] }));

describe('tour data', () => {
  it('TestTourIds_MatchUserServiceEntityTourIDs', () => {
    // Same order as services/user-service/internal/entity/tour.go.
    expect(TOUR_IDS).toEqual(['main', 'manage-jobs', 'post-job', 'ai-matching', 'job-list', 'my-proposals',
      'contracts', 'messages', 'wallet', 'asset-marketplace']);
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
  it('TestTours_EveryScreenIsASidebarScreen_AndBelongsToOneTour', () => {
    const screens = TOURS.flatMap((t) => t.screens);
    for (const s of screens) expect(SIDEBAR_IDS).toContain(s);
    expect(new Set(screens).size).toBe(screens.length);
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
    expect(tourForScreen('asset-upload', 'freelancer')?.id).toBe('asset-marketplace');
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
    expect(src.includes(`data-tour="${target}"`) || src.includes(`tourId: '${target}'`)).toBe(true);
  });
});
