import { describe, expect, it } from 'vitest';

import { nextVisibleStep, pickAutoTour, TOUR_IDS, TOURS, tourForScreen, toursForRole, type TourStep } from './tours';

const steps = (...targets: string[]): TourStep[] =>
  targets.map((target) => ({ target, title: ['t', 't'], body: ['b', 'b'] }));

describe('tour data', () => {
  it('TestTourIds_MatchUserServiceEntityTourIDs', () => {
    // Same order as services/user-service/internal/entity/tour.go.
    expect(TOUR_IDS).toEqual(['main', 'manage-jobs', 'ai-matching', 'job-list', 'my-proposals',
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
