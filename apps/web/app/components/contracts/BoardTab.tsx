'use client';
// The "Bảng task" tab of a signed contract (plan 2026-10-21-dot2-phan-b, B1, B9, B14): the freelancer
// creates the board from a template and edits it; the client and moderators read the progress and the
// whole board.
import React, { useState } from 'react';

import { errorMessage } from '../../../lib/api';
import { TEMPLATES, useBoard, useBoardMutations, type BoardTemplate } from '../../../lib/boards';
import type { Contract } from '../../../lib/contracts';
import BoardProgress, { BoardActivity } from './BoardProgress';
import BoardView from './BoardView';
import styles from './board.module.css';

type Lang = 'VN' | 'EN';

const CARD = 'p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#121824] border border-slate-200/80 dark:border-slate-800 text-left space-y-4';
const TEMPLATE_LABEL: Record<BoardTemplate, [string, string]> = {
  code: ['Code: Việc cần làm → Đang làm → Review → Xong', 'Code: To do → In progress → Review → Done'],
  uiux: ['UI/UX: Ý tưởng → Phác thảo → Chỉnh sửa → Duyệt', 'UI/UX: Ideas → Sketch → Revise → Approved'],
  assets: ['Nội dung / tài sản: Nội dung → Thiết kế → Hoàn thiện → Xong', 'Content / assets: Content → Design → Polish → Done'],
};

/** progress: the contract's progress panel, shown under the timeline (or under the picker before a board exists). */
export default function BoardTab({ lang, contract, myRole, progress }: { lang: Lang; contract: Contract; myRole: 'client' | 'freelancer' | 'moderator'; progress?: React.ReactNode }) {
  const t = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const { data: view } = useBoard(contract.id);
  if (!view) return <p className="text-xs text-text-muted">{t('Đang tải bảng task…', 'Loading the task board…')}</p>;
  if (!view.board) {
    return (
      <>
        {myRole === 'freelancer' && !view.locked ? (
          <Picker lang={lang} contractId={contract.id} suggested={view.suggested_template} />
        ) : (
          <p className="text-xs text-text-muted">{t('Freelancer chưa tạo bảng task.', 'The freelancer has not created a task board yet.')}</p>
        )}
        {progress}
      </>
    );
  }
  return (
    <div className={styles.workspace}>
      <div className={styles.workMain}>
        <BoardProgress lang={lang} summary={view.summary} columns={view.columns} />
        <BoardView lang={lang} view={view} readOnly={myRole !== 'freelancer'} />
      </div>
      <BoardActivity lang={lang} summary={view.summary} timeline={view.timeline}>
        {progress}
      </BoardActivity>
    </div>
  );
}

function Picker({ lang, contractId, suggested }: { lang: Lang; contractId: string; suggested: BoardTemplate }) {
  const t = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const { create } = useBoardMutations();
  const [template, setTemplate] = useState<BoardTemplate>(suggested);
  const [error, setError] = useState('');
  const submit = async () => {
    setError('');
    try {
      await create.mutateAsync({ contractId, template, lang });
    } catch (err) {
      setError(errorMessage(err, lang));
    }
  };
  return (
    <div className={CARD}>
      <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">{t('Tạo bảng task cho hợp đồng này', 'Create a task board for this contract')}</h3>
      <p className="text-xs text-text-muted">
        {t('Chọn mẫu cột để bắt đầu; sau đó bạn đổi tên, thêm hay xếp lại cột tuỳ ý. Client chỉ xem tiến độ.', 'Pick a column template to start; you can rename, add and reorder columns afterwards. The client only follows progress.')}
      </p>
      <label htmlFor="board-template" className="block text-[10px] font-extrabold text-text-muted uppercase tracking-wider">
        {t('Mẫu bảng', 'Board template')}
      </label>
      <select
        id="board-template"
        value={template}
        onChange={(e) => setTemplate(e.target.value as BoardTemplate)}
        className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500"
      >
        {TEMPLATES.map((id) => (
          <option key={id} value={id}>
            {TEMPLATE_LABEL[id][lang === 'VN' ? 0 : 1]}
            {id === suggested ? t(' (gợi ý)', ' (suggested)') : ''}
          </option>
        ))}
      </select>
      {error && (
        <p role="alert" className="text-[11px] font-bold text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
      <button
        type="button"
        disabled={create.isPending}
        onClick={submit}
        className="px-4 py-2 rounded-xl bg-brand-cobalt hover:opacity-90 text-white text-xs font-extrabold cursor-pointer disabled:opacity-50"
      >
        {t('Tạo bảng', 'Create board')}
      </button>
    </div>
  );
}
