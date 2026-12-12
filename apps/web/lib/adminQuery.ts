'use client';
// Client for Prova Admin's query engine (ADR-036). Types mirror the Go
// entities in services/user-service/internal/entity/admin_query.go one to one.
import { useMemo } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';

import { api, ApiError } from './api';
import { formatVND } from './format';

type Lang = 'VN' | 'EN';

export type ColumnType = 'number' | 'text' | 'id' | 'time' | 'bool' | 'array';
export interface Column { name: string; type: ColumnType }
export interface Dataset { name: string; columns: Column[] }

export interface Dimension { column: string; bucket?: 'day' | 'week' | 'month' }
export interface Measure { agg: 'count' | 'count_distinct' | 'sum' | 'avg' | 'min' | 'max'; column?: string }
export type FilterOp = 'eq' | 'neq' | 'in' | 'gt' | 'gte' | 'lt' | 'lte' | 'between' | 'contains' | 'has' | 'is_null' | 'not_null';
export interface Filter { column: string; op: FilterOp; values?: string[] }
export interface Sort { key: string; desc?: boolean }
export interface QuerySpec {
  dataset: string;
  columns?: string[];
  dimensions?: Dimension[];
  measures?: Measure[];
  filters?: Filter[];
  sort?: Sort[];
  limit?: number;
  offset?: number;
}

export interface ResultColumn { key: string; column?: string; agg?: string; bucket?: string; type: ColumnType }
export type Row = (string | null)[];
export interface QueryResult { columns: ResultColumn[]; rows: Row[]; truncated: boolean }
export interface BatchItem { data?: QueryResult | null; error?: { code: string; message: string } | null }

export interface Widget { id: string; title: string; viz: string; size: number; query: QuerySpec }
export interface Dashboard { id: string; name: string; widgets: Widget[]; version: number; updated_at: string }

const BATCH = 25;
const NAME_CHUNK = 100;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function useDatasets() {
  return useQuery({
    queryKey: ['admin-datasets'],
    queryFn: async () => (await api<{ datasets: Dataset[] }>('/admin/datasets')).datasets,
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });
}

async function runBatch(specs: QuerySpec[]): Promise<BatchItem[]> {
  const chunks: QuerySpec[][] = [];
  for (let i = 0; i < specs.length; i += BATCH) chunks.push(specs.slice(i, i + BATCH));
  const parts = await Promise.all(
    chunks.map((queries) => api<{ results: BatchItem[] }>('/admin/query', { method: 'POST', body: { queries } })),
  );
  return parts.flatMap((p) => p.results);
}

/** Every spec in one POST /admin/query (batches of 25); each item answers its spec on its own. */
export function useAdminQueries(specs: QuerySpec[]) {
  const q = useQuery({
    queryKey: ['admin-query', specs],
    queryFn: () => runBatch(specs),
    enabled: specs.length > 0,
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: false,
    staleTime: 60_000,
  });
  // isPlaceholderData: items are still the previous specs' answers (keepPreviousData).
  return { items: q.data, isLoading: q.isLoading, isPlaceholderData: q.isPlaceholderData, error: q.error, refetch: q.refetch };
}

export function useAdminQuery(spec: QuerySpec | null) {
  const r = useAdminQueries(spec ? [spec] : []);
  return { ...r, item: r.items?.[0] };
}

/** id → display name (or username) for the given account ids, in one batch. */
export function useUserNames(ids: string[]): Map<string, string> {
  const unique = Array.from(new Set(ids.filter((id) => UUID.test(id)))).sort();
  const key = unique.join(',');
  const specs = useMemo(() => {
    const out: QuerySpec[] = [];
    for (let i = 0; i < unique.length; i += NAME_CHUNK) {
      const values = unique.slice(i, i + NAME_CHUNK);
      out.push({ dataset: 'users', columns: ['id', 'display_name', 'username'], filters: [{ column: 'id', op: 'in', values }], limit: values.length });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const { items } = useAdminQueries(specs);
  return useMemo(() => {
    const names = new Map<string, string>();
    for (const it of items ?? []) {
      for (const [id, display, username] of it.data?.rows ?? []) {
        const name = display || username;
        if (id && name) names.set(id, name);
      }
    }
    return names;
  }, [items]);
}

export class DashboardConflictError extends Error {
  constructor() {
    super('DASHBOARD_CONFLICT');
    this.name = 'DashboardConflictError';
  }
}

export function useDashboards() {
  return useQuery({
    queryKey: ['admin-dashboards'],
    queryFn: async () => (await api<{ dashboards: Dashboard[] }>('/admin/dashboards')).dashboards,
    refetchOnWindowFocus: false,
  });
}

/** POST when new, PUT with the version read otherwise; a stale version is a DashboardConflictError. */
export async function saveDashboard(d: { id?: string; name: string; widgets: Widget[]; version?: number }): Promise<Dashboard> {
  try {
    if (!d.id) return await api<Dashboard>('/admin/dashboards', { method: 'POST', body: { name: d.name, widgets: d.widgets } });
    return await api<Dashboard>(`/admin/dashboards/${d.id}`, { method: 'PUT', body: { name: d.name, widgets: d.widgets, version: d.version } });
  } catch (err) {
    if (err instanceof ApiError && err.status === 409) throw new DashboardConflictError();
    throw err;
  }
}

export function deleteDashboard(id: string) {
  return api<{ id: string }>(`/admin/dashboards/${id}`, { method: 'DELETE' });
}

export function banUser(id: string, reason: string, until?: string) {
  return api<{ account_id: string; is_banned: boolean }>(`/admin/users/${id}/ban`, { method: 'POST', body: { reason, ...(until ? { until } : {}) } });
}

export function unbanUser(id: string) {
  return api<{ account_id: string; is_banned: boolean }>(`/admin/users/${id}/unban`, { method: 'POST' });
}

/** Roles an admin can set on an account (user-service /admin/rbac); GUEST is never assigned by hand. */
export const EDITABLE_ROLES = ['CLIENT', 'FREELANCER', 'BOTH', 'SANDBOX', 'MODERATOR', 'ADMIN', 'SUPER_ADMIN'] as const;
export const STAFF_ROLES = new Set(['MODERATOR', 'ADMIN', 'SUPER_ADMIN']);
export const ROLE_LABEL: Record<string, [string, string]> = {
  CLIENT: ['Client (người thuê/mua)', 'Client'],
  FREELANCER: ['Freelancer (người bán)', 'Freelancer'],
  BOTH: ['Cả client và freelancer', 'Client and freelancer'],
  SANDBOX: ['Sandbox (ví testnet)', 'Sandbox (testnet wallet)'],
  MODERATOR: ['Kiểm duyệt viên', 'Moderator'],
  ADMIN: ['Quản trị viên', 'Admin'],
  SUPER_ADMIN: ['Quản trị cấp cao', 'Super admin'],
};

/** What to add and remove to go from one role set to another (only the editable roles are touched). */
export function roleChanges(from: string[], to: string[]): { add: string[]; remove: string[] } {
  const editable = new Set<string>(EDITABLE_ROLES);
  return {
    add: to.filter((r) => editable.has(r) && !from.includes(r)),
    remove: from.filter((r) => editable.has(r) && !to.includes(r)),
  };
}

/** Applies the changes one call at a time; stops at the first failure (what went through stays). */
export async function saveRoles(id: string, changes: { add: string[]; remove: string[] }) {
  for (const r of changes.add) await api(`/admin/rbac/accounts/${id}/roles/${r}`, { method: 'POST' });
  for (const r of changes.remove) await api(`/admin/rbac/accounts/${id}/roles/${r}`, { method: 'DELETE' });
}

export function isForbidden(err: unknown): boolean {
  return err instanceof ApiError && err.status === 403;
}

// --- labels ---

const DATASETS: Record<string, [string, string]> = {
  users: ['Người dùng', 'Users'],
  user_roles: ['Vai trò người dùng', 'User roles'],
  kyc_submissions: ['Hồ sơ KYC', 'KYC submissions'],
  jobs: ['Job', 'Jobs'],
  proposals: ['Đề xuất', 'Proposals'],
  contracts: ['Hợp đồng', 'Contracts'],
  assets: ['Tài sản', 'Assets'],
  orders: ['Đơn hàng', 'Orders'],
  payouts: ['Chi trả', 'Payouts'],
  refunds: ['Hoàn tiền', 'Refunds'],
  cases: ['Tranh chấp & vi phạm', 'Disputes & violations'],
  violation_reports: ['Báo cáo vi phạm', 'Violation reports'],
  billing_subscriptions: ['Thuê bao gói', 'Plan subscriptions'],
  billing_invoices: ['Hoá đơn gói', 'Plan invoices'],
  billing_credit_usage: ['Sổ AI Credit', 'AI Credit ledger'],
  billing_admin_audit: ['Nhật ký admin billing', 'Billing admin log'],
};

const COLUMNS: Record<string, [string, string]> = {
  id: ['ID', 'ID'],
  status: ['Trạng thái', 'Status'],
  created_at: ['Ngày tạo', 'Created'],
  updated_at: ['Cập nhật', 'Updated'],
  deleted_at: ['Ngày xoá', 'Deleted'],
  title: ['Tiêu đề', 'Title'],
  category: ['Danh mục', 'Category'],
  currency: ['Tiền tệ', 'Currency'],
  amount: ['Số tiền', 'Amount'],
  reason: ['Lý do', 'Reason'],
  kind: ['Loại', 'Kind'],
  executed_at: ['Thực hiện lúc', 'Executed'],
  order_id: ['Đơn hàng', 'Order'],
  asset_id: ['Tài sản', 'Asset'],
  job_id: ['Job', 'Job'],
  case_id: ['Vụ việc', 'Case'],
  buyer_id: ['Người mua', 'Buyer'],
  seller_id: ['Người bán', 'Seller'],
  client_id: ['Client', 'Client'],
  freelancer_id: ['Freelancer', 'Freelancer'],
  owner_id: ['Chủ sở hữu', 'Owner'],
  account_id: ['Tài khoản', 'Account'],
  price_vnd: ['Giá (VND)', 'Price (VND)'],
  // users
  username: ['Tên đăng nhập', 'Username'],
  email: ['Email', 'Email'],
  display_name: ['Tên hiển thị', 'Display name'],
  is_banned: ['Bị khoá', 'Banned'],
  ban_reason: ['Lý do khoá', 'Ban reason'],
  ban_until: ['Khoá đến', 'Banned until'],
  roles: ['Vai trò', 'Roles'],
  role: ['Vai trò', 'Role'],
  assigned_at: ['Gán lúc', 'Assigned'],
  kyc_status: ['KYC', 'KYC'],
  country: ['Quốc gia', 'Country'],
  rating_avg: ['Đánh giá TB', 'Avg rating'],
  rating_count: ['Số đánh giá', 'Ratings'],
  last_login_at: ['Đăng nhập gần nhất', 'Last login'],
  last_seen_at: ['Hoạt động gần nhất', 'Last seen'],
  onboarding_completed_at: ['Xong onboarding', 'Onboarded'],
  // kyc
  profile_id: ['Hồ sơ', 'Profile'],
  doc_type: ['Loại giấy tờ', 'Document type'],
  reject_code: ['Mã từ chối', 'Reject code'],
  submitted_at: ['Nộp lúc', 'Submitted'],
  reviewed_at: ['Duyệt lúc', 'Reviewed'],
  reviewed_by: ['Người duyệt', 'Reviewer'],
  // jobs, proposals, contracts
  project_type: ['Loại dự án', 'Project type'],
  level: ['Cấp độ', 'Level'],
  visibility: ['Hiển thị', 'Visibility'],
  budget_type: ['Kiểu ngân sách', 'Budget type'],
  budget_min_vnd: ['Ngân sách từ (VND)', 'Budget from (VND)'],
  budget_max_vnd: ['Ngân sách đến (VND)', 'Budget to (VND)'],
  duration_days: ['Số ngày', 'Days'],
  deadline: ['Hạn chót', 'Deadline'],
  flagged: ['Bị gắn cờ', 'Flagged'],
  close_reason: ['Lý do đóng', 'Close reason'],
  published_at: ['Đăng lúc', 'Published'],
  closed_at: ['Đóng lúc', 'Closed'],
  days: ['Số ngày', 'Days'],
  client_status: ['Trạng thái phía client', 'Client status'],
  withdrawn_at: ['Rút lúc', 'Withdrawn'],
  rights_kind: ['Loại quyền', 'Rights'],
  sent_at: ['Gửi lúc', 'Sent'],
  signed_at: ['Ký lúc', 'Signed'],
  // assets
  asset_type: ['Loại tài sản', 'Asset type'],
  sale_status: ['Trạng thái bán', 'Sale status'],
  license: ['Giấy phép', 'License'],
  detection_verdict: ['Kết quả đối chiếu đã lưu (thô)', 'Stored detection verdict (raw)'],
  size_bytes: ['Dung lượng (byte)', 'Size (bytes)'],
  popularity: ['Độ phổ biến', 'Popularity'],
  listed_at: ['Đăng bán lúc', 'Listed'],
  // orders, payouts
  order_code: ['Mã đơn', 'Order code'],
  payment_rail: ['Phương thức', 'Payment rail'],
  platform_fee: ['Phí nền tảng', 'Platform fee'],
  seller_net: ['Người bán nhận', 'Seller net'],
  funded_at: ['Thanh toán lúc', 'Funded'],
  completed_at: ['Hoàn tất lúc', 'Completed'],
  // cases, reports
  case_no: ['Mã vụ việc', 'Case no.'],
  opener_id: ['Người mở', 'Opened by'],
  assigned_to: ['Người xử lý', 'Assignee'],
  sla_due_at: ['Hạn SLA', 'SLA due'],
  reporter_id: ['Người báo cáo', 'Reporter'],
  claim_type: ['Loại khiếu nại', 'Claim type'],
  is_rights_holder: ['Là chủ quyền', 'Rights holder'],
  email_verified: ['Email đã xác minh', 'Email verified'],
  // billing
  plan_code: ['Gói', 'Plan'],
  rail: ['Kênh thanh toán', 'Payment rail'],
  current_period_start: ['Kỳ bắt đầu', 'Period start'],
  current_period_end: ['Kỳ kết thúc', 'Period end'],
  grace_ends_at: ['Hết ân hạn', 'Grace ends'],
  renew: ['Tự gia hạn', 'Renews'],
  number: ['Số hoá đơn', 'Invoice no.'],
  subscription_id: ['Thuê bao', 'Subscription'],
  amount_vnd: ['Số tiền (VND)', 'Amount (VND)'],
  is_intro: ['Giá tháng đầu', 'Intro price'],
  expires_at: ['Hết hạn lúc', 'Expires'],
  paid_at: ['Trả lúc', 'Paid'],
  admin_id: ['Admin', 'Admin'],
  action: ['Thao tác', 'Action'],
  target: ['Đối tượng', 'Target'],
  before: ['Trước', 'Before'],
  after: ['Sau', 'After'],
};

const DATASET_COLUMNS: Record<string, Record<string, [string, string]>> = {
  kyc_submissions: { status: ['Trạng thái duyệt', 'Review status'] },
  payouts: { kind: ['Loại chi trả', 'Payout kind'] },
  billing_invoices: { kind: ['Loại hoá đơn', 'Invoice kind'] },
  billing_credit_usage: { amount: ['Số Credit', 'Credits'], kind: ['Loại giao dịch', 'Entry kind'] },
};

export function datasetLabel(name: string, lang: Lang): string {
  const l = DATASETS[name];
  return l ? l[lang === 'VN' ? 0 : 1] : name;
}

export function columnLabel(dataset: string, column: string, lang: Lang): string {
  const l = DATASET_COLUMNS[dataset]?.[column] ?? COLUMNS[column];
  return l ? l[lang === 'VN' ? 0 : 1] : column;
}

const AGGS: Record<Measure['agg'], [string, string]> = {
  count: ['Số dòng', 'Rows'],
  count_distinct: ['Số giá trị khác nhau', 'Distinct'],
  sum: ['Tổng', 'Sum'],
  avg: ['Trung bình', 'Average'],
  min: ['Nhỏ nhất', 'Min'],
  max: ['Lớn nhất', 'Max'],
};
const BUCKETS: Record<string, [string, string]> = { day: ['theo ngày', 'by day'], week: ['theo tuần', 'by week'], month: ['theo tháng', 'by month'] };

export function aggLabel(agg: Measure['agg'], lang: Lang): string {
  return AGGS[agg]?.[lang === 'VN' ? 0 : 1] ?? agg;
}

export function bucketLabel(bucket: string, lang: Lang): string {
  return BUCKETS[bucket]?.[lang === 'VN' ? 0 : 1] ?? bucket;
}

/** Header of a result column: "Tổng Số tiền", "Ngày tạo theo tháng", or the column label. */
export function resultLabel(dataset: string, col: ResultColumn, lang: Lang): string {
  if (col.agg === 'count') return aggLabel('count', lang);
  const name = columnLabel(dataset, col.column ?? col.key, lang);
  if (col.agg) return `${aggLabel(col.agg as Measure['agg'], lang)} ${name}`;
  if (col.bucket) return `${name} ${bucketLabel(col.bucket, lang)}`;
  return name;
}

// --- formatting ---

const MONEY = new Set(['amount', 'platform_fee', 'seller_net']);

/** Columns that hold an account id: shown as the person's name, linked to their page. */
export const USER_ID_COLUMNS = new Set([
  'client_id', 'freelancer_id', 'owner_id', 'buyer_id', 'seller_id', 'opener_id', 'reporter_id',
  'account_id', 'profile_id', 'assigned_to', 'reviewed_by', 'admin_id',
]);

/** Roles an admin may ban; anyone with another role is staff (ADR-036 D11, same list as the server). */
export const BANNABLE_ROLES = new Set(['GUEST', 'CLIENT', 'FREELANCER', 'BOTH']);

/** A Postgres array as text ("{A,B}") → its items. */
export function parseArray(v: string | null): string[] {
  return (v ?? '').replace(/^\{|\}$/g, '').split(',').filter(Boolean);
}

/** The currency of a money cell: the row's currency column, else a single-value currency filter of the spec. */
export function currencyOf(spec: QuerySpec, cols: ResultColumn[], row: Row): string | null {
  const i = cols.findIndex((c) => c.column === 'currency' && !c.agg);
  if (i >= 0 && row[i]) return row[i];
  const f = spec.filters?.find((x) => x.column === 'currency' && (x.op === 'eq' || x.op === 'in') && x.values?.length === 1);
  return f?.values?.[0] ?? null;
}

const TIME = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/;

/** The server writes times in Asia/Ho_Chi_Minh (ADR-036 D5): show its wall clock as written. */
function formatTime(v: string, bucket?: string): string {
  const t = TIME.exec(v);
  if (!t) return v;
  const [, y, mo, d, h, mi] = t;
  if (bucket === 'month') return `${mo}/${y}`;
  if (bucket || h === undefined) return `${d}/${mo}/${y}`;
  return `${d}/${mo}/${y} ${h}:${mi}`;
}

function formatNumber(v: string, lang: Lang): string {
  const n = Number(v);
  if (!Number.isFinite(n) || Math.abs(n) > Number.MAX_SAFE_INTEGER) return v;
  return n.toLocaleString(lang === 'VN' ? 'vi-VN' : 'en-US', { maximumFractionDigits: 2 });
}

export function formatCell(
  col: ResultColumn,
  value: string | null,
  ctx: { spec: QuerySpec; cols: ResultColumn[]; row: Row },
  lang: Lang,
): string {
  const vn = lang === 'VN';
  const counted = col.agg === 'count' || col.agg === 'count_distinct';
  if (value === null) {
    if (ctx.spec.dataset === 'jobs' && col.column === 'title' && !col.agg) return vn ? 'Job bảo mật' : 'Confidential job';
    return '—';
  }
  if (!counted && col.column?.endsWith('_vnd')) return formatVND(Math.round(Number(value)));
  if (!counted && col.column && MONEY.has(col.column)) {
    const cur = currencyOf(ctx.spec, ctx.cols, ctx.row);
    if (cur === 'VND') return formatVND(Math.round(Number(value)));
    if (cur === 'AVAX_WEI') return `${value} (demo)`;
    return value;
  }
  switch (col.type) {
    case 'bool':
      return value === 'true' ? (vn ? 'Có' : 'Yes') : (vn ? 'Không' : 'No');
    case 'time':
      return formatTime(value, col.bucket);
    case 'array':
      return parseArray(value).join(', ');
    case 'number':
      return formatNumber(value, lang);
  }
  return value;
}

// --- list screens ---

export interface ListChip { label: [string, string]; where: Filter[] }
export interface ListPreset {
  dataset: string;
  columns: string[];
  /** Text column the search box matches with contains; no box without one. */
  search?: string;
  searchNote?: [string, string];
  /** Deleting keeps the row's status ("open", "LISTED"): show such rows only under a chip on deleted_at. */
  hideDeleted?: boolean;
  filters: ListChip[];
}

/** where, plus "not deleted" for a preset that hides deleted rows, unless where asks about deleted_at itself. */
export function withoutDeleted(preset: ListPreset, where: Filter[]): Filter[] {
  return preset.hideDeleted && !where.some((f) => f.column === 'deleted_at') ? [...where, { column: 'deleted_at', op: 'is_null' }] : where;
}

const eq = (column: string, value: string): Filter[] => [{ column, op: 'eq', values: [value] }];

export const ADMIN_LIST_PRESETS: Record<'users' | 'jobs' | 'assets' | 'orders' | 'cases' | 'subscriptions' | 'invoices' | 'credits', ListPreset> = {
  users: {
    dataset: 'users',
    columns: ['display_name', 'username', 'email', 'status', 'is_banned', 'roles', 'kyc_status', 'created_at', 'last_login_at', 'id'],
    search: 'email',
    filters: [
      { label: ['Đang hoạt động', 'Active'], where: [...eq('status', 'active'), ...eq('is_banned', 'false')] },
      { label: ['Bị khoá', 'Banned'], where: eq('is_banned', 'true') },
      { label: ['Đã xoá', 'Deleted'], where: [{ column: 'deleted_at', op: 'not_null' }] },
    ],
  },
  jobs: {
    dataset: 'jobs',
    columns: ['title', 'client_id', 'status', 'visibility', 'category', 'budget_min_vnd', 'budget_max_vnd', 'flagged', 'created_at', 'id', 'deleted_at'],
    search: 'title',
    hideDeleted: true,
    searchNote: ['Tìm theo tiêu đề chỉ ra job công khai; job bảo mật không có tiêu đề.', 'Title search only finds public jobs; confidential jobs have no title.'],
    filters: [
      { label: ['Nháp', 'Draft'], where: eq('status', 'draft') },
      { label: ['Đang mở', 'Open'], where: eq('status', 'open') },
      { label: ['Đã đóng', 'Closed'], where: eq('status', 'closed') },
      { label: ['Bị gắn cờ', 'Flagged'], where: eq('flagged', 'true') },
      { label: ['Đã xoá', 'Deleted'], where: [{ column: 'deleted_at', op: 'not_null' }] },
    ],
  },
  assets: {
    dataset: 'assets',
    columns: ['title', 'owner_id', 'category', 'asset_type', 'status', 'sale_status', 'price_vnd', 'created_at', 'id', 'deleted_at'],
    search: 'title',
    hideDeleted: true,
    filters: [
      { label: ['Nháp', 'Draft'], where: eq('sale_status', 'DRAFT') },
      { label: ['Đang bán', 'Listed'], where: eq('sale_status', 'LISTED') },
      { label: ['Tạm dừng', 'Paused'], where: eq('sale_status', 'PAUSED') },
      { label: ['Đã xoá', 'Deleted'], where: [{ column: 'deleted_at', op: 'not_null' }] },
    ],
  },
  orders: {
    dataset: 'orders',
    columns: ['order_code', 'buyer_id', 'seller_id', 'payment_rail', 'currency', 'amount', 'platform_fee', 'status', 'created_at', 'id'],
    search: 'order_code',
    filters: [
      { label: ['Chờ thanh toán', 'Awaiting payment'], where: eq('status', 'AWAITING_PAYMENT') },
      { label: ['Trong hạn khiếu nại', 'Claim window'], where: eq('status', 'CLAIM_WINDOW') },
      { label: ['Tranh chấp', 'Disputed'], where: eq('status', 'DISPUTED') },
      { label: ['Hoàn tất', 'Completed'], where: eq('status', 'COMPLETED') },
      { label: ['Chờ hoàn tiền', 'Refund pending'], where: eq('status', 'REFUND_PENDING') },
      { label: ['Đã hoàn tiền', 'Refunded'], where: eq('status', 'REFUNDED') },
      { label: ['Hết hạn', 'Expired'], where: eq('status', 'EXPIRED') },
      { label: ['Đã huỷ', 'Cancelled'], where: eq('status', 'CANCELLED') },
      { label: ['Chỉ VietQR', 'VietQR only'], where: eq('payment_rail', 'FIAT_QR') },
    ],
  },
  cases: {
    dataset: 'cases',
    columns: ['case_no', 'kind', 'status', 'category', 'opener_id', 'currency', 'amount', 'assigned_to', 'sla_due_at', 'created_at', 'id'],
    search: 'case_no',
    filters: [
      { label: ['Tranh chấp đơn hàng', 'Order disputes'], where: eq('kind', 'order_dispute') },
      { label: ['Tranh chấp hệ thống', 'System disputes'], where: eq('kind', 'system_dispute') },
      { label: ['Vi phạm', 'Violations'], where: eq('kind', 'violation') },
    ],
  },
  subscriptions: {
    dataset: 'billing_subscriptions',
    columns: ['account_id', 'plan_code', 'rail', 'status', 'current_period_end', 'grace_ends_at', 'renew', 'created_at', 'id'],
    filters: [
      { label: ['Đang hoạt động', 'Active'], where: eq('status', 'active') },
      { label: ['Đang ân hạn', 'In grace'], where: eq('status', 'grace') },
      { label: ['Đã hết hạn', 'Expired'], where: eq('status', 'expired') },
      { label: ['VietQR', 'VietQR'], where: eq('rail', 'vietqr') },
      { label: ['Stripe', 'Stripe'], where: eq('rail', 'stripe') },
      { label: ['Admin tặng', 'Granted by admin'], where: eq('rail', 'manual') },
    ],
  },
  invoices: {
    dataset: 'billing_invoices',
    columns: ['number', 'account_id', 'plan_code', 'kind', 'rail', 'amount_vnd', 'is_intro', 'status', 'paid_at', 'created_at', 'id'],
    search: 'number',
    filters: [
      { label: ['Đã trả', 'Paid'], where: eq('status', 'paid') },
      { label: ['Đang mở', 'Open'], where: eq('status', 'open') },
      { label: ['Hết hạn', 'Expired'], where: eq('status', 'expired') },
      { label: ['Đã huỷ', 'Void'], where: eq('status', 'void') },
    ],
  },
  credits: {
    dataset: 'billing_credit_usage',
    columns: ['created_at', 'kind', 'amount', 'reason'],
    filters: [],
  },
};
