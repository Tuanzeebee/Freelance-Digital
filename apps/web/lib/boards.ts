'use client';
// Task boards of signed contracts (job-service, plan 2026-10-21-dot2-phan-b). Types follow the server
// JSON; validateCard mirrors services/job-service/internal/usecase/board.go with the same field keys,
// so a 400 from the server lands on the same input.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from './api';
import { contractKeys, type Milestone, type PartyRole } from './contracts';
import { addDays, vnToday } from './jobs';

type Lang = 'VN' | 'EN';

export const LABEL_COLORS = ['red', 'orange', 'yellow', 'green', 'blue', 'purple'] as const;
export type LabelColor = (typeof LABEL_COLORS)[number];

export const TEMPLATES = ['code', 'uiux', 'assets'] as const;
export type BoardTemplate = (typeof TEMPLATES)[number];

export interface Board {
  contract_id: string;
  template: BoardTemplate;
  /** Colour -> the name the freelancer gave it; a colour with no name is absent. */
  label_names: Partial<Record<LabelColor, string>>;
  created_at: string;
  updated_at: string;
}

export interface ChecklistItem {
  id: string;
  card_id: string;
  position: number;
  text: string;
  done: boolean;
  done_at: string | null;
}

export interface BoardCard {
  id: string;
  contract_id: string;
  column_id: string;
  position: number;
  title: string;
  description: string;
  /** YYYY-MM-DD */
  due_date: string | null;
  labels: LabelColor[];
  milestone_seq: number | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
  checklist: ChecklistItem[];
}

export interface BoardColumn {
  id: string;
  contract_id: string;
  name: string;
  position: number;
  is_done: boolean;
  cards: BoardCard[];
}

export interface OverdueCard {
  card_id: string;
  column_id: string;
  title: string;
  due_date: string;
}

export interface BoardSummary {
  percent: number;
  units_done: number;
  units_total: number;
  cards_per_column: Record<string, number>;
  overdue: OverdueCard[];
}

/** The timeline only carries card_created, card_moved, card_done and checklist_checked. */
export interface BoardEvent {
  id: string;
  contract_id: string;
  actor_id: string;
  action: string;
  card_id: string | null;
  data: { title?: string; column?: string; from?: string; to?: string; checked?: string[] };
  at: string;
}

export interface BoardView {
  /** null until the freelancer creates the board. */
  board: Board | null;
  columns: BoardColumn[];
  archived: BoardCard[];
  summary: BoardSummary;
  timeline: BoardEvent[];
  /** The contract is cancelled or terminated: read-only for both sides. */
  locked: boolean;
  my_role: PartyRole | 'moderator';
  suggested_template: BoardTemplate;
  milestones: Milestone[];
  /** One per milestone, in their order: the progress of the cards tagged with it (Đợt 3 B11). */
  milestone_progress: MilestoneProgress[];
}

export interface MilestoneProgress {
  seq: number;
  percent: number;
  units_total: number;
}

/** The milestones a replacement draft copies by default: those not done, and those without cards. */
export function defaultCopySeqs(progress: MilestoneProgress[]): number[] {
  return progress.filter((p) => p.percent < 100 || p.units_total === 0).map((p) => p.seq);
}

export interface ChecklistInput {
  id?: string | null;
  text: string;
  done: boolean;
}

export interface CardInput {
  title: string;
  description: string;
  due_date: string | null;
  labels: LabelColor[];
  milestone_seq: number | null;
  checklist: ChecklistInput[];
}

/** The card as the editor sends it back. */
export function cardInputOf(c: BoardCard): CardInput {
  return {
    title: c.title,
    description: c.description,
    due_date: c.due_date,
    labels: c.labels,
    milestone_seq: c.milestone_seq,
    checklist: c.checklist.map(({ id, text, done }) => ({ id, text, done })),
  };
}

// --- field rules

const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/;
const FORMAT = /\p{Cf}/u;
const runes = (s: string) => [...s.trim()].length;

function validDate(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toISOString().slice(0, 10) === s;
}

/** Limits of a board; the server holds the same numbers. */
export const BOARD_LIMITS = { columns: 6, columnName: 40, cards: 300, title: 120, description: 4000, checklist: 30, checklistText: 200, labelName: 30, dueDays: 730 };

export function validateCard(c: CardInput, now: Date, milestones: number, lang: Lang): Record<string, string> {
  const e: Record<string, string> = {};
  const fail = (k: string, vn: string, en: string) => {
    e[k] ??= lang === 'VN' ? vn : en;
  };
  const text = (k: string, v: string, lo: number, hi: number) => {
    const n = runes(v);
    if (CONTROL.test(v) || FORMAT.test(v)) fail(k, 'Chứa ký tự điều khiển hoặc ký tự định dạng ẩn', 'Contains control or invisible formatting characters');
    else if (n < lo) fail(k, 'Bắt buộc', 'Required');
    else if (n > hi) fail(k, `Tối đa ${hi} ký tự`, `At most ${hi} characters`);
  };
  text('title', c.title, 1, BOARD_LIMITS.title);
  text('description', c.description, 0, BOARD_LIMITS.description);
  if (c.checklist.length > BOARD_LIMITS.checklist) fail('checklist', `Tối đa ${BOARD_LIMITS.checklist} mục`, `At most ${BOARD_LIMITS.checklist} items`);
  c.checklist.forEach((it, i) => text(`checklist.${i}.text`, it.text, 1, BOARD_LIMITS.checklistText));
  const seen = new Set<string>();
  for (const l of c.labels) {
    if (!(LABEL_COLORS as readonly string[]).includes(l)) fail('labels', 'Màu nhãn không hợp lệ', 'Not a label colour');
    else if (seen.has(l)) fail('labels', 'Mỗi màu chỉ một lần', 'Each colour at most once');
    seen.add(l);
  }
  if (c.milestone_seq !== null && (!Number.isInteger(c.milestone_seq) || c.milestone_seq < 1 || c.milestone_seq > milestones)) {
    fail('milestone_seq', 'Chọn một milestone của hợp đồng', 'Pick one of the contract’s milestones');
  }
  if (c.due_date !== null) {
    if (!validDate(c.due_date)) fail('due_date', 'Ngày không hợp lệ', 'Not a valid date');
    else if (c.due_date > addDays(vnToday(now), BOARD_LIMITS.dueDays)) fail('due_date', `Muộn nhất ${BOARD_LIMITS.dueDays} ngày tới`, `At most ${BOARD_LIMITS.dueDays} days ahead`);
  }
  return e;
}

export function validateColumnName(name: string, lang: Lang): string | null {
  const n = runes(name);
  if (CONTROL.test(name) || FORMAT.test(name)) return lang === 'VN' ? 'Chứa ký tự điều khiển hoặc ký tự định dạng ẩn' : 'Contains control or invisible formatting characters';
  if (n < 1) return lang === 'VN' ? 'Bắt buộc' : 'Required';
  if (n > BOARD_LIMITS.columnName) return lang === 'VN' ? `Tối đa ${BOARD_LIMITS.columnName} ký tự` : `At most ${BOARD_LIMITS.columnName} characters`;
  return null;
}

// --- queries and mutations

export const boardKeys = {
  all: ['boards'] as const,
  detail: (contractId: string) => ['boards', 'detail', contractId] as const,
};

/** Polls every 15 seconds in case a pushed `board.changed` was lost. */
export function useBoard(contractId?: string, enabled = true) {
  return useQuery({
    queryKey: boardKeys.detail(contractId ?? ''),
    enabled: !!contractId && enabled,
    refetchInterval: 15_000,
    queryFn: () => api<BoardView>(`/contracts/${contractId}/board`),
  });
}

type Write<V extends { contractId: string }> = (v: V) => Promise<BoardView>;

/**
 * Every write returns the whole new board: it goes straight into the cache, and the contract lists (which
 * carry the percentage) are refreshed. A failed write reloads the board, so a screen that raced another
 * tab or a cancelled contract shows what the server holds.
 */
export function useBoardMutations() {
  const qc = useQueryClient();
  const useWrite = <V extends { contractId: string }>(fn: Write<V>) =>
    useMutation({
      mutationFn: fn,
      onSuccess: (view, v) => {
        qc.setQueryData(boardKeys.detail(v.contractId), view);
        return qc.invalidateQueries({ queryKey: contractKeys.all });
      },
      onError: (_err, v) => qc.invalidateQueries({ queryKey: boardKeys.detail(v.contractId) }),
    });
  const base = (c: string) => `/contracts/${c}/board`;
  return {
    create: useWrite((v: { contractId: string; template: BoardTemplate; lang: Lang }) =>
      api<BoardView>(base(v.contractId), { body: { template: v.template, lang: v.lang } })),
    setLabels: useWrite((v: { contractId: string; names: Partial<Record<LabelColor, string>> }) =>
      api<BoardView>(`${base(v.contractId)}/labels`, { method: 'PUT', body: v.names })),
    addColumn: useWrite((v: { contractId: string; name: string }) => api<BoardView>(`${base(v.contractId)}/columns`, { body: { name: v.name } })),
    renameColumn: useWrite((v: { contractId: string; columnId: string; name: string }) =>
      api<BoardView>(`${base(v.contractId)}/columns/${v.columnId}`, { method: 'PUT', body: { name: v.name } })),
    moveColumn: useWrite((v: { contractId: string; columnId: string; position: number }) =>
      api<BoardView>(`${base(v.contractId)}/columns/${v.columnId}/move`, { body: { position: v.position } })),
    markDone: useWrite((v: { contractId: string; columnId: string }) =>
      api<BoardView>(`${base(v.contractId)}/columns/${v.columnId}/done`, { method: 'POST' })),
    deleteColumn: useWrite((v: { contractId: string; columnId: string }) =>
      api<BoardView>(`${base(v.contractId)}/columns/${v.columnId}`, { method: 'DELETE' })),
    addCard: useWrite((v: { contractId: string; columnId: string; title: string }) =>
      api<BoardView>(`${base(v.contractId)}/cards`, { body: { column_id: v.columnId, title: v.title } })),
    updateCard: useWrite((v: { contractId: string; cardId: string; input: CardInput }) =>
      api<BoardView>(`${base(v.contractId)}/cards/${v.cardId}`, { method: 'PUT', body: v.input })),
    moveCard: useWrite((v: { contractId: string; cardId: string; columnId: string; position: number }) =>
      api<BoardView>(`${base(v.contractId)}/cards/${v.cardId}/move`, { body: { column_id: v.columnId, position: v.position } })),
    archiveCard: useWrite((v: { contractId: string; cardId: string }) =>
      api<BoardView>(`${base(v.contractId)}/cards/${v.cardId}/archive`, { method: 'POST' })),
    restoreCard: useWrite((v: { contractId: string; cardId: string }) =>
      api<BoardView>(`${base(v.contractId)}/cards/${v.cardId}/restore`, { method: 'POST' })),
  };
}
