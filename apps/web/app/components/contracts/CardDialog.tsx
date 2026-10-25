'use client';
// One board card in a dialog (plan 2026-10-21-dot2-phan-b, B4–B6): title, description, due date,
// milestone, label colours and a checklist. Read-only for the client and moderators, and for everyone
// once the contract is cancelled.
import React, { useState } from 'react';
import styles from './board.module.css';

import { ApiError, errorMessage } from '../../../lib/api';
import {
  BOARD_LIMITS,
  LABEL_COLORS,
  cardInputOf,
  validateCard,
  type Board,
  type BoardCard,
  type CardInput,
  type LabelColor,
} from '../../../lib/boards';
import type { Milestone } from '../../../lib/contracts';
import { Dialog, DIALOG_BTN } from '../project-ui';

type Lang = 'VN' | 'EN';

export const LABEL_BG: Record<LabelColor, string> = {
  red: 'bg-red-500',
  orange: 'bg-orange-500',
  yellow: 'bg-yellow-400',
  green: 'bg-emerald-500',
  blue: 'bg-blue-500',
  purple: 'bg-purple-500',
};

/** The name a board gave a colour, or the colour itself. */
export const labelName = (names: Board['label_names'], color: LabelColor, lang: Lang): string => {
  const own = names[color];
  if (own) return own;
  const fallback: Record<LabelColor, [string, string]> = {
    red: ['Đỏ', 'Red'], orange: ['Cam', 'Orange'], yellow: ['Vàng', 'Yellow'], green: ['Xanh lá', 'Green'], blue: ['Xanh dương', 'Blue'], purple: ['Tím', 'Purple'],
  };
  return fallback[color][lang === 'VN' ? 0 : 1];
};

const LABEL = 'block text-[10px] font-extrabold text-text-muted uppercase tracking-wider mb-1';
const INPUT =
  'w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white disabled:opacity-70';
const ERR = 'text-[11px] font-bold text-red-600 dark:text-red-400';

interface CardDialogProps {
  lang: Lang;
  card: BoardCard;
  milestones: Milestone[];
  labelNames: Board['label_names'];
  readOnly: boolean;
  onClose: () => void;
  /** Saves the edited card; rejects with the server's error. Absent when readOnly. */
  onSave?: (input: CardInput) => Promise<unknown>;
  /** Archives the card, or restores it when it is archived. Absent when readOnly. */
  onArchive?: () => Promise<unknown>;
  onRestore?: () => Promise<unknown>;
}

export default function CardDialog({ lang, card, milestones, labelNames, readOnly, onClose, onSave, onArchive, onRestore }: CardDialogProps) {
  const t = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const [input, setInput] = useState<CardInput>(() => cardInputOf(card));
  const [newItem, setNewItem] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const archived = card.archived_at !== null;
  const ro = readOnly || archived;
  const set = (patch: Partial<CardInput>) => setInput((x) => ({ ...x, ...patch }));

  const run = async (fn?: () => Promise<unknown>) => {
    if (!fn) return;
    setBusy(true);
    setError('');
    try {
      await fn();
      onClose();
    } catch (err) {
      const fields = err instanceof ApiError && err.code === 'VALIDATION_ERROR' ? (err.details as { fields?: Record<string, string> } | undefined)?.fields : undefined;
      if (fields) setErrors(fields);
      setError(errorMessage(err, lang));
    } finally {
      setBusy(false);
    }
  };

  const save = () => {
    const found = validateCard(input, new Date(), milestones.length, lang);
    setErrors(found);
    if (Object.keys(found).length === 0) void run(() => onSave!(input));
  };

  const addItem = () => {
    if (!newItem.trim() || input.checklist.length >= BOARD_LIMITS.checklist) return;
    set({ checklist: [...input.checklist, { text: newItem.trim(), done: false }] });
    setNewItem('');
  };
  const item = (i: number, patch: Partial<CardInput['checklist'][number]>) =>
    set({ checklist: input.checklist.map((x, k) => (k === i ? { ...x, ...patch } : x)) });

  const actions = (
    <>
      {!readOnly && !archived && onArchive && (
        <button type="button" disabled={busy} onClick={() => void run(onArchive)} className={DIALOG_BTN.cancel}>
          {t('Lưu trữ thẻ', 'Archive card')}
        </button>
      )}
      {!readOnly && archived && onRestore && (
        <button type="button" disabled={busy} onClick={() => void run(onRestore)} className={DIALOG_BTN.primary}>
          {t('Khôi phục thẻ', 'Restore card')}
        </button>
      )}
      <button type="button" onClick={onClose} className={DIALOG_BTN.cancel}>
        {t('Đóng', 'Close')}
      </button>
      {!ro && (
        <button type="button" disabled={busy} onClick={save} className={DIALOG_BTN.primary}>
          {t('Lưu', 'Save')}
        </button>
      )}
    </>
  );

  return (
    <Dialog title={card.title} onClose={onClose} actions={actions}>
      <div className={`${styles.cardEditor} space-y-4`}>
        <div>
          <label htmlFor="card-title" className={LABEL}>{t('Tiêu đề', 'Title')}</label>
          <input id="card-title" className={INPUT} disabled={ro} value={input.title} onChange={(e) => set({ title: e.target.value })} />
          {errors.title && <p className={ERR}>{errors.title}</p>}
        </div>
        <div>
          <label htmlFor="card-desc" className={LABEL}>{t('Mô tả', 'Description')}</label>
          <textarea id="card-desc" rows={3} className={INPUT} disabled={ro} value={input.description} onChange={(e) => set({ description: e.target.value })} />
          {errors.description && <p className={ERR}>{errors.description}</p>}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="card-due" className={LABEL}>{t('Hạn', 'Due date')}</label>
            <input id="card-due" type="date" className={INPUT} disabled={ro} value={input.due_date ?? ''} onChange={(e) => set({ due_date: e.target.value || null })} />
            {errors.due_date && <p className={ERR}>{errors.due_date}</p>}
          </div>
          <div>
            <label htmlFor="card-ms" className={LABEL}>Milestone</label>
            <select
              id="card-ms"
              className={INPUT}
              disabled={ro}
              value={input.milestone_seq ?? ''}
              onChange={(e) => set({ milestone_seq: e.target.value ? Number(e.target.value) : null })}
            >
              <option value="">{t('Không gắn', 'None')}</option>
              {milestones.map((ms) => (
                <option key={ms.seq} value={ms.seq}>{`${ms.seq}. ${ms.title}`}</option>
              ))}
            </select>
            {errors.milestone_seq && <p className={ERR}>{errors.milestone_seq}</p>}
          </div>
        </div>
        <fieldset>
          <legend className={LABEL}>{t('Nhãn', 'Labels')}</legend>
          <div className="flex flex-wrap gap-2">
            {LABEL_COLORS.map((color) => {
              const on = input.labels.includes(color);
              const name = labelName(labelNames, color, lang);
              return (
                <button
                  key={color}
                  type="button"
                  disabled={ro}
                  aria-pressed={on}
                  aria-label={name}
                  onClick={() => set({ labels: on ? input.labels.filter((l) => l !== color) : [...input.labels, color] })}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-bold cursor-pointer disabled:cursor-default ${
                    on ? 'border-slate-900 dark:border-white text-slate-900 dark:text-white' : 'border-slate-200 dark:border-slate-700 text-text-muted'
                  }`}
                >
                  <span aria-hidden="true" className={`w-3 h-3 rounded-full ${LABEL_BG[color]}`} />
                  {name}
                </button>
              );
            })}
          </div>
          {errors.labels && <p className={ERR}>{errors.labels}</p>}
        </fieldset>
        <fieldset className="space-y-1.5">
          <legend className={LABEL}>Checklist</legend>
          {input.checklist.map((it, i) => (
            <div key={it.id ?? `new-${i}`} className="flex items-center gap-2">
              <input type="checkbox" disabled={ro} aria-label={`${t('Xong', 'Done')}: ${it.text}`} checked={it.done} onChange={(e) => item(i, { done: e.target.checked })} />
              <input
                aria-label={`${t('Mục checklist', 'Checklist item')} ${i + 1}`}
                className={INPUT}
                disabled={ro}
                value={it.text}
                onChange={(e) => item(i, { text: e.target.value })}
              />
              {!ro && (
                <button
                  type="button"
                  aria-label={`${t('Xoá mục', 'Remove item')} ${i + 1}`}
                  onClick={() => set({ checklist: input.checklist.filter((_, k) => k !== i) })}
                  className="text-xs font-bold text-red-600 cursor-pointer"
                >
                  ×
                </button>
              )}
              {errors[`checklist.${i}.text`] && <span className={ERR}>{errors[`checklist.${i}.text`]}</span>}
            </div>
          ))}
          {errors.checklist && <p className={ERR}>{errors.checklist}</p>}
          {!ro && (
            <div className="flex gap-2">
              <input
                aria-label={t('Thêm mục checklist', 'New checklist item')}
                className={INPUT}
                value={newItem}
                onChange={(e) => setNewItem(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addItem())}
              />
              <button type="button" onClick={addItem} className={DIALOG_BTN.cancel}>
                {t('Thêm mục', 'Add item')}
              </button>
            </div>
          )}
        </fieldset>
        {archived && <p className="text-[11px] font-bold text-text-muted">{t('Thẻ này đã được lưu trữ.', 'This card is archived.')}</p>}
        {error && (
          <p role="alert" className={ERR}>
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}
