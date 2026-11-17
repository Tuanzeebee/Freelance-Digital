import { describe, expect, it } from 'vitest';

import { askedForInfo, canDownload, isClosed, loserOf, partyActions, partyStep, secondsLeft } from './cases';

describe('partyActions', () => {
  it('partyActions_AwaitingSeller_SellerAnswersBuyerMayWithdraw', () => {
    expect(partyActions('seller', { status: 'AWAITING_SELLER' })).toMatchObject({ sellerRespond: true, withdraw: false });
    expect(partyActions('buyer', { status: 'AWAITING_SELLER' })).toMatchObject({ sellerRespond: false, withdraw: true });
  });
  it('partyActions_Negotiating_OnlyBuyerAnswersTheOffer', () => {
    expect(partyActions('buyer', { status: 'NEGOTIATING' }).offerResponse).toBe(true);
    expect(partyActions('seller', { status: 'NEGOTIATING' }).offerResponse).toBe(false);
  });
  it('partyActions_AppealWindow_OnlyTheLoserAppealsAndOnlyUntilAccepted', () => {
    const c = { status: 'APPEAL_WINDOW' as const };
    expect(partyActions('seller', c, { loserRole: 'seller' })).toMatchObject({ appeal: true, acceptDecision: true });
    expect(partyActions('buyer', c, { loserRole: 'seller' })).toMatchObject({ appeal: false, acceptDecision: true });
    expect(partyActions('buyer', c, { loserRole: 'seller', accepted: true }).acceptDecision).toBe(false);
  });
  it('partyActions_Closed_NoMessagesNoEvidence', () => {
    expect(partyActions('buyer', { status: 'CLOSED' })).toMatchObject({ message: false, evidence: false });
    expect(isClosed('WITHDRAWN')).toBe(true);
  });
});

describe('helpers', () => {
  it('loserOf_Outcome_IsTheSideRuledAgainst', () => {
    expect(loserOf('favor_buyer')).toBe('seller');
    expect(loserOf('favor_seller')).toBe('buyer');
    expect(loserOf(undefined)).toBeUndefined();
  });
  it('partyStep_Status_MapsToTheFourSteps', () => {
    expect(partyStep('AWAITING_SELLER')).toBe(0);
    expect(partyStep('IN_REVIEW')).toBe(1);
    expect(partyStep('APPEAL_WINDOW')).toBe(2);
    expect(partyStep('CLOSED')).toBe(3);
  });
  it('secondsLeft_DemoClockAhead_CountsFromTheServerClock', () => {
    // the server's business clock is 3 days ahead of the browser
    const browser = Date.parse('2026-11-05T10:00:00Z');
    const server = '2026-11-08T10:00:00Z';
    expect(secondsLeft('2026-11-08T11:00:00Z', server, browser, browser)).toBe(3600);
    expect(secondsLeft('2026-11-08T11:00:00Z', server, browser, browser + 60_000)).toBe(3540); // ticks on
    expect(secondsLeft('2026-11-05T11:00:00Z', undefined, browser, browser)).toBe(3600); // no server clock: browser
    expect(secondsLeft(undefined, server, browser)).toBeNull();
  });
});

describe('party side of C3', () => {
  it('AskedForInfo_OnlyTheAskedPartyWhileAwaitingInfo', () => {
    expect(askedForInfo('reporter', { status: 'AWAITING_INFO', awaiting_party: 'reporter' })).toBe(true);
    expect(askedForInfo('seller', { status: 'AWAITING_INFO', awaiting_party: 'reporter' })).toBe(false);
    expect(askedForInfo('seller', { status: 'IN_REVIEW', awaiting_party: 'seller' })).toBe(false);
    expect(askedForInfo('', { status: 'AWAITING_INFO', awaiting_party: '' })).toBe(false);
  });
  it('CanDownload_OnlyCleanFilesAndScreenshots', () => {
    expect(canDownload({ kind: 'file', scan_status: 'clean' })).toBe(true);
    expect(canDownload({ kind: 'screenshot', scan_status: 'clean' })).toBe(true);
    expect(canDownload({ kind: 'file', scan_status: 'pending' })).toBe(false);
    expect(canDownload({ kind: 'file', scan_status: 'infected' })).toBe(false);
    expect(canDownload({ kind: 'link', scan_status: 'clean' })).toBe(false);
  });
});
