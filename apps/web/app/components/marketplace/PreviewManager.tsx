'use client';
// The seller's watermarked previews (PE-1 Part C, D-17 C-3/C-6): start from what the sealed bundle
// offers, tick the images (none pre-ticked), review every page or the whole diagram, publish only
// through a dialog that names what becomes public, hide again at any time.
import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, EyeOff, Info, PackageCheck, Trash2 } from 'lucide-react';

import { ApiError } from '@/lib/api';
import type { Asset } from '@/lib/assets';
import { formatBytes } from '@/lib/format';
import {
  MAX_PREVIEW_IMAGES, SITE_CONSENT, createPreview, createSitePreview, deletePreview, listPreviews, nodeLabel, previewCandidateUrl, previewErrorText,
  previewKeys, previewOptions, publishPreview, selectPreview, skippedText, toggleSelection, unpublishPreview,
  type Graph, type LabelMode, type PreviewOption, type PreviewStatus, type PreviewStrategy, type PreviewView, type SiteManifest,
} from '@/lib/previews';

import { AssetPages, KeyEnded, usePreviewKey } from './AssetPages';
import { SitePreview } from './SitePreview';
import { WorkflowGraph } from './WorkflowGraph';
import Dialog, { DIALOG_BTN } from '../project-ui/Dialog';
import { Button, Chip, Lang, Segmented, card, heading, t } from './ui';

const WORKING: PreviewStatus[] = ['SCANNING', 'QUEUED', 'RENDERING', 'MODERATING'];
const terminal = (p: PreviewView) => p.status === 'FAILED' || p.status === 'DISABLED';
const codeOf = (e: unknown) => (e instanceof ApiError ? e.code : (e as { code?: string } | null)?.code);

function workingText(lang: Lang, s?: PreviewStatus) {
  return {
    SCANNING: t(lang, 'Đang tìm ảnh trong gói', 'Looking for images in the bundle'),
    QUEUED: t(lang, 'Đang chờ dựng', 'Waiting to render'),
    RENDERING: t(lang, 'Đang dựng và đóng dấu', 'Rendering and watermarking'),
    MODERATING: t(lang, 'Đang kiểm duyệt nội dung', 'Checking content'),
  }[s as string] ?? '';
}

function Problem({ lang, error }: { lang: Lang; error: unknown }) {
  if (!error) return null;
  return <p role="alert" className="text-[13px] font-medium text-rose-700 dark:text-rose-300">{previewErrorText(lang, codeOf(error))}</p>;
}

export function PreviewManager({ lang, asset }: { lang: Lang; asset: Asset }) {
  const opts = useQuery({ queryKey: previewKeys.options(asset.id), queryFn: () => previewOptions(asset.id), retry: false });
  const list = useQuery({
    queryKey: previewKeys.list(asset.id),
    queryFn: () => listPreviews(asset.id),
    enabled: opts.isSuccess,
    retry: false,
    refetchInterval: (q) => ((q.state.data ?? []).some((p) => WORKING.includes(p.status!)) ? 4000 : false),
  });
  // 404 = previews switched off (or not this seller's asset): the section does not exist.
  if (opts.isPending || (opts.error instanceof ApiError && opts.error.status === 404)) return null;
  // images and workflow always have a block; pdf, office and site only while the server offers them (their flags)
  const offered: PreviewStrategy[] = ['images', 'workflow', ...(['pdf', 'office', 'site'] as const).filter((s) => opts.data?.some((o) => o.strategy === s))];

  return (
    <section className={`${card} p-6 space-y-5`} aria-labelledby="preview-manager-title">
      <div className="space-y-1">
        <h2 id="preview-manager-title" className={`text-base font-bold ${heading}`}>{t(lang, 'Bản xem trước có đóng dấu', 'Watermarked previews')}</h2>
        <p className="text-[13px] text-slate-600 dark:text-slate-400 leading-relaxed max-w-prose">
          {t(lang, 'Prova dựng bản xem trước từ chính gói đã niêm phong: ', 'Prova builds previews from the sealed bundle itself: ')}
          {kinds(lang, offered)}
          {t(lang, '. Không có gì được công khai cho tới khi bạn xem lại và xác nhận.', '. Nothing becomes public until you review it and confirm.')}
        </p>
        <p className="flex items-start gap-2 text-[12px] text-slate-500 leading-relaxed max-w-prose">
          <Info className="w-3.5 h-3.5 mt-0.5 shrink-0" strokeWidth={2} aria-hidden />
          {offered.includes('site')
            ? t(lang,
              'Gói HTML/CSS/JS: dùng Bản chạy thử bên dưới. Prova chỉ gửi các file tĩnh tới trình duyệt người xem trong một khung cách ly, không chạy máy chủ nào.',
              'HTML/CSS/JS bundles: use the live preview below. Prova only sends the static files to the viewer\'s browser in an isolated frame and runs no server.')
            : t(lang,
              'Gói HTML/CSS/JS: Prova không chạy mã của bạn để tự chụp màn hình. Hãy dùng mục Ảnh xem trước ở trên, hoặc đưa ảnh chụp màn hình vào gói.',
              'HTML/CSS/JS bundles: Prova does not run your code to take screenshots. Use Preview images above, or put screenshots in the bundle.')}
        </p>
      </div>
      {opts.error ? <Problem lang={lang} error={opts.error} /> : (
        <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
          {(['images', 'workflow', 'pdf', 'office', 'site'] as const).filter((s) => offered.includes(s)).map((s) => (
            <StrategyBlock key={s} lang={lang} asset={asset} strategy={s} option={opts.data?.find((o) => o.strategy === s)}
              previews={(list.data ?? []).filter((p) => p.strategy === s)} />
          ))}
        </div>
      )}
    </section>
  );
}

/** "watermarked image pages, pages of a PDF, or an n8n workflow diagram": what this seller can make. */
function kinds(lang: Lang, offered: PreviewStrategy[]): string {
  const names: Record<PreviewStrategy, [string, string]> = {
    images: ['trang ảnh có đóng dấu', 'watermarked image pages'],
    pdf: ['các trang của một file PDF', 'pages of a PDF'],
    office: ['các trang của một tài liệu văn phòng', 'pages of an Office document'],
    workflow: ['sơ đồ workflow n8n', 'an n8n workflow diagram'],
    site: ['bản chạy thử của một trang web tĩnh', 'a live preview of a static site'],
  };
  const list = (['images', 'pdf', 'office', 'workflow', 'site'] as const).filter((s) => offered.includes(s)).map((s) => t(lang, ...names[s]));
  return `${list.slice(0, -1).join(', ')}, ${t(lang, 'hoặc', 'or')} ${list[list.length - 1]}`;
}

function StrategyBlock({ lang, asset, strategy, option, previews }: {
  lang: Lang; asset: Asset; strategy: PreviewStrategy; option?: PreviewOption; previews: PreviewView[];
}) {
  const live = previews.find((p) => !terminal(p));
  const ended = [...previews].reverse().find(terminal);
  return (
    <div className="py-5 first:pt-0 last:pb-0 space-y-3">
      <h3 className={`text-sm font-bold ${heading}`}>
        {strategy === 'images' ? t(lang, 'Trang ảnh từ gói', 'Pages from bundled images')
          : strategy === 'pdf' ? t(lang, 'Trang PDF', 'PDF pages')
            : strategy === 'office' ? t(lang, 'Trang tài liệu văn phòng', 'Office document pages')
              : strategy === 'site' ? t(lang, 'Bản chạy thử trang web tĩnh', 'Live preview of a static site')
                : t(lang, 'Sơ đồ workflow n8n', 'n8n workflow diagram')}
      </h3>
      {live ? <LivePreview lang={lang} asset={asset} p={live} /> : (
        <>
          {ended && <Ended lang={lang} p={ended} />}
          {strategy === 'site' ? <SiteStarter lang={lang} asset={asset} option={option} /> : <Starter lang={lang} asset={asset} strategy={strategy} option={option} />}
        </>
      )}
    </div>
  );
}

function Ended({ lang, p }: { lang: Lang; p: PreviewView }) {
  return (
    <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/[0.07] border border-rose-200/70 dark:border-rose-500/20 text-[13px] text-rose-800 dark:text-rose-200 space-y-1">
      <p className="font-medium">
        {p.status === 'DISABLED'
          ? t(lang, 'Kiểm duyệt viên đã tắt bản xem trước này. Mọi liên kết xem đã bị thu hồi.', 'A moderator disabled this preview. Every viewing link was revoked.')
          : previewErrorText(lang, p.error_code)}
      </p>
      {p.bundle_version !== undefined && (
        <p className="text-[12px] opacity-80">{t(lang, 'Bản xem trước của phiên bản ', 'Preview of version ')}<span className="font-mono">v{p.bundle_version}</span></p>
      )}
    </div>
  );
}

const fileLabel = (lang: Lang, strategy: PreviewStrategy) =>
  strategy === 'pdf' ? t(lang, 'File PDF', 'PDF file') : strategy === 'office' ? t(lang, 'File tài liệu', 'Document file') : t(lang, 'File workflow', 'Workflow file');

function Starter({ lang, asset, strategy, option }: { lang: Lang; asset: Asset; strategy: PreviewStrategy; option?: PreviewOption }) {
  const qc = useQueryClient();
  const paths = option?.source_paths ?? [];
  const [path, setPath] = useState(paths[0] ?? '');
  const create = useMutation({
    mutationFn: () => createPreview(asset.id, strategy, strategy === 'images' ? undefined : path),
    onSettled: () => qc.invalidateQueries({ queryKey: previewKeys.list(asset.id) }),
  });
  if (!option?.count) {
    const why = skippedText(lang, option?.skipped);
    return (
      <p className="text-[13px] text-slate-500">
        {strategy === 'images'
          ? t(lang, 'Gói không có ảnh PNG, JPEG hoặc WebP dùng được.', 'The bundle has no usable PNG, JPEG or WebP image.')
          : strategy === 'pdf'
            ? t(lang, 'Gói không có file PDF dùng được (tối đa 10 MB).', 'The bundle has no usable PDF (10 MB at most).')
            : strategy === 'office'
              ? t(lang, 'Gói không có tài liệu PPTX, DOCX, XLSX, ODP, ODT, PPT hoặc DOC dùng được (tối đa 10 MB).',
                'The bundle has no usable PPTX, DOCX, XLSX, ODP, ODT, PPT or DOC document (10 MB at most).')
              : t(lang, 'Gói không có file .json nào.', 'The bundle has no .json file.')}
        {why && <> {t(lang, 'Bỏ qua: ', 'Skipped: ')}{why}.</>}
      </p>
    );
  }
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        {strategy !== 'images' && paths.length > 1 && (
          <label className="flex items-center gap-2 text-[13px]">
            <span className="text-slate-500">{fileLabel(lang, strategy)}</span>
            <select value={path} onChange={(e) => setPath(e.target.value)}
              aria-label={fileLabel(lang, strategy)}
              className="h-9 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-white/[0.04] px-2 font-mono text-[12px] max-w-[18rem]">
              {paths.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </label>
        )}
        <Button size="sm" variant="secondary" loading={create.isPending} onClick={() => create.mutate()}>
          {strategy === 'images'
            ? t(lang, `Chọn từ ${option.count} ảnh trong gói`, `Choose from ${option.count} bundled image${option.count > 1 ? 's' : ''}`)
            : strategy === 'pdf' || strategy === 'office'
              ? paths.length === 1 ? t(lang, `Dựng trang từ ${paths[0]}`, `Render pages from ${paths[0]}`) : t(lang, 'Dựng trang', 'Render pages')
            : paths.length === 1
              ? t(lang, `Dựng sơ đồ từ ${paths[0]}`, `Build the diagram from ${paths[0]}`)
              : t(lang, 'Dựng sơ đồ', 'Build the diagram')}
        </Button>
      </div>
      {strategy === 'pdf' && (
        <p className="text-[12px] text-slate-500">
          {t(lang, 'Prova dựng 20 % số trang đầu, ít nhất 1 và nhiều nhất 5 trang, trong một môi trường tách biệt. Bạn xem lại từng trang trước khi công khai.',
            'Prova renders the first 20 % of the pages, at least 1 and at most 5, in an isolated sandbox. You review every page before publishing.')}
        </p>
      )}
      {strategy === 'office' && (
        <p className="text-[12px] text-slate-500 max-w-prose">
          {t(lang, 'Prova chuyển tài liệu sang PDF bằng LibreOffice trong một môi trường tách biệt rồi dựng 20 % số trang đầu, ít nhất 1 và nhiều nhất 5 trang. Font và bố cục có thể khác bản gốc; macro không bao giờ chạy. Bạn xem lại từng trang trước khi công khai.',
            'Prova converts the document to PDF with LibreOffice in an isolated sandbox, then renders the first 20 % of the pages, at least 1 and at most 5. Fonts and layout can differ from the original; macros never run. You review every page before publishing.')}
        </p>
      )}
      {option.skipped && <p className="text-[12px] text-slate-500">{t(lang, 'Bỏ qua: ', 'Skipped: ')}{skippedText(lang, option.skipped)}.</p>}
      <Problem lang={lang} error={create.error} />
    </div>
  );
}

/**
 * The seller picks one folder holding index.html and must tick the opt-in naming the consequence
 * (spec 4.2) before anything is packaged; the server refuses any other consent version.
 */
function SiteStarter({ lang, asset, option }: { lang: Lang; asset: Asset; option?: PreviewOption }) {
  const qc = useQueryClient();
  const roots = option?.source_paths ?? [];
  const [root, setRoot] = useState(roots[0] ?? '');
  const [asking, setAsking] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [opener, setOpener] = useState<HTMLElement | null>(null);
  const create = useMutation({
    mutationFn: () => createSitePreview(asset.id, root),
    onSettled: () => { setAsking(false); setAgreed(false); qc.invalidateQueries({ queryKey: previewKeys.list(asset.id) }); },
  });
  if (!option?.count) {
    return <p className="text-[13px] text-slate-500">{t(lang, 'Gói không có thư mục nào chứa index.html.', 'The bundle has no folder holding an index.html.')}</p>;
  }
  const label = t(lang, 'Thư mục site', 'Site folder');
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-[13px]">
          <span className="text-slate-500">{label}</span>
          <select value={root} onChange={(e) => setRoot(e.target.value)} aria-label={label}
            className="h-9 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-white/[0.04] px-2 font-mono text-[12px] max-w-[18rem]">
            {roots.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        </label>
        <Button size="sm" variant="secondary" onClick={(e) => { setOpener(e.currentTarget); setAsking(true); }}>
          <PackageCheck className="w-3.5 h-3.5" strokeWidth={2} aria-hidden />{t(lang, 'Đóng gói bản chạy thử…', 'Package the live preview…')}
        </Button>
      </div>
      <p className="text-[12px] text-slate-500 max-w-prose">
        {t(lang, 'Prova chỉ sao chép file tĩnh (HTML, CSS, JS, ảnh, font, media, WebAssembly) của thư mục, không chạy mã nào. File ẩn, khoá, source map và loại file khác bị bỏ ra; mỗi file được quét mã độc. Tối đa 2.000 file và 50 MB.',
          'Prova only copies the folder\'s static files (HTML, CSS, JS, images, fonts, media, WebAssembly) and runs no code. Hidden files, keys, source maps and other types are left out; every file is scanned for malware. At most 2,000 files and 50 MB.')}
      </p>
      <Problem lang={lang} error={create.error} />
      {asking && (
        <Dialog
          title={t(lang, `Đóng gói bản chạy thử từ ${root}?`, `Package a live preview from ${root}?`)}
          onClose={() => { setAsking(false); setAgreed(false); }}
          returnFocusTo={opener}
          actions={<>
            <button type="button" className={DIALOG_BTN.cancel} onClick={() => { setAsking(false); setAgreed(false); }}>{t(lang, 'Huỷ', 'Cancel')}</button>
            <button type="button" className={DIALOG_BTN.primary} disabled={!agreed || create.isPending} onClick={() => create.mutate()}>{t(lang, 'Đóng gói', 'Package')}</button>
          </>}
        >
          <div className="space-y-3 text-[13px] text-slate-600 dark:text-slate-300">
            <p className="font-semibold text-slate-900 dark:text-white">{SITE_CONSENT[lang]}</p>
            <p>{t(lang, 'Sau khi đóng gói, bạn xem lại danh sách file và chạy thử trước khi công khai. Chỉ người đã đăng nhập mới mở được, mỗi phiên 15 phút.',
              'Once packaged, you review the file list and try it before publishing. Only signed-in people can open it, 15 minutes per session.')}</p>
            <label className="flex items-start gap-2 cursor-pointer">
              <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5 w-4 h-4 accent-[#0052FF] cursor-pointer" />
              <span>{t(lang, 'Tôi hiểu và đồng ý', 'I understand and agree')}</span>
            </label>
          </div>
        </Dialog>
      )}
    </div>
  );
}

/** What a packaged site ships and what it left out, then the site itself for the owner to try. */
function SiteReview({ lang, asset, p }: { lang: Lang; asset: Asset; p: PreviewView }) {
  const m = p.review_graph as SiteManifest | undefined;
  const files = m?.files ?? [];
  const bytes = files.reduce((n, f) => n + f.size, 0);
  return (
    <div className="space-y-3">
      <p className="text-[13px] font-medium text-slate-700 dark:text-slate-200">
        {t(lang, `${files.length} file từ ${p.site_root} sẽ tới trình duyệt người xem (${formatBytes(bytes)}).`,
          `${files.length} file${files.length === 1 ? '' : 's'} from ${p.site_root} will reach the viewer's browser (${formatBytes(bytes)}).`)}
      </p>
      <details className="group rounded-xl border border-slate-200 dark:border-white/[0.08]">
        <summary className="px-3 h-9 flex items-center text-[12px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer select-none">
          {t(lang, 'Danh sách file sẽ gửi', 'Files that will be sent')}
        </summary>
        <ul className="max-h-56 overflow-auto border-t border-slate-100 dark:border-white/[0.06] font-mono text-[12px] divide-y divide-slate-100/70 dark:divide-white/[0.03]">
          {files.map((f) => (
            <li key={f.path} className="flex justify-between gap-4 px-3 py-1">
              <span className="truncate">{f.path}</span><span className="text-slate-400 tabular-nums shrink-0">{formatBytes(f.size)}</span>
            </li>
          ))}
        </ul>
      </details>
      {(m?.dropped.length ?? 0) > 0 && (
        <div className="space-y-1">
          <p className="text-[12px] text-slate-600 dark:text-slate-400">{t(lang, 'Bỏ ra, không gửi: ', 'Left out, never sent: ')}{skippedText(lang, p.skipped, 'site')}.</p>
          <ul className="flex flex-wrap gap-1.5">
            {m!.dropped.map((d) => (
              <li key={d.path} className="px-2 h-6 inline-flex items-center rounded-md bg-slate-100 dark:bg-white/[0.06] font-mono text-[11px] text-slate-600 dark:text-slate-300">{d.path}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="-mx-5 rounded-xl border-y border-slate-100 dark:border-white/[0.06]">
        <SitePreview lang={lang} assetId={asset.id} preview={p} />
      </div>
    </div>
  );
}

function LivePreview({ lang, asset, p }: { lang: Lang; asset: Asset; p: PreviewView }) {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: previewKeys.list(asset.id) });
  const remove = useMutation({ mutationFn: () => deletePreview(asset.id, p.id), onSettled: () => { setAsking(false); refresh(); } });
  const [asking, setAsking] = useState(false);
  const [opener, setOpener] = useState<HTMLElement | null>(null);
  return (
    <div className="space-y-3">
      {WORKING.includes(p.status!) && <Chip tone="progress" live>{workingText(lang, p.status)}</Chip>}
      {p.status === 'SELECTING' && <CandidatePicker lang={lang} asset={asset} p={p} onDone={refresh} />}
      {p.status === 'READY' && <Review lang={lang} asset={asset} p={p} onDone={refresh} />}
      <div className="flex flex-wrap items-center gap-3">
        <Button size="sm" variant="ghost" loading={remove.isPending} onClick={(e) => { setOpener(e.currentTarget); setAsking(true); }}>
          <Trash2 className="w-3.5 h-3.5" strokeWidth={2} />
          {p.published ? t(lang, 'Gỡ và xoá bản xem trước', 'Take down and delete') : t(lang, 'Xoá bản xem trước', 'Delete this preview')}
        </Button>
        <Problem lang={lang} error={remove.error} />
      </div>
      {asking && (
        <Dialog
          title={p.published ? t(lang, 'Gỡ và xoá bản xem trước này?', 'Take down and delete this preview?') : t(lang, 'Xoá bản xem trước này?', 'Delete this preview?')}
          onClose={() => setAsking(false)}
          returnFocusTo={opener}
          actions={<>
            <button type="button" className={DIALOG_BTN.cancel} onClick={() => setAsking(false)}>{t(lang, 'Huỷ', 'Cancel')}</button>
            <button type="button" className={DIALOG_BTN.danger} disabled={remove.isPending} onClick={() => remove.mutate()}>{t(lang, 'Xoá', 'Delete')}</button>
          </>}
        >
          <p className="text-[13px] text-slate-600 dark:text-slate-300">
            {p.published
              ? t(lang, 'Người mua không còn thấy bản xem trước này, liên kết đang mở bị thu hồi ngay. Ảnh đã dựng bị xoá; muốn có lại phải tạo bản mới.',
                'Buyers stop seeing this preview and open links are revoked at once. The rendered pages are deleted; to show a preview again you create a new one.')
              : t(lang, 'Ảnh đã dựng bị xoá; muốn có lại phải tạo bản mới.', 'The rendered pages are deleted; to show a preview again you create a new one.')}
          </p>
        </Dialog>
      )}
    </div>
  );
}

function CandidatePicker({ lang, asset, p, onDone }: { lang: Lang; asset: Asset; p: PreviewView; onDone: () => void }) {
  const { key, ended, onDenied, onLoaded, restart } = usePreviewKey(asset.id, p.id);
  const [sel, setSel] = useState<string[]>([]); // C-3: nothing pre-ticked
  const [refused, setRefused] = useState(false);
  const candidates = p.candidates ?? [];
  const chosen = candidates.filter((c) => sel.includes(c.source_path)).map((c) => c.source_path);
  const confirm = useMutation({ mutationFn: () => selectPreview(asset.id, p.id, chosen), onSettled: onDone });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-[13px] text-slate-600 dark:text-slate-400 max-w-prose">
          {t(lang,
            `Chọn tối đa ${MAX_PREVIEW_IMAGES} ảnh để dựng thành trang có đóng dấu. Chỉ bạn thấy các ảnh này. Chưa xác nhận trong 24 giờ thì phải tạo lại.`,
            `Tick up to ${MAX_PREVIEW_IMAGES} images to render as watermarked pages. Only you see these. Confirm within 24 hours or start again.`)}
        </p>
        <span aria-live="polite" className="font-mono tabular-nums text-[13px] font-semibold text-slate-700 dark:text-slate-200">{`${sel.length} / ${MAX_PREVIEW_IMAGES}`}</span>
      </div>
      {ended ? <KeyEnded lang={lang} onRestart={restart} /> : (
        <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {candidates.map((c) => {
            const on = sel.includes(c.source_path);
            return (
              <li key={c.k}>
                <label className={`relative block aspect-[4/3] rounded-xl overflow-hidden border cursor-pointer bg-slate-50 dark:bg-white/[0.03] ${on ? 'border-brand-cobalt ring-2 ring-brand-cobalt/30' : 'border-slate-200 dark:border-white/[0.08] hover:border-brand-cobalt/50'}`}>
                  {key && <img src={previewCandidateUrl(asset.id, p.id, c.k, key)} alt="" className="w-full h-full object-cover" loading="lazy"
                    onError={() => onDenied(key)} onLoad={() => onLoaded(key)} />}
                  <input type="checkbox" checked={on} className="absolute left-2 top-2 w-4 h-4 accent-[#0052FF] cursor-pointer"
                    aria-label={c.source_path}
                    onChange={() => {
                      const r = toggleSelection(sel, c.source_path);
                      setRefused(r.refused);
                      setSel(r.next);
                    }} />
                  <span className="absolute inset-x-0 bottom-0 px-2 py-1 bg-white/90 dark:bg-black/60 text-[11px] font-mono truncate text-slate-700 dark:text-slate-200">{c.source_path}</span>
                </label>
              </li>
            );
          })}
        </ul>
      )}
      <p role="status" className="text-[13px] text-amber-700 dark:text-amber-300">
        {refused && t(lang, `Chỉ chọn được tối đa ${MAX_PREVIEW_IMAGES} ảnh. Bỏ chọn một ảnh trước.`, `You can tick at most ${MAX_PREVIEW_IMAGES} images. Untick one first.`)}
      </p>
      {p.skipped && Object.keys(p.skipped).length > 0 && (
        <p className="text-[12px] text-slate-500">{t(lang, 'Bỏ qua: ', 'Skipped: ')}{skippedText(lang, p.skipped)}.</p>
      )}
      <Button size="sm" disabled={chosen.length === 0} loading={confirm.isPending} onClick={() => confirm.mutate()}>
        {t(lang, `Dựng ${chosen.length} ảnh đã chọn`, `Render ${chosen.length} selected`)}
      </Button>
      <Problem lang={lang} error={confirm.error} />
    </div>
  );
}

function Review({ lang, asset, p, onDone }: { lang: Lang; asset: Asset; p: PreviewView; onDone: () => void }) {
  const [labels, setLabels] = useState<LabelMode>(p.labels ?? 'names');
  const [asking, setAsking] = useState(false);
  const [opener, setOpener] = useState<HTMLElement | null>(null);
  const workflow = p.strategy === 'workflow';
  const site = p.strategy === 'site';
  const graph = workflow ? (p.review_graph as Graph | undefined) : undefined;
  const approved = p.pages.filter((g) => !g.status || g.status === 'approved');
  const rejected = p.pages.filter((g) => g.status === 'rejected');
  const publish = useMutation({
    mutationFn: () => publishPreview(asset.id, p.id, p.output_hash ?? '', workflow ? labels : undefined),
    onSettled: () => { setAsking(false); onDone(); },
  });
  const unpublish = useMutation({ mutationFn: () => unpublishPreview(asset.id, p.id), onSettled: onDone });

  const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
  const what = workflow && graph
    ? t(lang,
      `Sơ đồ gồm ${graph.nodes.length} bước và ${graph.edges.length} kết nối, ${labels === 'generic' ? `với nhãn chung (${nodeLabel(graph.nodes[0] ?? { id: '', name: '', type: '', x: 0, y: 0 }, 0, 'generic', lang)}…)` : 'kèm tên các bước như bạn thấy ở trên'}.`,
      `A diagram of ${plural(graph.nodes.length, 'step')} and ${plural(graph.edges.length, 'connection')}, ${labels === 'generic' ? `with generic labels (${nodeLabel(graph.nodes[0] ?? { id: '', name: '', type: '', x: 0, y: 0 }, 0, 'generic', lang)}…)` : 'with the step names shown above'}.`)
    : site
      ? t(lang, `Bản chạy thử từ ${p.site_root}.`, `A live preview of ${p.site_root}.`)
      : t(lang, `${approved.length} trang ảnh có đóng dấu.`, `${plural(approved.length, 'watermarked page')}.`);

  return (
    <div className="space-y-4">
      {site ? <SiteReview lang={lang} asset={asset} p={p} /> : workflow && graph ? (
        <div className="space-y-3">
          {!p.published && (
            <Segmented id={`labels-${p.id}`} ariaLabel={t(lang, 'Nhãn các bước', 'Step labels')} value={labels} onChange={setLabels}
              options={[
                { value: 'names', label: t(lang, 'Tên bước', 'Step names') },
                { value: 'generic', label: t(lang, 'Nhãn chung (Bước 1…n)', 'Generic (Step 1…n)') },
              ]} />
          )}
          <WorkflowGraph lang={lang} graph={graph} labels={p.published ? p.labels : labels} />
        </div>
      ) : (
        <div className="-mx-5 -mb-2">
          <AssetPages lang={lang} assetId={asset.id} preview={p} />
        </div>
      )}
      {rejected.length > 0 && (
        <p className="text-[12px] text-rose-700 dark:text-rose-300">
          {t(lang, `Trang ${rejected.map((g) => g.n).join(', ')} không qua kiểm duyệt và sẽ không hiển thị.`, `Page ${rejected.map((g) => g.n).join(', ')} failed moderation and will not show.`)}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        {p.published ? (
          <>
            <Chip tone="success">{t(lang, 'Đang công khai', 'Public')}</Chip>
            <Button size="sm" variant="secondary" loading={unpublish.isPending} onClick={() => unpublish.mutate()}>
              <EyeOff className="w-3.5 h-3.5" strokeWidth={2} />{t(lang, 'Ẩn khỏi người mua', 'Hide from buyers')}
            </Button>
          </>
        ) : (
          <Button size="sm" onClick={(e) => { setOpener(e.currentTarget); setAsking(true); }}>
            <Eye className="w-3.5 h-3.5" strokeWidth={2} />{t(lang, 'Công khai…', 'Publish…')}
          </Button>
        )}
        <Problem lang={lang} error={publish.error ?? unpublish.error} />
      </div>
      {asking && (
        <Dialog
          title={t(lang, 'Công khai bản xem trước này?', 'Publish this preview?')}
          onClose={() => setAsking(false)}
          returnFocusTo={opener}
          actions={<>
            <button type="button" className={DIALOG_BTN.cancel} onClick={() => setAsking(false)}>{t(lang, 'Huỷ', 'Cancel')}</button>
            <button type="button" className={DIALOG_BTN.primary} disabled={publish.isPending} onClick={() => publish.mutate()}>{t(lang, 'Công khai', 'Publish')}</button>
          </>}
        >
          <div className="space-y-2 text-[13px] text-slate-600 dark:text-slate-300">
            <p className="font-semibold text-slate-900 dark:text-white">{what}</p>
            <p>{site
              ? t(lang,
                'Người đã đăng nhập xem được tài sản này sẽ mở được bản chạy thử, mỗi phiên 15 phút; các file trong danh sách tới trình duyệt của họ nguyên vẹn. Bạn có thể ẩn lại bất cứ lúc nào; phiên đang mở dừng ngay.',
                'Signed-in people who can see this asset can open the live preview, 15 minutes per session; the listed files reach their browser as they are. You can hide it at any time; open sessions stop at once.')
              : t(lang,
                'Mọi người xem được tài sản này, kể cả khách chưa đăng nhập, sẽ thấy đúng những gì bạn vừa xem. Bạn có thể ẩn lại bất cứ lúc nào; liên kết đang mở bị thu hồi ngay.',
                'Everyone who can see this asset, guests included, will see exactly what you just reviewed. You can hide it at any time; open links are revoked at once.')}</p>
          </div>
        </Dialog>
      )}
    </div>
  );
}
