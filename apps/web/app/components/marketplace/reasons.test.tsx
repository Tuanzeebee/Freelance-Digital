import { describe, expect, it } from 'vitest';

import { explainReason } from './ui';

const ID = '93969c61-d090-44b4-b2d4-60ca47fe18df';

describe('explainReason', () => {
  it('explains DUPLICATE_SELF and points at the original asset', () => {
    const r = explainReason('VN', { status: 'REJECTED', status_reason: `DUPLICATE_SELF: ${ID}` });
    expect(r?.code).toBe('DUPLICATE_SELF');
    expect(r?.refId).toBe(ID);
    expect(r?.title).toMatch(/chính bạn/);
    expect(r?.why).toMatch(/SHA-256/);
    expect(r?.meaning).toBeTruthy();
  });

  it('falls back to the AI verdict when no reason is stored', () => {
    expect(explainReason('EN', { status: 'HOLD', detection_verdict: 'PENDING_REVIEW' })?.code).toBe('PENDING_REVIEW');
    expect(explainReason('EN', { status: 'REJECTED', detection_verdict: 'SELF_DUPLICATE' })?.code).toBe('SELF_DUPLICATE');
  });

  it('keeps detail text (malware signature) and unknown codes readable', () => {
    expect(explainReason('EN', { status: 'UPLOAD_FAILED', status_reason: 'MALWARE: Eicar-Signature' })?.why).toMatch(/Eicar-Signature/);
    expect(explainReason('EN', { status: 'FAILED', status_reason: 'something odd' })?.why).toBe('something odd');
  });

  it('says nothing for healthy or registered assets', () => {
    expect(explainReason('VN', { status: 'PASSED', detection_verdict: 'PASS' })).toBeNull();
    expect(explainReason('VN', { status: 'REGISTERED', status_reason: 'REGISTRATION_FAILED: reverted' })).toBeNull();
  });
});
