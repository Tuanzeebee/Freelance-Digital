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

const titles = () => screen.getAllByRole('listitem').map((li) => (li.querySelector('input') as HTMLInputElement | null)?.value ?? li.textContent);

describe('NdaArticleEditor', () => {
  afterEach(cleanup);

  it('a locked article has no inputs and no remove button', () => {
    render(<Harness initial={TPL.articles} />);
    expect(screen.queryByLabelText('Tiêu đề Điều 2')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Xoá điều 2' })).toBeNull();
    expect(screen.getByText('Phạt %PENALTY%.')).toBeTruthy();
    expect(screen.getByLabelText('Tiêu đề Điều 1')).toBeTruthy();
  });

  it('edits, adds, removes and moves articles; "Khôi phục mẫu" restores the template', () => {
    const onChange = vi.fn();
    render(<Harness initial={TPL.articles} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('Nội dung Điều 1'), { target: { value: 'Kể cả mã nguồn.' } });
    expect(onChange.mock.lastCall?.[0][0].body).toBe('Kể cả mã nguồn.');

    fireEvent.click(screen.getByRole('button', { name: 'Thêm điều' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    fireEvent.change(screen.getByLabelText('Tiêu đề Điều 3'), { target: { value: 'Bổ sung' } });

    fireEvent.click(screen.getByRole('button', { name: 'Lên Điều 3' }));
    expect(onChange.mock.lastCall?.[0].map((a: NdaArticle) => a.title)).toEqual(['Thông tin mật', 'Bổ sung', 'Phạt vi phạm']);
    expect(titles()[1]).toBe('Bổ sung');

    fireEvent.click(screen.getByRole('button', { name: 'Xoá điều 2' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(2);

    fireEvent.click(screen.getByRole('button', { name: 'Khôi phục mẫu' }));
    expect(onChange.mock.lastCall?.[0]).toEqual(TPL.articles);
  });

  it('shows the 20-article limit and the 3000-character counter', () => {
    const many = Array.from({ length: MAX_NDA_ARTICLES }, (_, i) => ({ title: `Điều ${i}`, body: 'x', locked: false }));
    render(<Harness initial={many} />);
    expect(screen.getByText(`Các điều khoản (${MAX_NDA_ARTICLES}/${MAX_NDA_ARTICLES})`)).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Thêm điều' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('Tối đa 20 điều.')).toBeTruthy();
    expect(screen.getAllByText('1/3000').length).toBe(MAX_NDA_ARTICLES);
  });

  it('shows the validation message under its article', () => {
    render(<NdaArticleEditor lang="VN" articles={TPL.articles} onChange={vi.fn()} errors={{ 'nda_articles[0].body': 'Chứa ký tự định dạng ẩn' }} />);
    expect(screen.getByText('Chứa ký tự định dạng ẩn')).toBeTruthy();
  });
});
