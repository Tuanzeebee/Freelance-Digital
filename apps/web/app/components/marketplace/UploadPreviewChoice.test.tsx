import React, { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import type { PreviewRow } from '@/lib/previewDetect';

import { UploadPreviewChoice, type UploadPreviewValue } from './UploadPreviewChoice';

const DECK: PreviewRow[] = [{ strategy: 'office', paths: ['prova-smoke-deck/prova-smoke-deck.pptx'] }];
const SITE: PreviewRow[] = [{ strategy: 'site', paths: ['react-todo-demo/dist/'] }];
const MANY: PreviewRow[] = [
  { strategy: 'pdf', paths: ['kit/a.pdf', 'kit/b.pdf'] },
  { strategy: 'site', paths: ['kit/'] },
  { strategy: 'images', paths: ['kit/a.png'] },
];

function Harness({ rows, start, spy }: { rows: PreviewRow[] | 'unreadable' | undefined; start?: UploadPreviewValue; spy: (v: UploadPreviewValue) => void }) {
  const [value, setValue] = useState<UploadPreviewValue>(start ?? { on: false, choices: [] });
  return <UploadPreviewChoice lang="VN" rows={rows} value={value} onChange={(v) => { spy(v); setValue(v); }} />;
}
const last = (spy: ReturnType<typeof vi.fn>) => spy.mock.calls.at(-1)?.[0] as UploadPreviewValue;
const flip = () => fireEvent.click(screen.getByRole('switch', { name: /Tạo bản xem trước/ }));
/** Off → on goes through the publish confirmation. */
const turnOn = () => { flip(); fireEvent.click(screen.getByRole('button', { name: 'Bật và tự công khai' })); };

afterEach(cleanup);

describe('UploadPreviewChoice', () => {
  it('is off by default; turning it on picks the first non-site row', () => {
    const spy = vi.fn();
    render(<Harness rows={DECK} spy={spy} />);
    expect(screen.getByRole('switch', { name: /Tạo bản xem trước/ }).getAttribute('aria-checked')).toBe('false');
    expect(screen.queryByRole('checkbox')).toBeNull();
    turnOn();
    expect(last(spy)).toEqual({ on: true, choices: [{ strategy: 'office', path: 'prova-smoke-deck/prova-smoke-deck.pptx' }] });
    expect((screen.getByRole('checkbox', { name: /Tài liệu văn phòng/ }) as HTMLInputElement).checked).toBe(true);
  });

  it('a row with several files offers a select that changes the chosen path', () => {
    const spy = vi.fn();
    render(<Harness rows={MANY} spy={spy} />);
    turnOn();
    fireEvent.change(screen.getByRole('combobox', { name: /File PDF/ }), { target: { value: 'kit/b.pdf' } });
    expect(last(spy).choices).toEqual([{ strategy: 'pdf', path: 'kit/b.pdf' }]);
  });

  it('a site row needs its own consent before it becomes a choice', () => {
    const spy = vi.fn();
    render(<Harness rows={SITE} spy={spy} />);
    turnOn();
    expect(last(spy)).toEqual({ on: true, choices: [] }); // never pre-ticked
    fireEvent.click(screen.getByRole('checkbox', { name: /Bản chạy thử trang web/ }));
    expect(last(spy).choices).toEqual([]);
    fireEvent.click(screen.getByRole('checkbox', { name: /Tôi hiểu và đồng ý/ }));
    expect(last(spy).choices).toEqual([{ strategy: 'site', path: 'react-todo-demo/dist/' }]);
    fireEvent.click(screen.getByRole('checkbox', { name: /Tôi hiểu và đồng ý/ }));
    expect(last(spy).choices).toEqual([]);
  });

  it('turning it on asks first: the dialog says previews go public once built; cancel keeps it off', () => {
    const spy = vi.fn();
    render(<Harness rows={DECK} spy={spy} />);
    flip();
    const dialog = screen.getByRole('dialog', { name: /Tự công khai bản xem trước/ });
    expect(dialog.textContent).toMatch(/công khai ngay khi dựng xong/);
    expect(dialog.textContent).toMatch(/trang sửa/);
    expect(spy).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Huỷ' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(spy).not.toHaveBeenCalled();
    expect(screen.getByRole('switch').getAttribute('aria-checked')).toBe('false');
    turnOn();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(last(spy).on).toBe(true);
  });

  it('switching off needs no confirmation', () => {
    const spy = vi.fn();
    render(<Harness rows={DECK} spy={spy} />);
    turnOn();
    flip();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(last(spy)).toEqual({ on: false, choices: [] });
  });

  it('images are left to the edit page: no images row, and an images-only bundle says where to go', () => {
    render(<Harness rows={MANY} spy={vi.fn()} />);
    turnOn();
    expect(screen.queryByRole('checkbox', { name: /Ảnh trong gói/ })).toBeNull();
    cleanup();
    const spy = vi.fn();
    render(<Harness rows={[{ strategy: 'images', paths: ['a.png'] }]} start={{ on: true, choices: [] }} spy={spy} />);
    expect(screen.getByText(/Ảnh xem trước có đóng dấu chọn ở trang sửa/)).toBeTruthy();
    expect(last(spy)).toEqual({ on: false, choices: [] });
  });

  it('no ZIP yet: asks for one', () => {
    render(<Harness rows={undefined} spy={vi.fn()} />);
    turnOn();
    expect(screen.getByText(/Chọn gói \.zip để xem/)).toBeTruthy();
  });

  it('a bundle with nothing to preview says so and turns the switch off', () => {
    const spy = vi.fn();
    render(<Harness rows={[]} start={{ on: true, choices: [] }} spy={spy} />);
    expect(screen.getByText(/Gói này không có nội dung xem trước được/)).toBeTruthy();
    expect(last(spy)).toEqual({ on: false, choices: [] });
  });

  it('an unreadable bundle offers no rows and points to the edit page', () => {
    render(<Harness rows="unreadable" start={{ on: true, choices: [] }} spy={vi.fn()} />);
    expect(screen.getByText(/Không đọc được danh sách file/)).toBeTruthy();
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('another ZIP drops choices that no longer exist and takes the new default when none is left', () => {
    const spy = vi.fn();
    const { rerender } = render(<Harness rows={DECK} spy={spy} />);
    turnOn();
    rerender(<Harness rows={[{ strategy: 'pdf', paths: ['x.pdf'] }]} spy={spy} />);
    expect(last(spy)).toEqual({ on: true, choices: [{ strategy: 'pdf', path: 'x.pdf' }] });
  });

  it('another ZIP keeps choices that still exist and adds nothing', () => {
    const spy = vi.fn();
    const { rerender } = render(<Harness rows={DECK} spy={spy} />);
    turnOn();
    const calls = spy.mock.calls.length;
    rerender(<Harness rows={[...DECK, { strategy: 'pdf', paths: ['x.pdf'] }]} spy={spy} />);
    expect(spy.mock.calls.length).toBe(calls);
  });

  it('turned on before the ZIP is read: the default pick applies when the rows arrive', () => {
    const spy = vi.fn();
    const { rerender } = render(<Harness rows={undefined} spy={spy} />);
    turnOn();
    expect(last(spy)).toEqual({ on: true, choices: [] });
    rerender(<Harness rows={DECK} spy={spy} />);
    expect(last(spy)).toEqual({ on: true, choices: [{ strategy: 'office', path: 'prova-smoke-deck/prova-smoke-deck.pptx' }] });
  });

  it('switching off clears the choices', () => {
    const spy = vi.fn();
    render(<Harness rows={DECK} spy={spy} />);
    turnOn();
    flip();
    expect(last(spy)).toEqual({ on: false, choices: [] });
  });
});
