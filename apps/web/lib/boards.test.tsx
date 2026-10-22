import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { boardKeys, LABEL_COLORS, TEMPLATES, useBoard, useBoardMutations, validateCard, type BoardView, type CardInput } from './boards';

const m = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('./api', () => ({ api: m.api }));

// 21/10/2026 23:30 in Vietnam: "today" there is the 21st.
const NOW = new Date('2026-10-21T16:30:00Z');
const ZWSP = String.fromCodePoint(0x200b);
const RLO = String.fromCodePoint(0x202e);

const good = (): CardInput => ({
  title: 'Làm trang chủ',
  description: 'Mô tả\nnhiều dòng',
  due_date: '2026-10-30',
  labels: ['red', 'blue'],
  milestone_seq: 2,
  checklist: [{ text: 'Bố cục', done: false }, { text: 'Màu sắc', done: true }],
});

describe('constants', () => {
  it('six colours and three templates, as the server', () => {
    expect(LABEL_COLORS).toEqual(['red', 'orange', 'yellow', 'green', 'blue', 'purple']);
    expect(TEMPLATES).toEqual(['code', 'uiux', 'assets']);
  });
});

describe('validateCard', () => {
  it('accepts a good card', () => {
    expect(validateCard(good(), NOW, 2, 'VN')).toEqual({});
  });

  const cases: [string, (c: CardInput) => void, string | null][] = [
    ['title 120', (c) => (c.title = 'a'.repeat(120)), null],
    ['title 121', (c) => (c.title = 'a'.repeat(121)), 'title'],
    ['empty title', (c) => (c.title = '  '), 'title'],
    ['zero-width space in title', (c) => (c.title = `a${ZWSP}b`), 'title'],
    ['description 4000', (c) => (c.description = 'a'.repeat(4000)), null],
    ['description 4001', (c) => (c.description = 'a'.repeat(4001)), 'description'],
    ['RLO in description', (c) => (c.description = `a${RLO}b`), 'description'],
    ['30 checklist items', (c) => (c.checklist = Array.from({ length: 30 }, () => ({ text: 'x', done: false }))), null],
    ['31 checklist items', (c) => (c.checklist = Array.from({ length: 31 }, () => ({ text: 'x', done: false }))), 'checklist'],
    ['checklist item 201', (c) => (c.checklist[1].text = 'a'.repeat(201)), 'checklist.1.text'],
    ['empty checklist item', (c) => (c.checklist[0].text = ' '), 'checklist.0.text'],
    ['ZWSP in checklist item', (c) => (c.checklist[1].text = `a${ZWSP}`), 'checklist.1.text'],
    ['due long past is kept', (c) => (c.due_date = '2020-01-01'), null],
    ['due on the last day', (c) => (c.due_date = '2028-10-20'), null],
    ['due one day too far', (c) => (c.due_date = '2028-10-21'), 'due_date'],
    ['due not a date', (c) => (c.due_date = '30/10/2026'), 'due_date'],
    ['due 31 Feb', (c) => (c.due_date = '2026-02-31'), 'due_date'],
    ['no due date', (c) => (c.due_date = null), null],
    ['six labels', (c) => (c.labels = [...LABEL_COLORS]), null],
    ['duplicate label', (c) => (c.labels = ['red', 'red']), 'labels'],
    ['label pink', (c) => (c.labels = ['pink'] as unknown as CardInput['labels']), 'labels'],
    ['milestone 9 of 2', (c) => (c.milestone_seq = 9), 'milestone_seq'],
    ['milestone 0', (c) => (c.milestone_seq = 0), 'milestone_seq'],
    ['no milestone', (c) => (c.milestone_seq = null), null],
  ];
  it.each(cases)('%s', (_name, edit, field) => {
    const c = good();
    edit(c);
    const errs = validateCard(c, NOW, 2, 'VN');
    if (field === null) expect(errs).toEqual({});
    else expect(Object.keys(errs)).toContain(field);
  });

  it('a milestone on a contract with none', () => {
    expect(Object.keys(validateCard(good(), NOW, 0, 'EN'))).toContain('milestone_seq');
  });

  it('speaks the language asked for', () => {
    const c = good();
    c.title = '';
    expect(validateCard(c, NOW, 2, 'VN').title).toBe('Bắt buộc');
    expect(validateCard(c, NOW, 2, 'EN').title).toBe('Required');
  });
});

const view = (over: Partial<BoardView> = {}): BoardView => ({
  board: null,
  columns: [],
  archived: [],
  summary: { percent: 0, units_done: 0, units_total: 0, cards_per_column: {}, overdue: [] },
  timeline: [],
  locked: false,
  my_role: 'freelancer',
  suggested_template: 'code',
  milestones: [],
  milestone_progress: [],
  ...over,
});

describe('board hooks', () => {
  let qc: QueryClient;
  const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  beforeEach(() => {
    qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    m.api.mockReset();
  });
  afterEach(cleanup);

  it('useBoard polls every 15 seconds and waits for an id and for enabled', async () => {
    m.api.mockResolvedValue(view());
    const { result, rerender } = renderHook(({ id, on }) => useBoard(id, on), { wrapper, initialProps: { id: 'c1' as string | undefined, on: false } });
    expect(m.api).not.toHaveBeenCalled();
    rerender({ id: 'c1', on: true });
    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(m.api).toHaveBeenCalledWith('/contracts/c1/board');
    const q = qc.getQueryCache().find({ queryKey: boardKeys.detail('c1') });
    expect(q?.observers[0].options.refetchInterval).toBe(15_000);
    rerender({ id: undefined, on: true });
    expect(m.api).toHaveBeenCalledTimes(1);
  });

  it('a write puts the returned board in the cache and refreshes the contract lists', async () => {
    const next = view({ summary: { percent: 50, units_done: 1, units_total: 2, cards_per_column: {}, overdue: [] } });
    m.api.mockResolvedValue(next);
    const invalidate = vi.spyOn(qc, 'invalidateQueries');
    const { result } = renderHook(() => useBoardMutations(), { wrapper });
    await act(async () => {
      await result.current.moveCard.mutateAsync({ contractId: 'c1', cardId: 'k1', columnId: 'col2', position: 1 });
    });
    expect(m.api).toHaveBeenCalledWith('/contracts/c1/board/cards/k1/move', { body: { column_id: 'col2', position: 1 } });
    expect(qc.getQueryData(boardKeys.detail('c1'))).toBe(next);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['contracts'] });
  });

  it('each mutation calls its route', async () => {
    m.api.mockResolvedValue(view());
    const { result } = renderHook(() => useBoardMutations(), { wrapper });
    const c = 'c1';
    const calls: [() => Promise<unknown>, string, unknown][] = [
      [() => result.current.create.mutateAsync({ contractId: c, template: 'uiux', lang: 'VN' }), '/contracts/c1/board', { body: { template: 'uiux', lang: 'VN' } }],
      [() => result.current.setLabels.mutateAsync({ contractId: c, names: { red: 'Gấp' } }), '/contracts/c1/board/labels', { method: 'PUT', body: { red: 'Gấp' } }],
      [() => result.current.addColumn.mutateAsync({ contractId: c, name: 'QA' }), '/contracts/c1/board/columns', { body: { name: 'QA' } }],
      [() => result.current.renameColumn.mutateAsync({ contractId: c, columnId: 'x', name: 'QA2' }), '/contracts/c1/board/columns/x', { method: 'PUT', body: { name: 'QA2' } }],
      [() => result.current.moveColumn.mutateAsync({ contractId: c, columnId: 'x', position: 0 }), '/contracts/c1/board/columns/x/move', { body: { position: 0 } }],
      [() => result.current.markDone.mutateAsync({ contractId: c, columnId: 'x' }), '/contracts/c1/board/columns/x/done', { method: 'POST' }],
      [() => result.current.deleteColumn.mutateAsync({ contractId: c, columnId: 'x' }), '/contracts/c1/board/columns/x', { method: 'DELETE' }],
      [() => result.current.addCard.mutateAsync({ contractId: c, columnId: 'x', title: 'T' }), '/contracts/c1/board/cards', { body: { column_id: 'x', title: 'T' } }],
      [() => result.current.updateCard.mutateAsync({ contractId: c, cardId: 'k', input: good() }), '/contracts/c1/board/cards/k', { method: 'PUT', body: good() }],
      [() => result.current.archiveCard.mutateAsync({ contractId: c, cardId: 'k' }), '/contracts/c1/board/cards/k/archive', { method: 'POST' }],
      [() => result.current.restoreCard.mutateAsync({ contractId: c, cardId: 'k' }), '/contracts/c1/board/cards/k/restore', { method: 'POST' }],
    ];
    for (const [run, path, opts] of calls) {
      m.api.mockClear();
      await act(async () => {
        await run();
      });
      expect(m.api).toHaveBeenCalledWith(path, opts);
    }
  });

  it('a failed write refreshes that board so the screen shows what the server holds', async () => {
    m.api.mockRejectedValue(new Error('boom'));
    const invalidate = vi.spyOn(qc, 'invalidateQueries');
    const { result } = renderHook(() => useBoardMutations(), { wrapper });
    await act(async () => {
      await result.current.archiveCard.mutateAsync({ contractId: 'c1', cardId: 'k' }).catch(() => undefined);
    });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: boardKeys.detail('c1') });
  });
});
