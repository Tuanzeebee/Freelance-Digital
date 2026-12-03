import { describe, expect, it } from 'vitest';

import {
  CONVERTED_NOTE, MAX_PREVIEW_IMAGES, PREVIEW_ERROR_CODES, PREVIEW_NOTE, nodeLabel, previewErrorText, publishedPreviews, renewDelay, skippedText, toggleSelection,
  type PreviewView,
} from './previews';

describe('preview error codes', () => {
  it('every code of spec §8 and the API has its own VN and EN text', () => {
    // spec §8 + what the API answers (PREVIEW_EXISTS, PREVIEW_QUOTA, PREVIEW_TOKEN) + the owner's DELETED
    for (const code of ['NOT_PREVIEWABLE', 'SELECTION_INVALID', 'SELECTION_EXPIRED', 'SUPERSEDED', 'PREVIEW_CHANGED', 'HASH_MISMATCH',
      'NO_USABLE_IMAGE', 'IMAGE_TOO_LARGE', 'WORKFLOW_INVALID', 'WORKFLOW_TOO_LARGE', 'PDF_ENCRYPTED', 'PDF_CORRUPT', 'PDF_LIMIT',
      'RENDERER_OFF', 'MODERATION_REJECTED', 'INTERNAL', 'PREVIEW_EXISTS', 'PREVIEW_QUOTA', 'PREVIEW_TOKEN',
      'OFFICE_CORRUPT', 'OFFICE_ENCRYPTED', 'OFFICE_LIMIT']) {
      expect(PREVIEW_ERROR_CODES).toContain(code);
    }
    const fallbackVN = previewErrorText('VN', 'NO_SUCH_CODE');
    const fallbackEN = previewErrorText('EN', 'NO_SUCH_CODE');
    const seen = new Set<string>();
    for (const code of PREVIEW_ERROR_CODES) {
      const vn = previewErrorText('VN', code);
      const en = previewErrorText('EN', code);
      expect(vn, code).not.toBe(fallbackVN);
      expect(en, code).not.toBe(fallbackEN);
      expect(vn, code).not.toBe(en);
      expect(seen.has(en), code).toBe(false);
      seen.add(en);
    }
  });

  it('skipped reasons read as words, unknown ones still count', () => {
    expect(skippedText('EN', { too_large: 2, not_image: 1 })).toBe('2 too large (over 5 MB or 4096 px), 1 not an image');
    expect(skippedText('VN', { weird: 3 })).toContain('3');
  });
});

describe('preview keys', () => {
  it('renew at 80 % of the key life', () => {
    const issued = Date.parse('2026-12-02T10:00:00Z');
    expect(renewDelay('2026-12-02T10:15:00Z', issued)).toBe(12 * 60 * 1000);
  });

  it('an already-expired key renews at once', () => {
    expect(renewDelay('2026-12-02T09:00:00Z', Date.parse('2026-12-02T10:00:00Z'))).toBe(0);
  });
});

describe('selection', () => {
  it('starts empty, toggles, and refuses a 13th', () => {
    let sel: string[] = [];
    for (let i = 0; i < MAX_PREVIEW_IMAGES; i++) {
      const r = toggleSelection(sel, `p${i}.png`);
      expect(r.refused).toBe(false);
      sel = r.next;
    }
    const over = toggleSelection(sel, 'p12.png');
    expect(over.refused).toBe(true);
    expect(over.next).toBe(sel);
    expect(toggleSelection(sel, 'p0.png').next).toHaveLength(11);
  });
});

describe('labels', () => {
  it('generic mode never shows the node name', () => {
    expect(nodeLabel({ id: 'n', name: 'Send invoice', type: 'x', x: 0, y: 0 }, 2, 'generic', 'EN')).toBe('Step 3');
    expect(nodeLabel({ id: 'n', name: 'Send invoice', type: 'x', x: 0, y: 0 }, 2, 'generic', 'VN')).toBe('Bước 3');
    expect(nodeLabel({ id: 'n', name: 'Send invoice', type: 'x', x: 0, y: 0 }, 2, 'names', 'EN')).toBe('Send invoice');
  });
});

describe('published previews', () => {
  const v = (over: Partial<PreviewView>): PreviewView => ({ id: 'p', strategy: 'images', pages: [], labels: 'names', watermark: true, ...over });
  it('only READY previews the public can see make tabs', () => {
    const list = [
      v({ id: 'buyer', published_at: '2026-12-02T10:00:00Z', pages: [{ n: 1, w: 1, h: 1 }] }),
      v({ id: 'owner-draft', status: 'READY', published: false, pages: [{ n: 1, w: 1, h: 1 }] }),
      v({ id: 'owner-live', strategy: 'workflow', status: 'READY', published: true, published_at: '2026-12-02T10:00:00Z', graph: { nodes: [], edges: [] } }),
    ];
    const got = publishedPreviews(list);
    expect(got.pages?.id).toBe('buyer');
    expect(got.workflow?.id).toBe('owner-live');
    expect(publishedPreviews([list[1]])).toEqual({});
  });

  it('a published PDF preview is its own document tab, never mixed with image pages (D18-6)', () => {
    const list = [
      v({ id: 'img', published_at: '2026-12-02T10:00:00Z', pages: [{ n: 1, w: 1, h: 1 }] }),
      v({ id: 'doc', strategy: 'pdf', published_at: '2026-12-02T10:00:00Z', pages: [{ n: 1, w: 1, h: 1 }, { n: 2, w: 1, h: 1 }] }),
    ];
    const got = publishedPreviews(list);
    expect(got.pages?.id).toBe('img');
    expect(got.documents?.map((d) => d.id)).toEqual(['doc']);
    expect(publishedPreviews([list[1]]).pages).toBeUndefined();
    expect(publishedPreviews([v({ id: 'empty', strategy: 'pdf', published_at: '2026-12-02T10:00:00Z' })]).documents).toBeUndefined();
  });

  it('a published Office preview is a document too, listed after the PDF (PE-2)', () => {
    const list = [
      v({ id: 'deck', strategy: 'office', published_at: '2026-12-04T10:00:00Z', pages: [{ n: 1, w: 1, h: 1 }] }),
      v({ id: 'doc', strategy: 'pdf', published_at: '2026-12-02T10:00:00Z', pages: [{ n: 1, w: 1, h: 1 }] }),
      v({ id: 'draft', strategy: 'office', pages: [{ n: 1, w: 1, h: 1 }] }),
    ];
    expect(publishedPreviews(list).documents?.map((d) => d.id)).toEqual(['doc', 'deck']);
    expect(publishedPreviews([list[0]]).documents?.map((d) => d.id)).toEqual(['deck']);
    expect(publishedPreviews([list[2]]).documents).toBeUndefined();
  });

  it('converted documents say what conversion can change', () => {
    expect(CONVERTED_NOTE.VN).toBe('Prova đã chuyển tài liệu này sang PDF để xem trước. Font và bố cục có thể khác bản gốc.');
    expect(CONVERTED_NOTE.EN).toBe('Prova converted this document to PDF for the preview. Fonts and layout can differ from the original.');
  });

  it('the note is permanent wording in both languages', () => {
    expect(PREVIEW_NOTE.VN).toBe('Bản xem trước có đóng dấu. Dấu chìm và giới hạn tải không ngăn được chụp hoặc quay màn hình.');
    expect(PREVIEW_NOTE.EN).toBe('This preview is watermarked. Watermarks and download limits cannot stop screenshots or screen recording.');
  });
});
