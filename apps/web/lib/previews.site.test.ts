import { describe, expect, it } from 'vitest';

import {
  PREVIEW_ERROR_CODES, SITE_CONSENT, SITE_CONSENT_VERSION, SITE_LIMITS_NOTE, SITE_SANDBOX, previewErrorText, publishedPreviews,
  siteRemaining, siteViewerCode, skippedText, type PreviewView,
} from './previews';

const site: PreviewView = { id: 's1', strategy: 'site', labels: 'names', watermark: false, pages: [], published_at: '2026-12-04T10:00:00Z' };

describe('site previews (PE-2 Part B)', () => {
  it('lists a published site apart from the page previews', () => {
    expect(publishedPreviews([site]).site?.id).toBe('s1');
    expect(publishedPreviews([{ ...site, published: false }]).site).toBeUndefined();
    expect(publishedPreviews([{ ...site, status: 'QUEUED' }]).site).toBeUndefined();
  });

  it('asks the seller for the exact opt-in of the plan', () => {
    expect(SITE_CONSENT_VERSION).toBe('site-v1');
    expect(SITE_CONSENT.VN).toBe('Mọi file trong thư mục này sẽ được gửi nguyên vẹn tới trình duyệt người xem; người xem có thể sao chép mã nguồn đó.');
    expect(SITE_CONSENT.EN).toMatch(/every file in this folder.*viewer's browser.*copy/i);
  });

  it('says what the sandbox cannot stop', () => {
    for (const text of [SITE_LIMITS_NOTE.VN, SITE_LIMITS_NOTE.EN]) expect(text.length).toBeGreaterThan(80);
    expect(SITE_LIMITS_NOTE.VN).toMatch(/chụp màn hình/);
    expect(SITE_LIMITS_NOTE.VN).toMatch(/đường dẫn ảnh hoặc script/);
    expect(SITE_LIMITS_NOTE.EN).toMatch(/image or script URL/);
  });

  it('runs the page with scripts and its own origin only', () => {
    expect(SITE_SANDBOX).toBe('allow-scripts allow-same-origin');
    for (const banned of ['top-navigation', 'popups', 'downloads', 'modals', 'forms']) expect(SITE_SANDBOX).not.toContain(banned);
  });

  it('has words for every site code', () => {
    for (const code of ['SITE_LIMIT', 'SITE_EMPTY', 'SITE_INFECTED', 'SITE_SESSION_QUOTA']) {
      expect(PREVIEW_ERROR_CODES).toContain(code);
      expect(previewErrorText('VN', code)).not.toMatch(/Có lỗi khi xử lý/);
    }
    expect(previewErrorText('EN', 'SITE_SESSION_QUOTA')).toMatch(/30/);
  });

  it('explains why a site file was left out, with the site size limit', () => {
    expect(skippedText('EN', { hidden: 1, secret: 2, source_map: 1, not_allowed: 3, too_large: 1 }, 'site'))
      .toBe('1 hidden file or folder, 2 keys or certificates, 1 source map, 3 not a web file type, 1 over 10 MB');
    expect(skippedText('EN', { too_large: 1 })).toBe('1 too large (over 5 MB or 4096 px)');
  });

  it('counts the session down in minutes and seconds, never below zero', () => {
    const now = Date.parse('2026-12-04T10:00:00Z');
    expect(siteRemaining('2026-12-04T10:14:32Z', now)).toBe('14:32');
    expect(siteRemaining('2026-12-04T10:00:05Z', now)).toBe('0:05');
    expect(siteRemaining('2026-12-04T09:59:00Z', now)).toBe('0:00');
  });

  it('names the viewer with a short code of their account', () => {
    expect(siteViewerCode('3f2a9c10-7b1e-4c55-9d2a-0f6e8b7a1c44')).toBe('3F2A9C10');
  });
});
