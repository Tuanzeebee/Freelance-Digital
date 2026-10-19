import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

import PdfViewer from './PdfViewer';

const pdf = vi.hoisted(() => ({
  getDocument: vi.fn(),
  render: vi.fn(),
  pages: 2,
  fail: null as Error | null,
}));

vi.mock('pdfjs-dist', () => ({
  GlobalWorkerOptions: { workerSrc: '' },
  getDocument: (opts: unknown) => {
    pdf.getDocument(opts);
    return {
      promise: pdf.fail
        ? Promise.reject(pdf.fail)
        : Promise.resolve({
            numPages: pdf.pages,
            getPage: async () => ({
              getViewport: () => ({ width: 100, height: 140 }),
              render: (args: unknown) => {
                pdf.render(args);
                return { promise: Promise.resolve() };
              },
            }),
          }),
    };
  },
}));

const bytes = () => new TextEncoder().encode('%PDF-1.4').buffer as ArrayBuffer;

describe('PdfViewer', () => {
  beforeEach(() => {
    pdf.getDocument.mockReset();
    pdf.render.mockReset();
    pdf.pages = 2;
    pdf.fail = null;
    // jsdom has no canvas; a stub context lets the pages "draw"
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({} as CanvasRenderingContext2D);
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('draws every page into its own canvas with eval turned off', async () => {
    const load = vi.fn(async () => bytes());
    render(<PdfViewer lang="VN" load={load} filename="nda.pdf" />);
    expect(screen.getByRole('status').textContent).toBe('Đang tải file NDA...');
    expect(await screen.findByLabelText('Trang 2 / 2')).toBeTruthy();
    expect(screen.getByLabelText('Trang 1 / 2')).toBeTruthy();
    await waitFor(() => expect(pdf.render).toHaveBeenCalledTimes(2));
    expect(pdf.getDocument).toHaveBeenCalledWith(expect.objectContaining({ isEvalSupported: false }));
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('over 50 pages: says so and offers the download instead of drawing', async () => {
    pdf.pages = 51;
    render(<PdfViewer lang="VN" load={async () => bytes()} filename="nda.pdf" />);
    expect((await screen.findByRole('note')).textContent).toContain('File dài 51 trang');
    expect(screen.getByRole('button', { name: 'Tải file PDF' })).toBeTruthy();
    expect(screen.queryByLabelText(/Trang 1/)).toBeNull();
    expect(pdf.render).not.toHaveBeenCalled();
  });

  it('an error shows a retry, which loads again', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('network down')).mockResolvedValue(bytes());
    render(<PdfViewer lang="VN" load={load} filename="nda.pdf" />);
    expect((await screen.findByRole('alert')).textContent).toContain('network down');
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByLabelText('Trang 1 / 2')).toBeTruthy();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('the download reuses the loaded bytes (one logged download, not two)', async () => {
    const load = vi.fn(async () => bytes());
    const url = vi.fn(() => 'blob:x');
    Object.assign(URL, { createObjectURL: url, revokeObjectURL: vi.fn() });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    render(<PdfViewer lang="VN" load={load} filename="nda.pdf" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Tải file PDF' }));
    expect(url).toHaveBeenCalledTimes(1);
    expect(load).toHaveBeenCalledTimes(1);
  });
});
