// Watermarked previews (PE-1 Part C, D-17): pages rendered from bundled images and n8n workflow
// diagrams. Pages need a 15-minute key from POST /preview-sessions; the graph is plain JSON.
import { api } from './api';

type Lang = 'VN' | 'EN';
const tr = (lang: Lang, vn: string, en: string) => (lang === 'VN' ? vn : en);

export const MAX_PREVIEW_IMAGES = 12;

export type PreviewStrategy = 'images' | 'workflow' | 'pdf' | 'office' | 'site';
export type PreviewStatus = 'SCANNING' | 'SELECTING' | 'QUEUED' | 'RENDERING' | 'MODERATING' | 'READY' | 'FAILED' | 'DISABLED';
export type LabelMode = 'names' | 'generic';

export interface GraphNode { id: string; name: string; type: string; x: number; y: number }
export interface Graph { nodes: GraphNode[]; edges: { from: string; to: string }[] }

export interface PreviewPage { n: number; w: number; h: number; status?: 'pending' | 'approved' | 'rejected' }

/** A packaged site as the seller reviews it (PE-2 Part B): the files shipped and those left out. */
export interface SiteManifest {
  root: string;
  files: { path: string; size: number; sha256: string; type: string }[];
  dropped: { path: string; reason: string }[];
}
export interface PreviewCandidate { k: number; source_path: string; w: number; h: number }

/** One preview as GET /assets/:id/previews gives it. Owner-only fields are absent for buyers. */
export interface PreviewView {
  id: string;
  strategy: PreviewStrategy;
  pages: PreviewPage[];
  graph?: Graph;
  labels: LabelMode;
  preview_hash?: string;
  watermark: boolean;
  published_at?: string;
  status?: PreviewStatus;
  error_code?: string;
  published?: boolean;
  output_hash?: string;
  /** workflow: the diagram the seller reviews; site: the manifest of the packaged files */
  review_graph?: Graph | SiteManifest;
  candidates?: PreviewCandidate[];
  selection?: string[];
  skipped?: Record<string, number>;
  bundle_version?: number;
  site_root?: string;
}

export interface PreviewOption { strategy: PreviewStrategy; count: number; source_paths: string[]; skipped?: Record<string, number>; reason?: string }

/** Shown under every preview viewer, always (D-17). */
export const PREVIEW_NOTE = {
  VN: 'Bản xem trước có đóng dấu. Dấu chìm và giới hạn tải không ngăn được chụp hoặc quay màn hình.',
  EN: 'This preview is watermarked. Watermarks and download limits cannot stop screenshots or screen recording.',
} as const;

/** Under an Office document's pages (PE-2): the pages are of a PDF Prova made from it. */
export const CONVERTED_NOTE = {
  VN: 'Prova đã chuyển tài liệu này sang PDF để xem trước. Font và bố cục có thể khác bản gốc.',
  EN: 'Prova converted this document to PDF for the preview. Fonts and layout can differ from the original.',
} as const;

/** The seller's opt-in before a site is packaged (spec 4.2, version site-v1); the server refuses any other version. */
export const SITE_CONSENT_VERSION = 'site-v1';
export const SITE_CONSENT = {
  VN: 'Mọi file trong thư mục này sẽ được gửi nguyên vẹn tới trình duyệt người xem; người xem có thể sao chép mã nguồn đó.',
  EN: "Every file in this folder will be sent as it is to the viewer's browser; viewers can copy that source code.",
} as const;

/** What a live site preview cannot stop (ADR-065): said to buyers and sellers, next to every live preview. */
export const SITE_LIMITS_NOTE = {
  VN: 'Bản chạy thử do seller cung cấp và chạy trong một khung cách ly, không đọc được tài khoản Prova của bạn. Mã của trang được gửi nguyên vẹn tới trình duyệt; lớp ghi chú và thời hạn phiên không ngăn được chụp màn hình, quay màn hình hay sao chép mã. Trang vẫn có thể gửi dữ liệu ra ngoài qua đường dẫn ảnh hoặc script, nên đừng nhập mật khẩu hay thông tin cá nhân vào đó.',
  EN: "This live preview is supplied by the seller and runs in an isolated frame that cannot read your Prova account. The page's code reaches your browser as it is; the overlay and the session limit cannot stop screenshots, screen recording or copying the code. The page can still send data out through an image or script URL, so do not type passwords or personal details into it.",
} as const;

/** The iframe's sandbox: scripts on the session's own origin, nothing else (no top navigation, popups, downloads, modals or forms). */
export const SITE_SANDBOX = 'allow-scripts allow-same-origin';

/** "14:32" left in a session; "0:00" once it is over. */
export function siteRemaining(expiresAt: string, now = Date.now()): string {
  const s = Math.max(0, Math.floor((Date.parse(expiresAt) - now) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** The per-viewer code shown over a live preview: the first 8 hex digits of the account id. */
export const siteViewerCode = (accountId: string) => accountId.replace(/-/g, '').slice(0, 8).toUpperCase();

const ERRORS: Record<string, [string, string]> = {
  NOT_PREVIEWABLE: ['Tài sản hoặc file này không tạo được bản xem trước.', 'This asset or file cannot be previewed.'],
  SELECTION_INVALID: ['Hãy chọn từ 1 đến 12 ảnh trong danh sách.', 'Choose 1 to 12 of the listed images.'],
  SELECTION_EXPIRED: ['Quá 24 giờ chưa chọn ảnh nên bản xem trước đã hết hạn. Hãy tạo lại.', 'No images were chosen within 24 hours, so this preview expired. Start again.'],
  SUPERSEDED: ['Phiên bản mới hơn của tài sản đã được niêm phong nên bản xem trước này đã ngừng hiển thị. Hãy tạo bản xem trước cho phiên bản mới.', 'A newer version of this asset was sealed, so this preview no longer shows. Create a preview for the new version.'],
  PREVIEW_CHANGED: ['Bản xem trước đã thay đổi sau khi bạn xem. Hãy xem lại rồi công khai.', 'The preview changed after you reviewed it. Review it again, then publish.'],
  HASH_MISMATCH: ['Gói đã lưu không khớp mã băm khi niêm phong nên không dựng được bản xem trước.', 'The stored bundle no longer matches its sealed hash, so no preview was made.'],
  NO_USABLE_IMAGE: ['Không có ảnh nào dùng được (PNG, JPEG hoặc WebP, tối đa 5 MB và 4096 px).', 'No usable image (PNG, JPEG or WebP, at most 5 MB and 4096 px).'],
  IMAGE_TOO_LARGE: ['Mọi ảnh đã chọn đều vượt 5 MB hoặc 4096 px.', 'Every chosen image is over 5 MB or 4096 px.'],
  WORKFLOW_INVALID: ['File không phải workflow n8n hợp lệ (cần JSON có nodes và connections).', 'The file is not a valid n8n workflow (JSON with nodes and connections).'],
  WORKFLOW_TOO_LARGE: ['Workflow vượt giới hạn: tối đa 2 MB, 300 bước và 1.000 kết nối.', 'The workflow is over the limit: 2 MB, 300 steps and 1,000 connections.'],
  PDF_ENCRYPTED: ['PDF có mật khẩu nên không dựng được trang xem trước.', 'The PDF is password-protected, so no pages can be rendered.'],
  PDF_CORRUPT: ['PDF bị hỏng hoặc không đọc được.', 'The PDF is damaged or unreadable.'],
  PDF_LIMIT: ['PDF vượt giới hạn trang hoặc dung lượng.', 'The PDF is over the page or size limit.'],
  OFFICE_ENCRYPTED: ['Tài liệu có mật khẩu nên không dựng được trang xem trước.', 'The document is password-protected, so no pages can be rendered.'],
  OFFICE_CORRUPT: ['Tài liệu bị hỏng, không đúng định dạng theo phần mở rộng, hoặc không đọc được.', 'The document is damaged, is not the format its extension says, or cannot be read.'],
  OFFICE_LIMIT: ['Tài liệu quá lớn hoặc quá nặng để chuyển đổi trong 60 giây.', 'The document is too large or too heavy to convert within 60 seconds.'],
  SITE_LIMIT: ['Thư mục vượt giới hạn bản chạy thử: tối đa 2.000 file và 50 MB sau khi đóng gói.', 'The folder is over the live preview limit: 2,000 files and 50 MB once packaged.'],
  SITE_EMPTY: ['Không còn index.html ở gốc thư mục sau khi đóng gói nên không có trang để chạy.', 'No index.html was left at the top of the folder once packaged, so there is no page to run.'],
  SITE_INFECTED: ['Trình quét mã độc phát hiện vấn đề ở một file của thư mục nên bản chạy thử bị từ chối.', 'The malware scanner flagged a file in the folder, so the live preview was refused.'],
  SITE_SESSION_QUOTA: ['Bạn đã mở 30 phiên chạy thử trong 24 giờ qua. Hãy thử lại sau.', 'You opened 30 live preview sessions in the last 24 hours. Try again later.'],
  RENDERER_OFF: ['Bộ dựng bản xem trước đang tắt. Hãy thử lại sau.', 'The preview renderer is switched off. Try again later.'],
  MODERATION_REJECTED: ['Không trang nào qua được kiểm duyệt nội dung.', 'No page passed content moderation.'],
  INTERNAL: ['Dựng bản xem trước thất bại sau 3 lần thử. Hãy xoá rồi tạo lại.', 'Rendering failed after 3 attempts. Delete it and start again.'],
  PREVIEW_EXISTS: ['Đã có một bản xem trước loại này. Xoá nó trước khi tạo bản mới.', 'A preview of this kind already exists. Delete it before starting a new one.'],
  PREVIEW_QUOTA: ['Bạn đã tạo 20 bản xem trước hôm nay. Hãy thử lại vào ngày mai.', 'You created 20 previews today. Try again tomorrow.'],
  PREVIEW_TOKEN: ['Phiên xem đã hết hạn hoặc bị thu hồi. Tải lại để xem tiếp.', 'This viewing session expired or was revoked. Reload to keep viewing.'],
};

/** Every code the web app has words for. */
export const PREVIEW_ERROR_CODES = Object.keys(ERRORS);

export function previewErrorText(lang: Lang, code?: string): string {
  const e = code ? ERRORS[code] : undefined;
  return e ? tr(lang, e[0], e[1]) : tr(lang, 'Có lỗi khi xử lý bản xem trước. Hãy thử lại.', 'Something went wrong with the preview. Try again.');
}

const SKIPPED: Record<string, [string, string]> = {
  too_large: ['quá lớn (trên 5 MB hoặc 4096 px)', 'too large (over 5 MB or 4096 px)'],
  not_image: ['không phải ảnh', 'not an image'],
  unreadable: ['không đọc được', 'unreadable'],
  unsafe_name: ['tên đường dẫn không an toàn', 'unsafe path name'],
  empty: ['rỗng', 'empty'],
  name_collision: ['trùng tên (khác hoa thường)', 'name clash (case only)'],
  missing: ['không còn trong gói', 'missing from the bundle'],
  over_limit: ['vượt giới hạn 48 ảnh', 'over the 48-image limit'],
};

/** Why a file under a site's root was not shipped. */
const SITE_SKIPPED: Record<string, [string, string]> = {
  hidden: ['file hoặc thư mục ẩn', 'hidden file or folder'],
  secret: ['khoá hoặc chứng chỉ', 'keys or certificates'],
  source_map: ['source map', 'source map'],
  not_allowed: ['không phải loại file web', 'not a web file type'],
  too_large: ['trên 10 MB', 'over 10 MB'],
};

/** "2 too large, 1 not an image": why files were left out. */
export function skippedText(lang: Lang, skipped?: Record<string, number>, strategy?: PreviewStrategy): string {
  const words = strategy === 'site' ? { ...SKIPPED, ...SITE_SKIPPED } : SKIPPED;
  return Object.entries(skipped ?? {})
    .map(([reason, n]) => `${n} ${words[reason] ? tr(lang, ...words[reason]) : tr(lang, 'bỏ qua', 'skipped')}`)
    .join(', ');
}

/** Milliseconds until a key issued at `issuedAt` should be renewed: at 80 % of its life. */
export function renewDelay(expiresAt: string, issuedAt = Date.now()): number {
  return Math.max(0, Math.floor((Date.parse(expiresAt) - issuedAt) * 0.8));
}

/** Ticks or unticks one path; a 13th tick is refused and leaves the selection as it was. */
export function toggleSelection(sel: string[], path: string): { next: string[]; refused: boolean } {
  if (sel.includes(path)) return { next: sel.filter((p) => p !== path), refused: false };
  if (sel.length >= MAX_PREVIEW_IMAGES) return { next: sel, refused: true };
  return { next: [...sel, path], refused: false };
}

/** What a node is called on screen: its sanitised name, or "Step n" in generic mode. */
export function nodeLabel(node: GraphNode, i: number, mode: LabelMode, lang: Lang): string {
  return mode === 'generic' ? tr(lang, `Bước ${i + 1}`, `Step ${i + 1}`) : node.name;
}

/**
 * The previews buyers see: READY and published (the owner's list also holds drafts). Documents
 * are the PDF and the Office preview, PDF first; they share the Document tab.
 */
export function publishedPreviews(list: PreviewView[]): { pages?: PreviewView; workflow?: PreviewView; documents?: PreviewView[]; site?: PreviewView } {
  const live = list.filter((p) => p.published_at && p.published !== false && (p.status ?? 'READY') === 'READY');
  const documents = (['pdf', 'office'] as const)
    .map((s) => live.find((p) => p.strategy === s && p.pages.length > 0))
    .filter((p): p is PreviewView => !!p);
  return {
    pages: live.find((p) => p.strategy === 'images' && p.pages.length > 0),
    workflow: live.find((p) => p.strategy === 'workflow' && p.graph && p.graph.nodes),
    ...(documents.length > 0 && { documents }),
    site: live.find((p) => p.strategy === 'site'),
  };
}

export const previewPageUrl = (assetId: string, pid: string, n: number, size: 'thumb' | 'lg', key: string) =>
  `/api/v1/assets/${assetId}/previews/${pid}/pages/${n}/${size}?s=${encodeURIComponent(key)}`;
export const previewCandidateUrl = (assetId: string, pid: string, k: number, key: string) =>
  `/api/v1/assets/${assetId}/previews/${pid}/candidates/${k}?s=${encodeURIComponent(key)}`;

export const previewKeys = {
  list: (assetId: string) => ['assets', 'previews', assetId] as const,
  options: (assetId: string) => ['assets', 'preview-options', assetId] as const,
};

export const listPreviews = (assetId: string) => api<{ previews: PreviewView[] }>(`/assets/${assetId}/previews`).then((d) => d.previews);
export const previewOptions = (assetId: string) => api<{ options: PreviewOption[] }>(`/assets/${assetId}/preview-options`).then((d) => d.options);
/** autoPublish: the seller confirmed publishing in the upload form; the server publishes it once built. */
export const createPreview = (assetId: string, strategy: PreviewStrategy, sourcePath?: string, autoPublish?: boolean) =>
  api<PreviewView>(`/assets/${assetId}/previews`, { body: { strategy, ...(sourcePath && { source_path: sourcePath }), ...(autoPublish && { auto_publish: true }) } });
export const selectPreview = (assetId: string, pid: string, paths: string[]) =>
  api<PreviewView>(`/assets/${assetId}/previews/${pid}/selection`, { body: { source_paths: paths } });
export const publishPreview = (assetId: string, pid: string, outputHash: string, labels?: LabelMode) =>
  api<PreviewView>(`/assets/${assetId}/previews/${pid}/publish`, { body: { output_hash: outputHash, ...(labels && { labels }) } });
export const unpublishPreview = (assetId: string, pid: string) => api<PreviewView>(`/assets/${assetId}/previews/${pid}/unpublish`, { method: 'POST' });
export const deletePreview = (assetId: string, pid: string) => api<unknown>(`/assets/${assetId}/previews/${pid}`, { method: 'DELETE' });
export const openPreviewSession = (assetId: string, pid: string) =>
  api<{ token: string; expires_at: string }>(`/assets/${assetId}/preview-sessions`, { body: { preview_id: pid } });
/** A site preview of one folder holding index.html, after the seller ticked SITE_CONSENT. */
export const createSitePreview = (assetId: string, siteRoot: string, autoPublish?: boolean) =>
  api<PreviewView>(`/assets/${assetId}/previews`, { body: { strategy: 'site', site_root: siteRoot, consent_version: SITE_CONSENT_VERSION, ...(autoPublish && { auto_publish: true }) } });
/** A 15-minute session on a site preview (signed in): the URL's first label is the session. */
export const openSiteSession = (assetId: string, pid: string) =>
  api<{ url: string; expires_at: string }>(`/assets/${assetId}/previews/${pid}/site-session`, { method: 'POST' });
export const disablePreview = (assetId: string, pid: string, reason: string) =>
  api<unknown>(`/moderation/assets/${assetId}/previews/${pid}/disable`, { body: { reason } });
