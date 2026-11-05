import { describe, expect, it } from 'vitest';

import { formatOffset, lookupFresh, type Resolution } from './escrowAdmin';

const proposal = (lookup: Resolution['lookup']): Resolution => ({
  resolution_id: 'r', command_id: 'c', outcome: 'failed', reason: 'bank says nothing left', transfer_ref: '',
  proposed_by: 'x', proposed_at: '2026-11-05T10:00:00Z', expires_at: '2026-11-06T10:00:00Z', status: 'PROPOSED', lookup,
});
const at = (iso: string) => new Date(iso).getTime();

describe('lookupFresh', () => {
  it('lookupFresh_NotFoundAfterProposalWithin10Min_IsFresh', () => {
    expect(lookupFresh(proposal({ at: '2026-11-05T10:05:00Z', found: false }), at('2026-11-05T10:14:00Z'))).toBe(true);
  });
  it('lookupFresh_OlderThan10Min_IsStale', () => {
    expect(lookupFresh(proposal({ at: '2026-11-05T10:05:00Z', found: false }), at('2026-11-05T10:15:01Z'))).toBe(false);
  });
  it('lookupFresh_BeforeTheProposal_IsStale', () => {
    expect(lookupFresh(proposal({ at: '2026-11-05T09:59:00Z', found: false }), at('2026-11-05T10:01:00Z'))).toBe(false);
  });
  it('lookupFresh_ProviderFoundIt_IsNotEnough', () => {
    expect(lookupFresh(proposal({ at: '2026-11-05T10:05:00Z', found: true }), at('2026-11-05T10:06:00Z'))).toBe(false);
  });
  it('lookupFresh_NoLookup_IsStale', () => {
    expect(lookupFresh(proposal({}), at('2026-11-05T10:06:00Z'))).toBe(false);
    expect(lookupFresh(undefined)).toBe(false);
  });
});

describe('formatOffset', () => {
  it('formatOffset_Seconds_ReadsAsDaysHoursMinutes', () => {
    expect(formatOffset('VN', 0)).toBe('giờ thật');
    expect(formatOffset('VN', 3 * 86_400 + 3600 + 120)).toBe('3 ngày 1 giờ 2 phút');
    expect(formatOffset('EN', 3725)).toBe('1h 2m');
    expect(formatOffset('EN', 42)).toBe('42s');
    expect(formatOffset('VN', 2 * 86_400 + 20 * 3600 + 1800, 2)).toBe('2 ngày 20 giờ');
  });
});
