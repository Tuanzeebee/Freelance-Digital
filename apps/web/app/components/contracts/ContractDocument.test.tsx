import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import type { ContractView } from '../../../lib/contracts';
import ContractDocument, { ContractFiles } from './ContractDocument';

const v = {
  contract: { id: 'contract-1', version: 3 },
  terms: { territory: 'Việt Nam' },
  signatures: [],
  contract_hash: 'a'.repeat(64),
  job_title: 'Thiết kế giao diện',
  doc_text: 'HỢP ĐỒNG DỊCH VỤ\n\n1. CÁC BÊN\nTên: <script>alert(1)</script>\n\n2. PHẠM VI\nLogo & bộ nhận diện.\n',
} as unknown as ContractView;

const readBlob = (blob: Blob) => new Promise<string>((resolve) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.readAsText(blob);
});

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('ContractDocument', () => {
  it('keeps every character of the signed server text and never renders it as HTML', () => {
    const { container } = render(<ContractDocument v={v} lang="VN" />);
    expect(container.querySelector('pre')?.textContent).toBe(v.doc_text);
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('strong')?.textContent).toContain('Prova');
  });

  it('zooms within 75–150%, resets, and toggles the expanded reading area', () => {
    const { container } = render(<ContractDocument v={v} lang="VN" />);
    const plus = screen.getByRole('button', { name: 'Phóng to văn bản' }) as HTMLButtonElement;
    const minus = screen.getByRole('button', { name: 'Thu nhỏ văn bản' }) as HTMLButtonElement;
    fireEvent.click(plus); fireEvent.click(plus);
    expect(plus.disabled).toBe(true);
    expect(container.querySelector('pre')?.style.fontSize).toBe('21px');
    fireEvent.click(screen.getByRole('button', { name: 'Đặt lại tỷ lệ 100%' }));
    expect(container.querySelector('pre')?.style.fontSize).toBe('14px');
    fireEvent.click(minus);
    expect(minus.disabled).toBe(true);
    const expand = screen.getByRole('button', { name: 'Mở rộng vùng đọc' });
    fireEvent.click(expand);
    expect(expand.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(expand);
    expect(expand.getAttribute('aria-pressed')).toBe('false');
  });

  it.each(['txt', 'json'] as const)('downloads the actual version as %s and releases its Blob URL', async (format) => {
    const create = vi.fn<(blob: Blob) => string>(() => 'blob:contract');
    const revoke = vi.fn();
    vi.stubGlobal('URL', class extends URL { static createObjectURL = create; static revokeObjectURL = revoke; });
    let filename = '';
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { filename = this.download; });
    render(<ContractFiles v={v} lang="VN" />);
    fireEvent.click(screen.getByRole('button', { name: format === 'txt' ? 'Tải văn bản hợp đồng (TXT)' : 'Tải dữ liệu hợp đồng (JSON)' }));
    expect(filename).toBe(`contract-contract-1-v3.${format}`);
    const blob = create.mock.calls[0][0] as unknown as Blob;
    const content = await readBlob(blob);
    if (format === 'txt') expect(content).toBe(v.doc_text);
    else expect(JSON.parse(content)).toEqual({ contract: v.contract, terms: v.terms, contract_hash: v.contract_hash, doc_text: v.doc_text, signatures: v.signatures });
    await new Promise((resolve) => setTimeout(resolve, 1050));
    expect(revoke).toHaveBeenCalledWith('blob:contract');
  });

  it('prints only the exact contract text in a safe standalone document', () => {
    const printDoc = document.implementation.createHTMLDocument();
    const preview = { document: printDoc, opener: window, focus: vi.fn(), print: vi.fn() };
    vi.spyOn(window, 'open').mockReturnValue(preview as unknown as Window);
    render(<ContractDocument v={v} lang="VN" />);
    fireEvent.click(screen.getByRole('button', { name: 'In / lưu PDF' }));
    expect(printDoc.querySelector('pre')?.textContent).toBe(v.doc_text);
    expect(printDoc.querySelector('script')).toBeNull();
    expect(preview.opener).toBeNull();
    expect(preview.print).toHaveBeenCalledOnce();
  });

  it('explains a blocked print window without losing the document', () => {
    vi.spyOn(window, 'open').mockReturnValue(null);
    render(<ContractDocument v={v} lang="EN" />);
    fireEvent.click(screen.getByRole('button', { name: 'Print / save PDF' }));
    expect(screen.getByRole('alert').textContent).toContain('blocked');
    expect(screen.getByRole('region', { name: 'Contract document' })).toBeTruthy();
  });
});
