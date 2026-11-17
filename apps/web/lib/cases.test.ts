import { describe, expect, it } from 'vitest';

import { ApiError } from './api';
import { askedForInfo, canDownload, checkEvidenceFiles, EVIDENCE_MAX_BYTES, isClosed, loserOf, partyActions, partyStep, secondsLeft, uploadAfterOpen } from './cases';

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

const file = (name: string, size = 10) => new File([new Uint8Array(size)], name);

describe('evidence picked in the problem form (ADR-053)', () => {
  it('CheckEvidenceFiles_TooManyTooBigOrWrongType_Refused', () => {
    expect(checkEvidenceFiles([file('a.png'), file('log.txt'), file('demo.MP4'), file('repro.zip')])).toBeNull();
    expect(checkEvidenceFiles(Array.from({ length: 11 }, (_, i) => file(`${i}.png`)))).toBe('too_many');
    expect(checkEvidenceFiles([Object.defineProperty(file('big.pdf'), 'size', { value: EVIDENCE_MAX_BYTES + 1 })])).toBe('too_big');
    expect(checkEvidenceFiles([file('setup.exe')])).toBe('type');
    expect(checkEvidenceFiles([file('noext')])).toBe('type');
  });

  it('UploadAfterOpen_CaseAppearsLater_UploadsEachFileInTurn', async () => {
    let asked = 0;
    const findCase = async () => (++asked >= 3 ? 'DSP-2026-000001' : undefined);
    const uploaded: string[] = [];
    const seen: string[] = [];
    const res = await uploadAfterOpen('o1', 'post_release', [file('a.png'), file('b.log')], (i, s) => seen.push(`${i}:${s}`),
      { findCase, waitMs: 0, upload: async (no, f) => { uploaded.push(`${no}/${f.name}`); } });
    expect(res).toEqual({ caseNo: 'DSP-2026-000001', failed: 0 });
    expect(asked).toBe(3);
    expect(uploaded).toEqual(['DSP-2026-000001/a.png', 'DSP-2026-000001/b.log']);
    expect(seen).toEqual(['0:uploading', '0:done', '1:uploading', '1:done']);
  });

  it('UploadAfterOpen_NoCaseInTime_EveryFileFailedButNoThrow', async () => {
    const seen: string[] = [];
    const res = await uploadAfterOpen('o1', 'order_dispute', [file('a.png'), file('b.png')], (i, s) => seen.push(`${i}:${s}`),
      { findCase: async () => undefined, tries: 3, waitMs: 0, upload: async () => { throw new Error('never'); } });
    expect(res).toEqual({ caseNo: undefined, failed: 2 });
    expect(seen).toEqual(['0:failed', '1:failed']);
  });

  it('UploadAfterOpen_OneFileFails_TheNextStillUploads', async () => {
    const res = await uploadAfterOpen('o1', 'order_dispute', [file('bad.zip'), file('ok.png')], () => {},
      { findCase: async () => 'DSP-1', waitMs: 0, upload: async (_, f) => { if (f.name === 'bad.zip') throw new ApiError(400, 'VALIDATION_ERROR', 'x'); } });
    expect(res).toEqual({ caseNo: 'DSP-1', failed: 1 });
  });
});
