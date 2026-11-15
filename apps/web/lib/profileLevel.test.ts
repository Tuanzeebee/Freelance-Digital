import { describe, expect, it } from 'vitest';

import { applyMissing, profileLevel } from './profileLevel';

const skill = { skill_id: 's1', name: 'Go', level: 'beginner', years: 1 };

describe('profileLevel', () => {
  it('TestProfileLevel_Empty_L1MissingAll', () => {
    expect(profileLevel({})).toEqual({ level: 1, l2Done: false, kyc: false, l2Missing: ['headline', 'bio', 'skills'], suggestions: ['avatar', 'portfolio', 'social'] });
  });

  it('TestProfileLevel_Complete_L2', () => {
    const r = profileLevel({ headline: 'Go dev', bio: 'I build APIs', skills: [skill] });
    expect(r.level).toBe(2);
    expect(r.l2Done).toBe(true);
    expect(r.l2Missing).toEqual([]);
  });

  it('TestProfileLevel_KycWithoutL2_L3AndStillMissing', () => {
    const r = profileLevel({ kyc_status: 'approved', headline: 'Go dev', skills: [skill] });
    expect(r.level).toBe(3);
    expect(r.kyc).toBe(true);
    expect(r.l2Done).toBe(false);
    expect(r.l2Missing).toEqual(['bio']);
  });

  it('TestProfileLevel_PendingKyc_NotL3', () => {
    expect(profileLevel({ kyc_status: 'pending' }).level).toBe(1);
  });

  it('TestProfileLevel_WhitespaceHeadline_Missing', () => {
    expect(profileLevel({ headline: '   ', bio: 'b', skills: [skill] }).l2Missing).toEqual(['headline']);
  });

  it('TestProfileLevel_AnySocial_NoSocialSuggestion', () => {
    const r = profileLevel({ github: 'x', avatar_url: 'https://a/b.png' });
    expect(r.suggestions).toEqual(['portfolio']);
  });
});

describe('applyMissing', () => {
  it('TestApplyMissing_HeadlineAndSkill', () => {
    expect(applyMissing({ bio: 'b' })).toEqual(['headline', 'skills']);
    expect(applyMissing({ headline: 'Go dev', skills: [skill] })).toEqual([]);
    expect(applyMissing({ headline: ' ', skills: [{}] })).toEqual(['headline', 'skills']);
  });
});
