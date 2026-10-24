'use client';
// The columns and cards of a task board (plan 2026-10-21-dot2-phan-b, B3–B6, B15). The freelancer edits:
// drag a card between columns or inside one, drag a column, ←/→ buttons on each card for the keyboard
// and phones. Everyone else, and everyone once the contract is cancelled, reads. Drag and drop is the
// browser's own (draggable, dragstart, dragover, drop): no library.
import React, { useRef, useState } from 'react';
import { CalendarDays, Check, CircleAlert, CircleCheck, ListChecks, MoreHorizontal, Pencil, Plus, Search, Trash2 } from 'lucide-react';

import { ApiError, errorMessage } from '../../../lib/api';
import {
  BOARD_LIMITS,
  LABEL_COLORS,
  useBoardMutations,
  validateColumnName,
  type BoardCard,
  type BoardColumn,
  type BoardView as BoardViewData,
  type CardInput,
  type LabelColor,
} from '../../../lib/boards';
import { formatDeadline, vnToday } from '../../../lib/jobs';
import { Dialog, DIALOG_BTN } from '../project-ui';
import CardDialog, { LABEL_BG, labelName } from './CardDialog';
import styles from './board.module.css';

type Lang = 'VN' | 'EN';

const INPUT =
  'w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white';
const SMALL_BTN = 'px-2 py-1 rounded-lg text-[11px] font-bold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed';
const ERR = 'text-[11px] font-bold text-red-600 dark:text-red-400';

type Dragging = { kind: 'card'; id: string; column: string; index: number } | { kind: 'column'; id: string } | null;

export default function BoardView({ lang, view, readOnly }: { lang: Lang; view: BoardViewData; readOnly: boolean }) {
  const t = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const board = view.board!;
  const contractId = board.contract_id;
  const mut = useBoardMutations();
  const drag = useRef<Dragging>(null);
  const [lockedByServer, setLockedByServer] = useState(false);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [newColumn, setNewColumn] = useState('');
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [labelsOpen, setLabelsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [labelFilter, setLabelFilter] = useState<LabelColor | ''>('');
  const locked = view.locked || lockedByServer;
  const ro = readOnly || locked;

  /** Runs a write; a failure is shown, and BOARD_LOCKED turns the board read-only. */
  const run = async (fn: () => Promise<unknown>): Promise<boolean> => {
    setError('');
    try {
      await fn();
      return true;
    } catch (err) {
      if (err instanceof ApiError && err.code === 'BOARD_LOCKED') setLockedByServer(true);
      setError(errorMessage(err, lang));
      return false;
    }
  };

  const cols = view.columns;
  const allCards = [...cols.flatMap((c) => c.cards), ...view.archived];
  const openCard = allCards.find((c) => c.id === open);
  const today = vnToday(new Date());
  const matches = (card: BoardCard) => (!labelFilter || card.labels.includes(labelFilter)) && `${card.title} ${card.description}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase());

  const moveCard = (cardId: string, columnId: string, position: number) => run(() => mut.moveCard.mutateAsync({ contractId, cardId, columnId, position }));

  const dropOnCard = (col: BoardColumn, index: number) => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.kind !== 'card' || ro) return;
    // inside one column the dragged card leaves a gap above the drop point
    void moveCard(d.id, col.id, d.column === col.id && d.index < index ? index - 1 : index);
  };

  const dropOnColumn = (col: BoardColumn, index: number) => {
    const d = drag.current;
    drag.current = null;
    if (!d || ro) return;
    if (d.kind === 'card') void moveCard(d.id, col.id, col.cards.length);
    else if (d.id !== col.id) void run(() => mut.moveColumn.mutateAsync({ contractId, columnId: d.id, position: index }));
  };

  const step = (card: BoardCard, from: number, delta: -1 | 1) => {
    const to = cols[from + delta];
    if (to) void moveCard(card.id, to.id, to.cards.length);
  };

  const addCard = async (col: BoardColumn) => {
    const title = (drafts[col.id] ?? '').trim();
    if (!title) return;
    if (await run(() => mut.addCard.mutateAsync({ contractId, columnId: col.id, title }))) setDrafts((d) => ({ ...d, [col.id]: '' }));
  };

  const saveRename = async () => {
    if (!renaming) return;
    const bad = validateColumnName(renaming.name, lang);
    if (bad) return setError(bad);
    if (await run(() => mut.renameColumn.mutateAsync({ contractId, columnId: renaming.id, name: renaming.name.trim() }))) setRenaming(null);
  };

  const addColumn = async () => {
    const bad = validateColumnName(newColumn, lang);
    if (bad) return setError(bad);
    if (await run(() => mut.addColumn.mutateAsync({ contractId, name: newColumn.trim() }))) setNewColumn('');
  };

  return (
    <div className={styles.board}>
      {locked && (
        <p role="alert" className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-xs font-bold text-amber-800 dark:text-amber-300">
          {t('Hợp đồng đã kết thúc, bảng chỉ còn để xem.', 'The contract has ended; the board is read-only.')}
        </p>
      )}
      {error && !locked && (
        <p role="alert" className={ERR}>
          {error}
        </p>
      )}
        <div className={styles.boardToolbar}>
          <label className={styles.search}><Search size={16} aria-hidden="true" /><input type="search" aria-label={t('Tìm thẻ', 'Search cards')} placeholder={t('Tìm thẻ...', 'Search cards...')} value={search} onChange={(e) => setSearch(e.target.value)} /></label>
          <select className={styles.filter} aria-label={t('Lọc theo nhãn', 'Filter by label')} value={labelFilter} onChange={(e) => setLabelFilter(e.target.value as LabelColor | '')}>
            <option value="">{t('Tất cả nhãn', 'All labels')}</option>
            {LABEL_COLORS.map((color) => <option key={color} value={color}>{labelName(board.label_names, color, lang)}</option>)}
          </select>
          {!ro && <>
          {cols.length < BOARD_LIMITS.columns && (
            <div className={styles.addColumn}>
              <input aria-label={t('Tên cột mới', 'New column name')} placeholder={t('Tên cột mới', 'New column name')} className={INPUT} value={newColumn} onChange={(e) => setNewColumn(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void addColumn()} maxLength={BOARD_LIMITS.columnName} />
              <button type="button" onClick={addColumn} className={styles.primary}>
                <Plus size={15} aria-hidden="true" />{t('Thêm cột', 'Add column')}
              </button>
            </div>
          )}
          <button type="button" onClick={() => setLabelsOpen(true)} className={styles.labelNames}>
            {t('Tên nhãn', 'Label names')}
          </button>
          </>}
        </div>

      <div className={styles.columns} tabIndex={0} aria-label={t('Các cột của bảng task', 'Task board columns')}>
        {cols.map((col, ci) => (
          <section
            key={col.id}
            aria-label={col.name}
            data-testid={`column-${col.id}`}
            onDragOver={(e) => !ro && e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              dropOnColumn(col, ci);
            }}
            className={styles.column}
            data-tone={col.is_done ? 'done' : ['neutral', 'active', 'review'][ci % 3]}
          >
            <div
              data-testid={`column-head-${col.id}`}
              draggable={!ro && renaming?.id !== col.id}
              onDragStart={() => (drag.current = { kind: 'column', id: col.id })}
              className={styles.columnHead}
            >
              {renaming?.id === col.id ? (
                <input
                  aria-label={t('Tên cột', 'Column name')}
                  autoFocus
                  className={INPUT}
                  value={renaming.name}
                  onChange={(e) => setRenaming({ id: col.id, name: e.target.value })}
                  onKeyDown={(e) => (e.key === 'Enter' ? void saveRename() : e.key === 'Escape' && setRenaming(null))}
                />
              ) : (
                <h4>
                  <span className={styles.columnDot} aria-hidden="true" />{col.name} <span className={styles.columnCount}>{col.cards.length}</span>
                </h4>
              )}
              {!ro && (
                <div className={styles.columnActions}>
                  {renaming?.id === col.id ? (
                    <button type="button" className={SMALL_BTN} onClick={saveRename}>
                      {t('Lưu tên', 'Save name')}
                    </button>
                  ) : (
                    <button type="button" className={SMALL_BTN} aria-label={`${t('Đổi tên cột', 'Rename column')} ${col.name}`} onClick={() => setRenaming({ id: col.id, name: col.name })}>
                      <Pencil size={13} aria-hidden="true" />
                    </button>
                  )}
                  {!col.is_done && (
                    <>
                      <button
                        type="button"
                        className={SMALL_BTN}
                        aria-label={t(`Đặt ${col.name} làm cột Xong`, `Make ${col.name} the Done column`)}
                        onClick={() => void run(() => mut.markDone.mutateAsync({ contractId, columnId: col.id }))}
                      >
                        <Check size={13} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className={SMALL_BTN}
                        aria-label={`${t('Xoá cột', 'Delete column')} ${col.name}`}
                        onClick={() => void run(() => mut.deleteColumn.mutateAsync({ contractId, columnId: col.id }))}
                      >
                        <Trash2 size={13} aria-hidden="true" />
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>

            {!ro && (
              <div className={styles.addCard}>
                <input
                  aria-label={t(`Tiêu đề thẻ mới ở ${col.name}`, `New card title in ${col.name}`)}
                  placeholder={t('+ Thêm thẻ', '+ Add card')}
                  maxLength={BOARD_LIMITS.title}
                  value={drafts[col.id] ?? ''}
                  onChange={(e) => setDrafts((d) => ({ ...d, [col.id]: e.target.value }))}
                  onKeyDown={(e) => e.key === 'Enter' && void addCard(col)}
                />
                <button type="button" aria-label={t(`Thêm thẻ vào ${col.name}`, `Add a card to ${col.name}`)} onClick={() => void addCard(col)}><Plus size={16} aria-hidden="true" /></button>
              </div>
            )}
            {col.cards.map((card, i) => matches(card) ? (
              <article
                key={card.id}
                data-testid={`card-${card.id}`}
                draggable={!ro}
                onDragStart={(e) => {
                  e.stopPropagation();
                  drag.current = { kind: 'card', id: card.id, column: col.id, index: i };
                }}
                onDragOver={(e) => !ro && e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  dropOnCard(col, i);
                }}
                className={styles.taskCard}
                data-overdue={!col.is_done && !!card.due_date && card.due_date < today}
              >
                <div className={styles.cardHead}>
                  <button type="button" onClick={() => setOpen(card.id)} className={styles.cardTitle}>{card.title}</button>
                  <button type="button" onClick={() => setOpen(card.id)} className={styles.cardMore} aria-label={t(`Chi tiết thẻ “${card.title}”`, `Details of “${card.title}”`)}><MoreHorizontal size={17} aria-hidden="true" /></button>
                </div>
                {card.description && <p className={styles.description}>{card.description}</p>}
                {card.labels.length > 0 && (
                  <div className={styles.labels}>
                    {card.labels.map((l) => (
                      <span key={l} data-label={l}>{labelName(board.label_names, l, lang)}</span>
                    ))}
                  </div>
                )}
                <div className={styles.cardMeta}>
                  {card.due_date && (
                    <span className={!col.is_done && card.due_date < today ? 'text-red-600 dark:text-red-400' : ''}>
                      <CalendarDays size={15} aria-hidden="true" /><time dateTime={card.due_date}>{formatDeadline(card.due_date)}</time>
                    </span>
                  )}
                  {card.checklist.length > 0 && (
                    <span>
                      <ListChecks size={15} aria-hidden="true" />{card.checklist.filter((x) => x.done).length}/{card.checklist.length}
                    </span>
                  )}
                  {col.is_done ? <CircleCheck className={styles.doneIcon} size={16} aria-label={t('Đã hoàn thành', 'Completed')} /> : card.due_date && card.due_date < today && <CircleAlert className={styles.overdueIcon} size={16} aria-label={t('Thẻ quá hạn', 'Overdue card')} />}
                </div>
                {!ro && (
                  <div className={styles.cardMoves}>
                    <button
                      type="button"
                      className={SMALL_BTN}
                      disabled={ci === 0}
                      aria-label={t(`Chuyển “${card.title}” sang cột trái`, `Move “${card.title}” to the left column`)}
                      onClick={() => step(card, ci, -1)}
                    >
                      ←
                    </button>
                    <button
                      type="button"
                      className={SMALL_BTN}
                      disabled={ci === cols.length - 1}
                      aria-label={t(`Chuyển “${card.title}” sang cột phải`, `Move “${card.title}” to the right column`)}
                      onClick={() => step(card, ci, 1)}
                    >
                      →
                    </button>
                  </div>
                )}
              </article>
            ) : null)}
            {!col.cards.some(matches) && (search || labelFilter) && <p className={styles.empty}>{t('Không có thẻ phù hợp.', 'No matching cards.')}</p>}
          </section>
        ))}
      </div>

      {view.archived.length > 0 && (
        <details className="p-4 rounded-2xl bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800">
          <summary className="text-xs font-extrabold text-slate-900 dark:text-white cursor-pointer">
            {t(`Đã lưu trữ (${view.archived.length})`, `Archived (${view.archived.length})`)}
          </summary>
          <ul className="mt-2 space-y-1.5">
            {view.archived.map((card) => (
              <li key={card.id} className="flex items-center justify-between gap-2">
                <button type="button" onClick={() => setOpen(card.id)} className="text-left text-xs text-slate-700 dark:text-slate-300 break-words cursor-pointer">
                  {card.title}
                </button>
                {!ro && (
                  <button
                    type="button"
                    className={SMALL_BTN}
                    aria-label={t(`Khôi phục thẻ “${card.title}”`, `Restore the card “${card.title}”`)}
                    onClick={() => void run(() => mut.restoreCard.mutateAsync({ contractId, cardId: card.id }))}
                  >
                    {t('Khôi phục', 'Restore')}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}

      {openCard && (
        <CardDialog
          lang={lang}
          card={openCard}
          milestones={view.milestones}
          labelNames={board.label_names}
          readOnly={ro}
          onClose={() => setOpen(null)}
          onSave={(input: CardInput) => mut.updateCard.mutateAsync({ contractId, cardId: openCard.id, input }).catch(lockOn(setLockedByServer))}
          onArchive={() => mut.archiveCard.mutateAsync({ contractId, cardId: openCard.id }).catch(lockOn(setLockedByServer))}
          onRestore={() => mut.restoreCard.mutateAsync({ contractId, cardId: openCard.id }).catch(lockOn(setLockedByServer))}
        />
      )}

      {labelsOpen && (
        <LabelNamesDialog
          lang={lang}
          names={board.label_names}
          onClose={() => setLabelsOpen(false)}
          onSave={(names) => mut.setLabels.mutateAsync({ contractId, names }).catch(lockOn(setLockedByServer))}
        />
      )}
    </div>
  );
}

/** A dialog's own save failing with BOARD_LOCKED still turns the whole board read-only. */
const lockOn = (set: (v: boolean) => void) => (err: unknown): never => {
  if (err instanceof ApiError && err.code === 'BOARD_LOCKED') set(true);
  throw err;
};

function LabelNamesDialog({ lang, names, onClose, onSave }: { lang: Lang; names: Partial<Record<LabelColor, string>>; onClose: () => void; onSave: (n: Partial<Record<LabelColor, string>>) => Promise<unknown> }) {
  const t = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const [draft, setDraft] = useState<Partial<Record<LabelColor, string>>>({ ...names });
  const [error, setError] = useState('');
  const save = async () => {
    try {
      await onSave(draft);
      onClose();
    } catch (err) {
      setError(errorMessage(err, lang));
    }
  };
  return (
    <Dialog
      title={t('Tên nhãn', 'Label names')}
      onClose={onClose}
      actions={
        <>
          <button type="button" className={DIALOG_BTN.cancel} onClick={onClose}>
            {t('Đóng', 'Close')}
          </button>
          <button type="button" className={DIALOG_BTN.primary} onClick={save}>
            {t('Lưu', 'Save')}
          </button>
        </>
      }
    >
      <div className="space-y-2">
        {LABEL_COLORS.map((c) => (
          <div key={c} className="flex items-center gap-2">
            <span aria-hidden="true" className={`w-4 h-4 rounded-full shrink-0 ${LABEL_BG[c]}`} />
            <input
              aria-label={`${t('Tên nhãn', 'Label name')} ${labelName({}, c, lang)}`}
              maxLength={BOARD_LIMITS.labelName}
              className={INPUT}
              value={draft[c] ?? ''}
              onChange={(e) => setDraft((d) => ({ ...d, [c]: e.target.value }))}
            />
          </div>
        ))}
        {error && (
          <p role="alert" className={ERR}>
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}
