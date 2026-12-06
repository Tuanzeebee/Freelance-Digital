'use client';

import React, { useEffect, useId, useState } from 'react';

import { defaultPick, type PreviewChoice, type PreviewRow } from '@/lib/previewDetect';
import { PREVIEW_NOTE, SITE_CONSENT, type PreviewStrategy } from '@/lib/previews';

import Dialog, { DIALOG_BTN } from '../project-ui/Dialog';

import styles from './upload-asset.module.css';
import { type Lang, t } from './ui';

/** What the seller asked for in the upload form: the switch and one choice per preview type. */
export interface UploadPreviewValue { on: boolean; choices: PreviewChoice[] }

const NAMES: Record<PreviewStrategy, [string, string]> = {
  office: ['Tài liệu văn phòng', 'Office document'],
  pdf: ['Tài liệu PDF', 'PDF document'],
  site: ['Bản chạy thử trang web', 'Live website preview'],
  workflow: ['Sơ đồ workflow n8n', 'n8n workflow diagram'],
  images: ['Ảnh trong gói', 'Images in the bundle'],
};
/** A preview type's name, as the form and the review section show it. */
export const previewTypeName = (lang: Lang, s: PreviewStrategy) => t(lang, ...NAMES[s]);
const FILE_LABEL: Record<PreviewStrategy, [string, string]> = {
  office: ['File tài liệu', 'Document file'],
  pdf: ['File PDF', 'PDF file'],
  site: ['Thư mục site', 'Site folder'],
  workflow: ['File workflow', 'Workflow file'],
  images: ['Ảnh', 'Images'],
};
const hint = (lang: Lang, s: PreviewStrategy): string => ({
  office: t(lang, 'Chuyển sang PDF rồi dựng 20 % số trang đầu, từ 1 đến 5 trang.', 'Converted to PDF, then the first 20 % of pages, 1 to 5.'),
  pdf: t(lang, 'Dựng 20 % số trang đầu, từ 1 đến 5 trang.', 'The first 20 % of pages, 1 to 5.'),
  site: t(lang, 'Người đã đăng nhập chạy thử trang trong khung cách ly, mỗi phiên 15 phút.', 'Signed-in people try the page in an isolated frame, 15 minutes per session.'),
  workflow: t(lang, 'Sơ đồ các bước, không chạy workflow.', 'A diagram of the steps; the workflow never runs.'),
  images: t(lang, 'Chọn ảnh ở trang sửa.', 'Pick the images from the edit page.'),
}[s]);

/** Choices that still exist in these rows (another ZIP was picked). */
const stillThere = (choices: PreviewChoice[], rows: PreviewRow[]) =>
  choices.filter((c) => rows.some((r) => r.strategy === c.strategy && r.paths.includes(c.path)));

/**
 * "Bản xem trước có đóng dấu" in the upload form (spec 2026-12-05 §3.1). Rows come from the ZIP's
 * listing in the browser; `undefined` = no ZIP yet, 'unreadable' = its directory could not be read.
 * Turning it on asks first: the previews are created with auto_publish and the server publishes
 * each as soon as it is built, with no review step (useUploadPreviews). A site is a choice only once its own consent is ticked. Images need a
 * pick of the seller's own, so they stay on the edit page.
 */
export function UploadPreviewChoice({ lang, rows, value, onChange, disabled }: {
  lang: Lang;
  rows: PreviewRow[] | 'unreadable' | undefined;
  value: UploadPreviewValue;
  onChange: (v: UploadPreviewValue) => void;
  disabled?: boolean;
}) {
  const id = useId();
  /** The switch that opened the publish confirmation (focus returns to it), or null when closed. */
  const [asking, setAsking] = useState<HTMLElement | null>(null);
  const usable = Array.isArray(rows) ? rows.filter((r) => r.strategy !== 'images') : rows;
  const imagesOnly = Array.isArray(rows) && rows.length > 0 && usable?.length === 0;
  const list = Array.isArray(usable) ? usable : [];
  const [siteWanted, setSiteWanted] = useState(false);
  const [siteRoot, setSiteRoot] = useState<string>();
  const siteChoice = value.choices.find((c) => c.strategy === 'site');
  const siteRow = list.find((r) => r.strategy === 'site');

  // A bundle with nothing to preview turns the switch off; another ZIP drops what is gone.
  useEffect(() => {
    if (!value.on || !Array.isArray(usable)) return;
    if (usable.length === 0) { onChange({ on: false, choices: [] }); return; }
    const kept = stillThere(value.choices, usable);
    if (kept.length === 0) { // switched on before this listing, or nothing of the old ZIP is left: its default
      const row = usable.find((r) => r.strategy === defaultPick(usable));
      const next = row ? [{ strategy: row.strategy, path: row.paths[0] }] : [];
      if (next.length || value.choices.length) onChange({ on: true, choices: next });
      return;
    }
    if (kept.length !== value.choices.length) onChange({ on: true, choices: kept });
  }, [rows]); // eslint-disable-line react-hooks/exhaustive-deps -- reacts to a new listing only

  const chosen = (s: PreviewStrategy) => value.choices.find((c) => c.strategy === s);
  const set = (s: PreviewStrategy, path: string | undefined) =>
    onChange({ on: true, choices: [...value.choices.filter((c) => c.strategy !== s), ...(path ? [{ strategy: s, path }] : [])] });

  const toggle = (e: React.MouseEvent<HTMLElement>) => {
    if (value.on) { onChange({ on: false, choices: [] }); setSiteWanted(false); return; }
    setAsking(e.currentTarget);
  };
  const turnOn = () => {
    setAsking(null);
    const pick = defaultPick(list);
    const row = list.find((r) => r.strategy === pick);
    onChange({ on: true, choices: row ? [{ strategy: row.strategy, path: row.paths[0] }] : [] });
  };

  const consent = (agreed: boolean) => set('site', agreed ? (siteRoot && siteRow?.paths.includes(siteRoot) ? siteRoot : siteRow?.paths[0]) : undefined);

  return (
    <div className={styles.previewChoice}>
      <div className={styles.previewSwitchRow}>
        <span id={`${id}-sw`} className={styles.previewSwitchLabel}>
          {t(lang, 'Tạo bản xem trước khi gói qua kiểm định', 'Make previews once the bundle passes its checks')}
        </span>
        <button type="button" role="switch" aria-checked={value.on} aria-labelledby={`${id}-sw`} disabled={disabled}
          className={styles.previewSwitch} onClick={toggle} />
      </div>
      <p className={styles.sectionIntro}>
        {t(lang, 'Người mua xem thử nội dung có đóng dấu. Bản xem trước tự công khai khi dựng xong; bạn ẩn hoặc xoá được ở trang sửa.',
          'Buyers get a watermarked look at the content. Previews are published as soon as they are built; you can hide or delete them from the edit page.')}
      </p>

      {value.on && rows === undefined && <p className={styles.previewNote}>{t(lang, 'Chọn gói .zip để xem các loại có thể tạo.', 'Pick the .zip to see what can be previewed.')}</p>}
      {rows === 'unreadable' && <p className={styles.previewNote} data-tone="warn">{t(lang,
        'Không đọc được danh sách file của gói trên trình duyệt. Bạn vẫn tạo bản xem trước được ở trang sửa sau khi đăng.',
        'This browser could not read the bundle\'s file list. You can still make previews from the edit page after uploading.')}</p>}
      {imagesOnly && <p className={styles.previewNote}>{t(lang,
        'Ảnh xem trước có đóng dấu chọn ở trang sửa sau khi đăng.',
        'Watermarked image previews are picked from the edit page after uploading.')}</p>}
      {Array.isArray(rows) && rows.length === 0 && <p className={styles.previewNote}>{t(lang, 'Gói này không có nội dung xem trước được.', 'This bundle has nothing that can be previewed.')}</p>}

      {value.on && list.length > 0 && (
        <ul className={styles.previewRows}>
          {list.map((row) => {
            const site = row.strategy === 'site';
            const checked = site ? siteWanted || !!siteChoice : !!chosen(row.strategy);
            const path = (site ? siteChoice?.path ?? siteRoot : chosen(row.strategy)?.path) ?? row.paths[0];
            const rowId = `${id}-${row.strategy}`;
            return (
              <li key={row.strategy} className={styles.previewRow} data-checked={checked}>
                <label className={styles.previewRowHead}>
                  <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => {
                    if (site) { setSiteWanted(e.target.checked); if (!e.target.checked) set('site', undefined); return; }
                    set(row.strategy, e.target.checked ? path : undefined);
                  }} />
                  <span>{t(lang, ...NAMES[row.strategy])}</span>
                </label>
                <p className={styles.previewRowHint}>{hint(lang, row.strategy)}</p>
                {checked && row.strategy !== 'images' && (row.paths.length > 1 ? (
                  <select aria-label={t(lang, ...FILE_LABEL[row.strategy])} id={`${rowId}-path`} value={path} disabled={disabled}
                    className={styles.previewPath} onChange={(e) => {
                      if (site) { setSiteRoot(e.target.value); if (siteChoice) set('site', e.target.value); return; }
                      set(row.strategy, e.target.value);
                    }}>
                    {row.paths.map((p) => <option key={p} value={p}>{p}</option>)}
                  </select>
                ) : <p className={styles.previewPath} title={path}>{path}</p>)}
                {site && checked && (
                  <div className={styles.previewConsent}>
                    <p>{SITE_CONSENT[lang]}</p>
                    <label>
                      <input type="checkbox" checked={!!siteChoice} disabled={disabled} onChange={(e) => consent(e.target.checked)} />
                      <span>{t(lang, 'Tôi hiểu và đồng ý', 'I understand and agree')}</span>
                    </label>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {asking && (
        <Dialog title={t(lang, 'Tự công khai bản xem trước?', 'Publish previews automatically?')} onClose={() => setAsking(null)} returnFocusTo={asking}
          actions={<>
            <button type="button" className={DIALOG_BTN.cancel} onClick={() => setAsking(null)}>{t(lang, 'Huỷ', 'Cancel')}</button>
            <button type="button" className={DIALOG_BTN.primary} onClick={turnOn}>{t(lang, 'Bật và tự công khai', 'Turn on and publish')}</button>
          </>}>
          <p className="text-sm text-slate-600 dark:text-slate-300">{t(lang,
            'Khi gói qua kiểm định, Prova dựng bản xem trước có đóng dấu từ các file bạn chọn và công khai ngay khi dựng xong, không cần bạn xem lại trước. Bạn ẩn hoặc xoá chúng ở trang sửa bất cứ lúc nào.',
            'Once the bundle passes its checks, Prova builds watermarked previews from the files you pick and publishes them as soon as they are built, without a review first. You can hide or delete them from the edit page at any time.')}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">{PREVIEW_NOTE[lang]}</p>
        </Dialog>
      )}
    </div>
  );
}
