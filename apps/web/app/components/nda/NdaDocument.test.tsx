import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import type { NdaTerms } from '../../../lib/jobs';
import NdaDocument from './NdaDocument';

const terms = (over: Partial<NdaTerms> = {}): NdaTerms => ({
  version: 2, current: true, mode: 'template', template: 'software-v1', text: 'EXACT SIGNED TEXT', file: null, penalty_vnd: 5_000_000,
  articles: [
    { title: 'Thông tin mật', body: 'Mã nguồn và tài liệu.', locked: false },
    { title: 'Phạt vi phạm', body: 'Bên B chịu phạt 5.000.000 đồng.', locked: true },
  ],
  nda_hash: '0123456789abcdef'.repeat(4), confirmed_at: '2026-10-19T03:00:00Z', accepted: false, signed_versions: [], ...over,
});

describe('NdaDocument', () => {
  afterEach(cleanup);

  it('lays out the national motto, title, job id + version, numbered articles, signature block, short hash and DEMO label', () => {
    render(<NdaDocument lang="VN" terms={terms()} jobId="11111111-2222-3333-4444-555555555555" />);
    const doc = screen.getByRole('article', { name: 'THỎA THUẬN BẢO MẬT THÔNG TIN' });
    const text = doc.textContent ?? '';
    expect(text).toContain('CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM');
    expect(text).toContain('Độc lập - Tự do - Hạnh phúc');
    expect(text).toContain('Job ID: 11111111-2222-3333-4444-555555555555 · Phiên bản 2');
    expect(text.indexOf('Điều 1. Thông tin mật')).toBeLessThan(text.indexOf('Điều 2. Phạt vi phạm'));
    expect(text).toContain('Bên B chịu phạt 5.000.000 đồng.');
    expect(text).toContain('BÊN A (bên tiết lộ)');
    expect(text).toContain('BÊN B (bên nhận)Chưa ký');
    expect(text).toContain('01234567…89abcdef');
    expect(screen.getByRole('note').textContent).toBe('BẢN DEMO: chưa được luật sư xem, không dùng cho giao dịch thật.');
  });

  it('shows "Đã ký" for a version the reader signed and keeps the exact signed text one click away', () => {
    render(<NdaDocument lang="VN" terms={terms({ accepted: true })} jobId="j1" />);
    expect(screen.getByText('Đã ký trên Prova')).toBeTruthy();
    expect(screen.getByText('Văn bản được ký (đúng từng ký tự)')).toBeTruthy();
    expect(screen.getByText('EXACT SIGNED TEXT')).toBeTruthy();
  });

  it('renders a P0 nda-v1 version (no articles) as its text', () => {
    render(<NdaDocument lang="VN" terms={terms({ articles: [], text: 'ĐIỀU 1. Giữ bí mật.', template: 'nda-v1' })} jobId="j1" />);
    expect(screen.getByText('ĐIỀU 1. Giữ bí mật.')).toBeTruthy();
    expect(screen.queryByText('Văn bản được ký (đúng từng ký tự)')).toBeNull();
  });

  it('"Tải PDF" prints the page', () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    render(<NdaDocument lang="VN" terms={terms()} jobId="j1" />);
    fireEvent.click(screen.getByRole('button', { name: 'Tải PDF' }));
    expect(print).toHaveBeenCalledTimes(1);
    print.mockRestore();
  });
});
