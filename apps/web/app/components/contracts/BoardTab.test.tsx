import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import { ApiError } from '../../../lib/api';
import type { BoardCard, BoardColumn, BoardView } from '../../../lib/boards';
import type { Contract } from '../../../lib/contracts';
import BoardTab from './BoardTab';

const m = vi.hoisted(() => ({ view: undefined as unknown as BoardView | undefined, calls: {} as Record<string, ReturnType<typeof vi.fn>> }));

vi.mock('../../../lib/boards', async (orig) => {
  const real = await orig<typeof import('../../../lib/boards')>();
  const names = ['create', 'setLabels', 'addColumn', 'renameColumn', 'moveColumn', 'markDone', 'deleteColumn', 'addCard', 'updateCard', 'moveCard', 'archiveCard', 'restoreCard'];
  for (const n of names) m.calls[n] = vi.fn();
  return {
    ...real,
    useBoard: () => ({ data: m.view }),
    useBoardMutations: () => Object.fromEntries(names.map((n) => [n, { mutateAsync: m.calls[n], isPending: false }])),
  };
});

const card = (id: string, columnId: string, position: number, over: Partial<BoardCard> = {}): BoardCard => ({
  id, contract_id: 'k1', column_id: columnId, position, title: `Thẻ ${id}`, description: '', due_date: null, labels: [], milestone_seq: null,
  archived_at: null, created_at: '2026-10-21T00:00:00Z', updated_at: '2026-10-21T00:00:00Z', checklist: [], ...over,
});
const column = (id: string, name: string, position: number, cards: BoardCard[], is_done = false): BoardColumn => ({
  id, contract_id: 'k1', name, position, is_done, cards,
});

function boardView(over: Partial<BoardView> = {}): BoardView {
  const columns = [
    column('col1', 'Việc cần làm', 0, [
      card('a', 'col1', 0, { checklist: [{ id: 'i1', card_id: 'a', position: 0, text: 'Bố cục', done: false, done_at: null }] }),
      card('b', 'col1', 1),
    ]),
    column('col2', 'Đang làm', 1, [card('c', 'col2', 0), card('d', 'col2', 1)]),
    column('col3', 'Xong', 2, [], true),
  ];
  return {
    board: { contract_id: 'k1', template: 'code', label_names: { red: 'Gấp' }, created_at: '', updated_at: '' },
    columns,
    archived: [],
    summary: { percent: 40, units_done: 2, units_total: 5, cards_per_column: { col1: 2, col2: 2, col3: 0 }, overdue: [] },
    timeline: [],
    locked: false,
    my_role: 'freelancer',
    suggested_template: 'uiux',
    milestones: [{ id: 'm1', seq: 1, title: 'Giai đoạn 1', amount_vnd: 5_000_000, due_date: '2030-01-01', review_days: 5, max_revisions: 2 }],
    milestone_progress: [{ seq: 1, percent: 0, units_total: 0 }],
    ...over,
  };
}

const contract = { id: 'k1', status: 'signed' } as Contract;
const show = (view: BoardView | undefined, role: 'freelancer' | 'client' | 'moderator' = 'freelancer', progress?: React.ReactNode) => {
  m.view = view;
  render(<BoardTab lang="VN" contract={contract} myRole={role} progress={progress} />);
};
const PROGRESS = <section aria-label="Tiến độ">Tiến độ</section>;

describe('BoardTab: no board yet', () => {
  beforeEach(() => Object.values(m.calls).forEach((f) => f.mockReset().mockResolvedValue({})));
  afterEach(cleanup);

  it('the freelancer picks a template (the suggested one is chosen) and creates the board', async () => {
    show(boardView({ board: null, columns: [] }));
    const select = screen.getByLabelText('Mẫu bảng') as HTMLSelectElement;
    expect(select.value).toBe('uiux');
    fireEvent.change(select, { target: { value: 'assets' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tạo bảng' }));
    await waitFor(() => expect(m.calls.create).toHaveBeenCalledWith({ contractId: 'k1', template: 'assets', lang: 'VN' }));
  });

  it('the client waits, and has no way to create one', () => {
    show(boardView({ board: null, columns: [], my_role: 'client' }), 'client');
    expect(screen.getByText('Freelancer chưa tạo bảng task.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Tạo bảng' })).toBeNull();
  });

  // the progress panel stays reachable before a board exists: the freelancer confirms the start plan there
  it('shows the progress panel under the picker', () => {
    show(boardView({ board: null, columns: [] }), 'freelancer', PROGRESS);
    expect(screen.getByLabelText('Mẫu bảng')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Tiến độ' })).toBeTruthy();
  });
});

describe('BoardTab: the freelancer edits', () => {
  beforeEach(() => Object.values(m.calls).forEach((f) => f.mockReset().mockResolvedValue({})));
  afterEach(cleanup);

  it('shows card descriptions and named labels, and filters cards without changing totals', () => {
    const v = boardView();
    v.columns[0].cards[0].description = 'Thiết kế luồng đăng ký';
    v.columns[0].cards[0].labels = ['red'];
    show(v);
    expect(within(screen.getByTestId('card-a')).getByText('Thiết kế luồng đăng ký')).toBeTruthy();
    expect(within(screen.getByTestId('card-a')).getByText('Gấp')).toBeTruthy();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Tìm thẻ' }), { target: { value: 'LUỒNG ĐĂNG KÝ' } });
    expect(screen.queryByTestId('card-b')).toBeNull();
    expect(screen.getByTestId('card-a')).toBeTruthy();
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('40');
    fireEvent.change(screen.getByRole('searchbox', { name: 'Tìm thẻ' }), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Lọc theo nhãn'), { target: { value: 'red' } });
    expect(screen.queryByTestId('card-b')).toBeNull();
    expect(screen.getByTestId('card-a')).toBeTruthy();
  });

  it('preserves server positions when dragging cards inside a filtered column', async () => {
    show(boardView({ columns: [column('col1', 'Việc cần làm', 0, [
      card('a', 'col1', 0), card('b', 'col1', 1, { labels: ['blue'] }), card('e', 'col1', 2, { labels: ['blue'] }),
    ])] }));
    fireEvent.change(screen.getByLabelText('Lọc theo nhãn'), { target: { value: 'blue' } });
    fireEvent.dragStart(screen.getByTestId('card-b'));
    fireEvent.drop(screen.getByTestId('card-e'));
    await waitFor(() => expect(m.calls.moveCard).toHaveBeenCalledWith({ contractId: 'k1', cardId: 'b', columnId: 'col1', position: 1 }));
  });

  it('dragging a card onto another column moves it to the bottom of that column', async () => {
    show(boardView());
    const tile = screen.getByTestId('card-a');
    expect(tile.getAttribute('draggable')).toBe('true');
    fireEvent.dragStart(tile);
    const target = screen.getByTestId('column-col2');
    fireEvent.dragOver(target);
    fireEvent.drop(target);
    await waitFor(() => expect(m.calls.moveCard).toHaveBeenCalledWith({ contractId: 'k1', cardId: 'a', columnId: 'col2', position: 2 }));
  });

  it('dropping on a card puts the dragged one before it; moving down inside a column counts the gap it leaves', async () => {
    show(boardView());
    fireEvent.dragStart(screen.getByTestId('card-a'));
    fireEvent.drop(screen.getByTestId('card-d')); // before d in another column: index 1
    await waitFor(() => expect(m.calls.moveCard).toHaveBeenLastCalledWith({ contractId: 'k1', cardId: 'a', columnId: 'col2', position: 1 }));
    fireEvent.dragStart(screen.getByTestId('card-c'));
    fireEvent.drop(screen.getByTestId('card-d')); // c is above d in the same column: index 1 - 1
    await waitFor(() => expect(m.calls.moveCard).toHaveBeenLastCalledWith({ contractId: 'k1', cardId: 'c', columnId: 'col2', position: 0 }));
  });

  it('dragging a column onto another moves it to that place', async () => {
    show(boardView());
    fireEvent.dragStart(screen.getByTestId('column-head-col1'));
    fireEvent.drop(screen.getByTestId('column-col2'));
    await waitFor(() => expect(m.calls.moveColumn).toHaveBeenCalledWith({ contractId: 'k1', columnId: 'col1', position: 1 }));
  });

  it('the → button moves a card to the next column, and is off in the last one (← in the first)', async () => {
    show(boardView({ columns: [
      column('col1', 'Việc cần làm', 0, [card('a', 'col1', 0)]),
      column('col2', 'Đang làm', 1, [card('c', 'col2', 0)]),
      column('col3', 'Xong', 2, [card('e', 'col3', 0)], true),
    ] }));
    fireEvent.click(screen.getByRole('button', { name: 'Chuyển “Thẻ a” sang cột phải' }));
    await waitFor(() => expect(m.calls.moveCard).toHaveBeenCalledWith({ contractId: 'k1', cardId: 'a', columnId: 'col2', position: 1 }));
    expect((screen.getByRole('button', { name: 'Chuyển “Thẻ e” sang cột phải' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Chuyển “Thẻ a” sang cột trái' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('deleting a column that still holds cards shows the server’s reason; the done column cannot be deleted', async () => {
    m.calls.deleteColumn.mockRejectedValue(new ApiError(409, 'COLUMN_NOT_EMPTY', 'x'));
    show(boardView());
    fireEvent.click(screen.getByRole('button', { name: 'Xoá cột Việc cần làm' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Chuyển hết thẻ sang cột khác trước');
    expect(screen.queryByRole('button', { name: 'Xoá cột Xong' })).toBeNull();
  });

  it('adds a column and a card', async () => {
    show(boardView());
    fireEvent.change(screen.getByLabelText('Tên cột mới'), { target: { value: 'QA' } });
    fireEvent.click(screen.getByRole('button', { name: 'Thêm cột' }));
    await waitFor(() => expect(m.calls.addColumn).toHaveBeenCalledWith({ contractId: 'k1', name: 'QA' }));
    fireEvent.change(screen.getByLabelText('Tiêu đề thẻ mới ở Đang làm'), { target: { value: 'Viết test' } });
    fireEvent.click(screen.getByRole('button', { name: 'Thêm thẻ vào Đang làm' }));
    await waitFor(() => expect(m.calls.addCard).toHaveBeenCalledWith({ contractId: 'k1', columnId: 'col2', title: 'Viết test' }));
  });

  it('opens a card, ticks a checklist item and saves the new checklist', async () => {
    show(boardView());
    fireEvent.click(screen.getByRole('button', { name: 'Thẻ a' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByLabelText('Xong: Bố cục'));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(m.calls.updateCard).toHaveBeenCalled());
    expect(m.calls.updateCard.mock.calls[0][0]).toEqual({
      contractId: 'k1',
      cardId: 'a',
      input: { title: 'Thẻ a', description: '', due_date: null, labels: [], milestone_seq: null, checklist: [{ id: 'i1', text: 'Bố cục', done: true }] },
    });
  });

  it('does not save a card the rules refuse, and says why', () => {
    show(boardView());
    fireEvent.click(screen.getByRole('button', { name: 'Thẻ a' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Tiêu đề'), { target: { value: ' ' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(m.calls.updateCard).not.toHaveBeenCalled();
    expect(within(dialog).getByText('Bắt buộc')).toBeTruthy();
  });

  it('archives a card from its dialog, then restores it from the archive', async () => {
    show(boardView());
    fireEvent.click(screen.getByRole('button', { name: 'Thẻ b' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Lưu trữ thẻ' }));
    await waitFor(() => expect(m.calls.archiveCard).toHaveBeenCalledWith({ contractId: 'k1', cardId: 'b' }));
    cleanup();
    show(boardView({ archived: [card('z', 'col1', 0, { archived_at: '2026-10-21T01:00:00Z' })] }));
    fireEvent.click(screen.getByText(/Đã lưu trữ \(1\)/));
    fireEvent.click(screen.getByRole('button', { name: 'Khôi phục thẻ “Thẻ z”' }));
    await waitFor(() => expect(m.calls.restoreCard).toHaveBeenCalledWith({ contractId: 'k1', cardId: 'z' }));
  });

  it('409 BOARD_LOCKED turns the board read-only with the explanation', async () => {
    m.calls.moveCard.mockRejectedValue(new ApiError(409, 'BOARD_LOCKED', 'x'));
    show(boardView());
    fireEvent.click(screen.getByRole('button', { name: 'Chuyển “Thẻ a” sang cột phải' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Hợp đồng đã kết thúc, bảng chỉ còn để xem');
    expect(screen.getByTestId('card-a').getAttribute('draggable')).not.toBe('true');
    expect(screen.queryByRole('button', { name: 'Thêm cột' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Chuyển “Thẻ a” sang cột phải' })).toBeNull();
  });

  it('a board the server already reports locked is read-only from the start', () => {
    show(boardView({ locked: true }));
    expect(screen.getByText('Hợp đồng đã kết thúc, bảng chỉ còn để xem.')).toBeTruthy();
    expect(screen.getByTestId('card-a').getAttribute('draggable')).not.toBe('true');
  });
});

describe('BoardTab: the client reads', () => {
  beforeEach(() => Object.values(m.calls).forEach((f) => f.mockReset().mockResolvedValue({})));
  afterEach(cleanup);

  const clientView = () =>
    boardView({
      my_role: 'client',
      summary: { percent: 40, units_done: 2, units_total: 5, cards_per_column: { col1: 2, col2: 2, col3: 0 },
        overdue: [{ card_id: 'a', column_id: 'col1', title: 'Thẻ a', due_date: '2026-10-01' }] },
      timeline: [
        { id: 'e1', contract_id: 'k1', actor_id: 'f1', action: 'card_done', card_id: 'c', data: { title: 'Thẻ c', from: 'Đang làm', to: 'Xong' }, at: '2026-10-21T02:00:00Z' },
        { id: 'e2', contract_id: 'k1', actor_id: 'f1', action: 'checklist_checked', card_id: 'a', data: { title: 'Thẻ a', checked: ['Bố cục'] }, at: '2026-10-21T01:00:00Z' },
      ],
    });

  // owner 10/11/2026: progress sits right under the timeline, in the board's right column; the board keeps its width
  it('puts the progress panel right under the timeline, in the right column', () => {
    show(clientView(), 'client', PROGRESS);
    const side = screen.getByRole('complementary', { name: 'Theo dõi bảng task' });
    const timeline = within(side).getByRole('region', { name: 'Dòng thời gian' });
    const progress = within(side).getByRole('region', { name: 'Tiến độ' });
    expect(timeline.compareDocumentPosition(progress) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('sees the progress, the cards per column, the overdue cards and the timeline', () => {
    show(clientView(), 'client');
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('40');
    expect(screen.getAllByText(/40%/).length).toBeGreaterThan(0);
    expect(screen.getByText('Quá hạn')).toBeTruthy();
    expect(screen.getAllByText(/Thẻ a/).length).toBeGreaterThan(0);
    expect(screen.getByText(/“Thẻ c” hoàn thành/)).toBeTruthy();
    expect(screen.getByText(/Bố cục/)).toBeTruthy();
  });

  it('has nothing to drag or edit, but can open a card read-only', () => {
    show(clientView(), 'client');
    expect(screen.getByTestId('card-a').getAttribute('draggable')).not.toBe('true');
    expect(screen.queryByRole('button', { name: 'Thêm cột' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Chuyển “Thẻ a”/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Xoá cột/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Thẻ a' }));
    const dialog = screen.getByRole('dialog');
    expect((within(dialog).getByLabelText('Tiêu đề') as HTMLInputElement).disabled).toBe(true);
    expect(within(dialog).queryByRole('button', { name: 'Lưu' })).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Đóng' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('an empty board reads "no cards yet" rather than 0%', () => {
    show(boardView({ my_role: 'client', summary: { percent: 0, units_done: 0, units_total: 0, cards_per_column: {}, overdue: [] } }), 'client');
    expect(screen.getByText('Chưa có thẻ')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Thẻ quá hạn' }).textContent).toContain('Không có thẻ quá hạn.');
    expect(screen.getByRole('region', { name: 'Dòng thời gian' }).textContent).toContain('Chưa có hoạt động.');
  });

  it('lets the client search and filter while retaining read-only permissions', () => {
    show(clientView(), 'client');
    fireEvent.change(screen.getByRole('searchbox', { name: 'Tìm thẻ' }), { target: { value: 'Thẻ a' } });
    expect(screen.queryByTestId('card-b')).toBeNull();
    expect(screen.getByTestId('card-a').getAttribute('draggable')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: 'Chi tiết thẻ “Thẻ a”' }));
    expect((within(screen.getByRole('dialog')).getByLabelText('Tiêu đề') as HTMLInputElement).disabled).toBe(true);
    expect(within(screen.getByRole('dialog')).queryByRole('button', { name: 'Lưu' })).toBeNull();
  });
});
