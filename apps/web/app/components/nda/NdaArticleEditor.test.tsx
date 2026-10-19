import React, { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import { MAX_NDA_ARTICLES, type NdaArticle, type NdaTemplate } from '../../../lib/jobs';
import NdaArticleEditor from './NdaArticleEditor';

const TPL: NdaTemplate = {
  code: 'general-v2', name: 'Chung', articles: [
    { title: 'Thông tin mật', body: 'Mọi tài liệu.', locked: false },
    { title: 'Phạt vi phạm', body: 'Phạt %PENALTY%.', locked: true },
  ],
};

function Harness({ initial, onChange }: { initial: NdaArticle[]; onChange?: (a: NdaArticle[]) => void }) {
  const [articles, setArticles] = useState(initial);
  return (
    <NdaArticleEditor
      lang="VN"
      articles={articles}
      template={TPL}
      onChange={(a) => {
        setArticles(a);
        onChange?.(a);
      }}
    />
  );
}

const details = (n: number) => fireEvent.click(screen.getByRole('button', { name: `Xem chi tiết Điều ${n}` }));
const titles = () => screen.getAllByRole('listitem').map((li) => li.querySelector('span.truncate')?.textContent);

describe('NdaArticleEditor', () => {
  afterEach(cleanup);

  it('lists titles only; "Xem chi tiết" opens one article and "Thu gọn" closes it', () => {
    render(<Harness initial={TPL.articles} />);
    expect(titles()).toEqual(['Thông tin mật', 'Phạt vi phạm']);
    expect(screen.queryByText('Mọi tài liệu.')).toBeNull();
    expect(screen.queryByLabelText('Nội dung Điều 1')).toBeNull();
    details(1);
    expect((screen.getByLabelText('Nội dung Điều 1') as HTMLTextAreaElement).value).toBe('Mọi tài liệu.');
    expect(screen.getByRole('button', { name: 'Thu gọn Điều 1' }).getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Thu gọn Điều 1' }));
    expect(screen.queryByLabelText('Nội dung Điều 1')).toBeNull();
  });

  it('a locked article opens read-only, with no inputs and no remove button', () => {
    render(<Harness initial={TPL.articles} />);
    expect(screen.getByLabelText('Điều cố định')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Xoá điều 2' })).toBeNull();
    details(2);
    expect(screen.getByText('Phạt %PENALTY%.')).toBeTruthy();
    expect(screen.queryByLabelText('Tiêu đề Điều 2')).toBeNull();
  });

  it('edits, adds (opened), removes and moves articles; the open one follows its article; restore resets', () => {
    const onChange = vi.fn();
    render(<Harness initial={TPL.articles} onChange={onChange} />);
    details(1);
    fireEvent.change(screen.getByLabelText('Nội dung Điều 1'), { target: { value: 'Kể cả mã nguồn.' } });
    expect(onChange.mock.lastCall?.[0][0].body).toBe('Kể cả mã nguồn.');

    fireEvent.click(screen.getByRole('button', { name: 'Thêm điều' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByText('(Chưa có tiêu đề)')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Tiêu đề Điều 3'), { target: { value: 'Bổ sung' } }); // opened on add

    fireEvent.click(screen.getByRole('button', { name: 'Lên Điều 3' }));
    expect(onChange.mock.lastCall?.[0].map((a: NdaArticle) => a.title)).toEqual(['Thông tin mật', 'Bổ sung', 'Phạt vi phạm']);
    expect(titles()).toEqual(['Thông tin mật', 'Bổ sung', 'Phạt vi phạm']);
    expect((screen.getByLabelText('Tiêu đề Điều 2') as HTMLInputElement).value).toBe('Bổ sung'); // still open after the move

    fireEvent.click(screen.getByRole('button', { name: 'Xoá điều 2' }));
    expect(titles()).toEqual(['Thông tin mật', 'Phạt vi phạm']);
    expect(screen.queryByLabelText('Tiêu đề Điều 2')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Khôi phục mẫu' }));
    expect(onChange.mock.lastCall?.[0]).toEqual(TPL.articles);
    expect(screen.queryByLabelText('Nội dung Điều 1')).toBeNull();
  });

  it('shows the 20-article limit and, once opened, the 3000-character counter', () => {
    const many = Array.from({ length: MAX_NDA_ARTICLES }, (_, i) => ({ title: `Mục ${i}`, body: 'x', locked: false }));
    render(<Harness initial={many} />);
    expect(screen.getByText(`Các điều khoản (${MAX_NDA_ARTICLES}/${MAX_NDA_ARTICLES})`)).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Thêm điều' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('Tối đa 20 điều.')).toBeTruthy();
    details(1);
    expect(screen.getByText('1/3000')).toBeTruthy();
  });

  it('a validation message shows on its article even while it is collapsed', () => {
    render(<NdaArticleEditor lang="VN" articles={TPL.articles} onChange={vi.fn()} errors={{ 'nda_articles[0].body': 'Chứa ký tự định dạng ẩn' }} />);
    expect(screen.getByText('Chứa ký tự định dạng ẩn')).toBeTruthy();
    expect(screen.queryByLabelText('Nội dung Điều 1')).toBeNull();
  });
});
