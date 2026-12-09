'use client';
// The per-check report of an asset (GET /assets/:id/verification). Every sentence here is built from
// what the server recorded; a check without data reads as "not checked", never as a pass.
import { useQuery } from '@tanstack/react-query';

import { api } from './api';
import { formatBytes, formatDate } from './format';

type Lang = 'VN' | 'EN';
type Pair = readonly [vn: string, en: string];

export type CheckId = 'integrity' | 'archive' | 'malware' | 'catalogue_bundle' | 'catalogue_files' | 'similarity_reference';
export type CheckStatus = 'passed' | 'attention' | 'failed' | 'not_covered' | 'not_run';
export type Coverage = 'full' | 'partial' | 'none';
export type CheckTone = 'good' | 'info' | 'warn' | 'bad' | 'muted';

export interface Check {
  id: CheckId;
  status: CheckStatus;
  coverage: Coverage;
  checked: Record<string, number>;
  /** Not looked at, by reason. */
  skipped: Record<string, number>;
  /** Limits that are not a count. */
  not_checked: string[];
  reference?: { name?: string; documents?: number; contains_prova_assets?: boolean };
  tool?: Record<string, string>;
  evidence: string;
  performed_at?: string;
  does_not_prove: string[];
  /** Derived from older records instead of a signed receipt. */
  legacy: boolean;
  /** The signed receipt this line comes from. */
  receipt_id?: string;
}

export interface ReceiptSummary { id: string; level: string; seq: number; created_at: string; anchor_status: string; tx_hash?: string }

export interface Verification {
  asset_id: string;
  content_hash: string;
  file_count: number;
  /** available: lines come from signed receipts · pending: sealed, receipts not issued yet · unavailable. */
  evidence_status: string;
  /** Merkle root of the files, from the signed integrity receipt. */
  file_root?: string;
  receipts?: ReceiptSummary[];
  checks: Check[];
  not_checked: string[];
}

export function useVerification(id: string) {
  return useQuery({ queryKey: ['assets', 'verification', id], enabled: !!id, queryFn: () => api<Verification>(`/assets/${id}/verification`) });
}

/** Green is earned: passed AND full. Anything unknown or incomplete is "not checked". */
export function checkTone(c: Check): CheckTone {
  if (c?.status === 'passed') return c.coverage === 'full' ? 'good' : c.coverage === 'partial' ? 'info' : 'muted';
  if (c?.status === 'attention') return 'warn';
  if (c?.status === 'failed') return 'bad';
  return 'muted';
}

const say = (lang: Lang, p: Pair) => (lang === 'VN' ? p[0] : p[1]);
const num = (lang: Lang, n: number) => n.toLocaleString(lang === 'VN' ? 'vi-VN' : 'en-US');
const filesWord = (lang: Lang, n: number) => (lang === 'VN' ? `${num(lang, n)} tệp` : `${num(lang, n)} ${n === 1 ? 'file' : 'files'}`);

export function statusLabel(lang: Lang, c: Check): string {
  const label: Record<CheckTone, Pair> = {
    good: ['Đạt', 'Passed'],
    info: ['Đạt, kiểm một phần', 'Passed, partly checked'],
    warn: ['Nên đọc', 'Worth reading'],
    bad: ['Không đạt', 'Failed'],
    muted: c.status === 'not_covered' ? ['Chưa kiểm: không có gì để so', 'Not checked: nothing to compare'] : ['Chưa kiểm', 'Not checked'],
  };
  return say(lang, label[checkTone(c)]);
}

const TITLE: Record<string, Pair> = {
  integrity: ['Tính nguyên vẹn của tệp đã lưu', 'Stored file integrity'],
  archive: ['Cấu trúc gói .zip', '.zip structure'],
  malware: ['Quét mã độc', 'Malware scan'],
  catalogue_bundle: ['Trùng cả gói trên Prova', 'Duplicate bundle on Prova'],
  catalogue_files: ['Trùng từng tệp trên Prova', 'Duplicate files on Prova'],
  similarity_reference: ['Đối chiếu mã nguồn', 'Code comparison'],
};

export const checkTitle = (lang: Lang, id: string) => (TITLE[id] ? say(lang, TITLE[id]) : codeLabel(lang, id));

const CODE: Record<string, Pair> = {
  // what a result does not prove
  originality: ['tính nguyên bản của nội dung', 'that the content is original'],
  authorship: ['ai là tác giả', 'who the author is'],
  code_safety: ['mã không có hại', 'that the code is harmless'],
  content_usefulness: ['nội dung dùng được', 'that the content is useful'],
  content_completeness: ['nội dung đầy đủ như mô tả', 'that the content is complete as described'],
  absence_of_unknown_malware: ['không có mã độc chưa biết', 'absence of unknown malware'],
  absence_of_backdoors: ['không có cửa hậu', 'absence of backdoors'],
  absence_of_harmful_logic: ['không có logic gây hại', 'absence of harmful logic'],
  absence_of_modified_copies: ['không có bản sao đã sửa', 'absence of modified copies'],
  absence_of_edited_copies: ['không có tệp sao chép rồi sửa', 'absence of edited copies'],
  absence_of_copies_outside_prova: ['không có bản sao ở ngoài Prova', 'absence of copies outside Prova'],
  who_was_first: ['ai có trước', 'who was first'],
  comparison_with_prova_assets: ['khác với tài sản của người bán khác trên Prova', 'that it differs from other sellers’ assets on Prova'],
  comparison_with_the_web: ['khác với mã trên GitHub hay web', 'that it differs from code on GitHub or the web'],
  // limits
  whole_check: ['Toàn bộ mục này.', 'This whole check.'],
  sealed_file_not_rehashed: ['Tệp đã lưu chưa được tính lại mã băm để so với mã lúc tải lên.', 'The stored file has not been hashed again and compared with the hash recorded at upload.'],
  signature_version_not_recorded: ['Không ghi lại phiên bản ClamAV và bộ chữ ký của lần quét đó.', 'The ClamAV and signature versions of that scan were not recorded.'],
  over_scanner_size_limit: ['Gói lớn hơn giới hạn của ClamAV nên không được quét hết.', 'The bundle is over ClamAV’s size limit, so it was not fully scanned.'],
  heuristic_match: ['ClamAV báo dấu hiệu nghi ngờ (không phải chữ ký mã độc đã biết); cần người xem.', 'ClamAV flagged a heuristic (not a known malware signature); a person should look.'],
  files_under_64_bytes: ['Tệp nhỏ hơn 64 byte không được so.', 'Files under 64 bytes are not compared.'],
  common_files: ['Tệp có trong tài sản của từ 5 người bán trở lên được coi là phổ biến và bỏ qua.', 'Files found in assets of 5 or more sellers count as common and are ignored.'],
  assets_without_file_list: ['Tài sản chưa có danh sách tệp (chưa được kiểm lại) không nằm trong phép so.', 'Assets without a file list (not re-checked yet) are not in the comparison.'],
  prova_catalogue: ['Tài sản của người bán khác trên Prova không nằm trong kho tham chiếu. Bản đã sửa hoặc gần giống hiện chưa phát hiện được.', 'Other sellers’ assets on Prova are not in the reference. Modified or near-duplicate copies are not detected yet.'],
  // why a file was skipped
  not_source_ext: ['không phải mã nguồn được hỗ trợ', 'not supported source code'],
  skipped_dir: ['nằm trong thư mục bỏ qua (thư viện, bản build)', 'in a skipped folder (libraries, build output)'],
  generated: ['mã sinh tự động', 'generated code'],
  minified: ['mã đã nén', 'minified code'],
  binary: ['tệp nhị phân', 'binary'],
  empty: ['tệp rỗng', 'empty'],
  too_large_member: ['quá lớn', 'too large'],
  over_file_limit: ['vượt số tệp tối đa', 'over the file limit'],
  unreadable: ['không đọc được', 'unreadable'],
  encrypted: ['có mật khẩu', 'password protected'],
  symlink: ['liên kết tượng trưng', 'symbolic link'],
  unsafe_path: ['đường dẫn không hợp lệ', 'invalid path'],
  job_budget_exhausted: ['hết thời gian xử lý', 'time limit reached'],
  too_short: ['quá ngắn để so', 'too short to compare'],
  no_reference_for_language: ['kho tham chiếu không có ngôn ngữ này', 'the reference has no code in this language'],
  reason_not_recorded: ['không ghi lại lý do', 'reason not recorded'],
  // never checked
  build: ['Mã có build được không', 'Whether the code builds'],
  runtime_behaviour: ['Mã làm gì khi chạy', 'How the code behaves when it runs'],
  dependency_vulnerabilities: ['Lỗ hổng trong thư viện', 'Vulnerabilities in dependencies'],
  dependency_licences: ['Giấy phép của thư viện', 'Licences of dependencies'],
  secrets: ['Khoá hoặc mật khẩu lộ trong mã', 'Secrets left in the code'],
  image_originality: ['Nguồn gốc hình ảnh', 'Where images come from'],
  document_originality: ['Nguồn gốc tài liệu', 'Where documents come from'],
};

/** Plain words for a server code; one this version does not know is still shown. */
export const codeLabel = (lang: Lang, code: string) => (CODE[code] ? say(lang, CODE[code]) : code.replace(/_/g, ' '));
/** "authorship" reads differently as a line of the never-checked list. */
export const neverCheckedLabel = (lang: Lang, code: string) =>
  code === 'authorship' ? say(lang, ['Ai là tác giả', 'Who the author is']) : codeLabel(lang, code);

/** One sentence: what this check looked at. */
export function checkedLine(lang: Lang, c: Check): string {
  const n = c.checked ?? {};
  const passed = checkTone(c) === 'good' || checkTone(c) === 'info';
  switch (c.id) {
    case 'archive':
      if (passed) return say(lang, [`Đã mở và kiểm tra ${filesWord('VN', n.files ?? 0)} (${formatBytes(n.bytes ?? 0)}).`, `Opened and checked ${filesWord('EN', n.files ?? 0)} (${formatBytes(n.bytes ?? 0)}).`]);
      break;
    case 'integrity':
      if (passed) return say(lang, [`Đã giải mã bản lưu, tính lại mã băm ${filesWord('VN', n.files ?? 0)} (${formatBytes(n.bytes ?? 0)}) và khớp với mã lúc tải lên.`, `Decrypted the stored copy, re-hashed ${filesWord('EN', n.files ?? 0)} (${formatBytes(n.bytes ?? 0)}) and it matches the hash recorded at upload.`]);
      if (c.status === 'failed') return say(lang, ['Bản lưu không còn khớp mã băm lúc tải lên.', 'The stored copy no longer matches the hash recorded at upload.']);
      break;
    case 'malware': {
      const when = c.evidence === 'rescan' ? '' : say(lang, [' lúc tải lên', ' at upload']);
      if (passed) return say(lang, [`ClamAV quét cả gói (${formatBytes(n.bytes ?? 0)})${when} và không báo gì.`, `ClamAV scanned the whole bundle (${formatBytes(n.bytes ?? 0)})${when} and reported nothing.`]);
      break;
    }
    case 'catalogue_files':
      if (passed) return say(lang, [`${filesWord('VN', n.files ?? 0)} được so với tệp của ${num('VN', n.assets_compared ?? 0)} tài sản khác trên Prova; không tệp nào trùng.`, `${filesWord('EN', n.files ?? 0)} compared with the files of ${num('EN', n.assets_compared ?? 0)} other assets on Prova; none is identical.`]);
      if (c.status === 'attention') return say(lang, [
        `${num('VN', n.matched_files ?? 0)} / ${filesWord('VN', n.files ?? 0)} giống hệt tệp trong tài sản của người bán khác. Đây không phải kết luận vi phạm bản quyền.`,
        `${num('EN', n.matched_files ?? 0)} of ${filesWord('EN', n.files ?? 0)} are identical to files in other sellers’ assets. This is not a copyright finding.`]);
      break;
    case 'catalogue_bundle':
      if (passed) return say(lang, ['Không tài sản nào khác trên Prova có cùng mã băm gói.', 'No other asset on Prova has the same bundle hash.']);
      break;
    case 'similarity_reference': {
      if (c.status !== 'passed' && c.status !== 'attention' && c.status !== 'not_covered') break;
      const docs = c.reference?.documents;
      const ref = say(lang, [docs ? `kho mã tham chiếu (${num('VN', docs)} tài liệu)` : 'kho mã tham chiếu', docs ? `a reference of ${num('EN', docs)} documents` : 'a reference corpus']);
      const base = say(lang, [`${num('VN', n.files ?? 0)} / ${filesWord('VN', n.of_files ?? 0)} được so với ${ref}.`, `${num('EN', n.files ?? 0)} / ${filesWord('EN', n.of_files ?? 0)} compared with ${ref}.`]);
      if (c.status !== 'attention') return base;
      return `${base} ${say(lang, [
        `${filesWord('VN', n.similar_files ?? 0)} vượt ngưỡng tương đồng. Đây không phải kết luận vi phạm bản quyền.`,
        `${filesWord('EN', n.similar_files ?? 0)} above the similarity threshold. This is not a copyright finding.`])}`;
    }
  }
  return say(lang, ['Không có bản ghi cho mục này.', 'Nothing is recorded for this check.']);
}

/** What this check left out, one line per reason. */
export function notCheckedLines(lang: Lang, c: Check): string[] {
  const skipped = Object.entries(c.skipped ?? {}).filter(([, n]) => n > 0)
    .map(([reason, n]) => `${filesWord(lang, n)}: ${codeLabel(lang, reason)}.`);
  const limits = (c.not_checked ?? []).map((code) => codeLabel(lang, code));
  if (skipped.length || limits.length) return [...skipped, ...limits];
  return [checkTone(c) === 'good'
    ? say(lang, ['Không bỏ qua phần nào trong phạm vi của mục này.', 'Nothing was left out within the scope of this check.'])
    : codeLabel(lang, 'whole_check')];
}

const EVIDENCE: Record<string, Pair> = {
  status_history: ['Bản ghi xử lý gói của Prova', 'Prova’s bundle processing record'],
  database_constraint: ['Ràng buộc không trùng trong cơ sở dữ liệu', 'A uniqueness rule in the database'],
  detection_report: ['Báo cáo đối chiếu đã lưu', 'The stored comparison report'],
  rescan: ['Prova giải mã và kiểm lại gói đã lưu', 'Prova decrypted and re-checked the stored bundle'],
};

/** Where the result comes from; "none" when there is no evidence at all. */
export function evidenceLine(lang: Lang, c: Check): string {
  if (!EVIDENCE[c.evidence]) return say(lang, ['Không có.', 'None.']);
  const parts = [say(lang, EVIDENCE[c.evidence])];
  if (c.performed_at) parts.push(formatDate(c.performed_at, lang));
  const text = parts.join(', ');
  if (c.receipt_id) return `${text}. ${say(lang, ['Có biên nhận ký số.', 'Signed receipt.'])}`;
  return c.legacy ? `${text}. ${say(lang, ['Suy ra từ bản ghi cũ, không có chữ ký số.', 'Derived from an older record, not digitally signed.'])}` : `${text}.`;
}

export const doesNotProveLine = (lang: Lang, c: Check) => (c.does_not_prove ?? []).map((code) => codeLabel(lang, code)).join('; ');
