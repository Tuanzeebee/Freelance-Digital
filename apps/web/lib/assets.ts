'use client';
// Types + TanStack Query hooks for asset-service (services/asset-service/api/openapi.yaml).
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api, request } from './api';

export type AssetType = 'source_code' | 'template_web' | 'mobile_app' | 'workflow';
export type License = 'personal' | 'commercial' | 'extended';
export type AssetStatus =
  | 'DRAFT' | 'PENDING' | 'DETECTING' | 'PASSED' | 'HOLD' | 'REJECTED' | 'FAILED'
  | 'UPLOAD_FAILED' | 'REGISTERING' | 'REGISTERED' | 'ABANDONED';
export type SaleStatus = 'DRAFT' | 'LISTED' | 'PAUSED';

export interface Preview {
  tree: { path: string; size: number }[];
  readme?: { path: string; text: string } | null;
  languages: Record<string, number>;
}

/** A preview image (ADR-035). The public view carries only approved ones, without `status`. */
export interface AssetImage {
  id: string;
  w: number;
  h: number;
  status?: 'pending' | 'approved' | 'rejected';
  requested_at?: string;
}

/** One license an asset sells (ADR-050). */
export interface AssetLicense {
  tier: License;
  price_vnd: number;
  price_avax_wei: string;
  /** Extended only: 1 = exclusive, 2-10 = limited; null = unlimited (legacy). */
  slots: number | null;
  attribution_required: boolean;
  /** Exclusive only: licenses granted outside Prova before. */
  prior_licenses: 'none' | 'some' | null;
  prior_licenses_note: string | null;
  /** When the seller warranted the right to license; null for a legacy license. */
  warranty_at: string | null;
}

/** What anyone sees of a LISTED asset. */
export interface PublicAsset {
  id: string;
  /** Sold by a sandbox account: testnet price only. Sent to sandbox viewers (ADR-054). */
  demo?: boolean;
  title: string;
  description?: string;
  category: string;
  asset_type: AssetType;
  tags: string[];
  license: License;
  price_vnd: number | null;
  price_avax_wei: string | null;
  preview?: Preview | null;
  file_count: number;
  size_bytes: number;
  seller_id: string;
  seller_wallet?: string;
  onchain_asset_id?: string;
  registered_at?: string;
  listed_at?: string;
  version: number;
  parent_asset_id?: string | null;
  images?: AssetImage[];
  /** What a buyer can pick, cheapest rights first (ADR-050). Detail and browse carry it. */
  licenses?: AssetLicense[];
}

/** The owner's full view. */
export interface Asset extends Omit<PublicAsset, 'seller_id'> {
  owner_id: string;
  status: AssetStatus;
  status_reason?: string;
  sale_status: SaleStatus;
  content_hash?: string;
  detection_verdict?: string;
  tx_hash?: string;
  created_at: string;
  updated_at: string;
}

export const isFull = (a: Asset | PublicAsset | undefined): a is Asset => !!a && 'status' in a;

export const MAX_TAGS = 10;
export const normalizeTag = (s: string) => s.trim().toLowerCase().replace(/\s+/g, '-').slice(0, 32);

export interface Category {
  slug: string;
  name_vi: string;
  name_en: string;
}

export interface Page<T> {
  items: T[];
  next_cursor?: string;
}

export interface SearchResult {
  hits: PublicAsset[];
  page: number;
  total_pages: number;
  total_hits: number;
}

export interface UploadPlan {
  part_size: number;
  parts: { n: number; url: string }[];
  expires_at: string;
}

export interface RegisterParams {
  chain_id: number;
  contract: `0x${string}`;
  function: 'register';
  expected_signer: string;
  explorer_base: string;
  expires_at: string;
  args: {
    assetId: `0x${string}`;
    owner: `0x${string}`;
    contentHash: `0x${string}`;
    fingerprintRoot: `0x${string}`;
    cid: string;
    salt: `0x${string}`;
    nonce: string;
    deadline: string;
    attestation: `0x${string}`;
  };
}

export interface Ownership {
  registered: boolean;
  chain_id?: number;
  contract?: `0x${string}`;
  onchain_asset_id?: `0x${string}`;
  content_hash?: `0x${string}`;
  owner_wallet?: string;
  tx_hash?: string;
  registered_at?: string;
  explorer_tx_url?: string;
  explorer_address_url?: string;
}

export interface DailyStats {
  asset_id: string;
  day: string;
  views: number;
  unique_viewers: number;
  preview_clicks: number;
  buy_clicks: number;
  sales: number;
  revenue_vnd: number;
  revenue_wei: string;
}

export const assetKeys = {
  all: ['assets'] as const,
  categories: ['assets', 'categories'] as const,
  browse: (f: BrowseFilters) => ['assets', 'browse', f] as const,
  search: (f: SearchFilters) => ['assets', 'search', f] as const,
  detail: (id: string) => ['assets', 'detail', id] as const,
  mine: (status?: string) => ['assets', 'mine', status ?? ''] as const,
  ownership: (id: string) => ['assets', 'ownership', id] as const,
  analytics: (from: string, to: string, id?: string) => ['assets', 'analytics', from, to, id ?? ''] as const,
};

const qs = (o: Record<string, string | number | undefined | null>) => {
  const p = new URLSearchParams();
  Object.entries(o).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') p.set(k, String(v));
  });
  const s = p.toString();
  return s ? `?${s}` : '';
};

export function useCategories() {
  return useQuery({
    queryKey: assetKeys.categories,
    queryFn: () => api<Category[]>('/categories'),
    staleTime: 5 * 60_000,
  });
}

export interface BrowseFilters {
  sort?: 'newest' | 'price_asc' | 'price_desc' | 'popular';
  category?: string;
  asset_type?: AssetType | '';
}

/** Marketplace pages: four columns, four rows. */
export const MARKET_PAGE_SIZE = 16;

export function useBrowse(f: BrowseFilters) {
  return useInfiniteQuery({
    queryKey: assetKeys.browse(f),
    queryFn: ({ pageParam }) => api<Page<PublicAsset>>(`/assets${qs({ ...f, limit: MARKET_PAGE_SIZE, cursor: pageParam })}`),
    initialPageParam: '',
    getNextPageParam: (last) => last.next_cursor || undefined,
    staleTime: 30_000,
  });
}

export interface SearchFilters extends Omit<BrowseFilters, 'sort'> {
  q?: string;
  min_vnd?: number;
  max_vnd?: number;
  page?: number;
  sort?: 'newest' | 'price_asc' | 'price_desc' | 'popular' | 'relevance';
}

export function useSearch(f: SearchFilters, enabled = true) {
  return useQuery({
    queryKey: assetKeys.search(f),
    queryFn: () => api<SearchResult>(`/assets/search${qs({ ...f, limit: MARKET_PAGE_SIZE })}`),
    placeholderData: keepPreviousData,
    enabled,
    retry: false, // 503 SEARCH_UNAVAILABLE is shown, not retried
  });
}

const PROCESSING: AssetStatus[] = ['DRAFT', 'PENDING', 'DETECTING', 'REGISTERING'];

/** Images anyone may see, in order: the first is the cover. */
export const shownImages = (a: { images?: AssetImage[] }) => (a.images ?? []).filter((i) => !i.status || i.status === 'approved');
export const assetImageUrl = (assetId: string, imageId: string, size: 'thumb' | 'lg') => `/api/v1/assets/${assetId}/images/${imageId}/${size}`;
export const MAX_ASSET_IMAGES = 8;
export const MAX_IMAGE_BYTES = 5 << 20;
export const IMAGE_ACCEPT = '.png,.jpg,.jpeg,.webp';
/** How long the owner's view keeps polling an image that waits for moderation. */
const MODERATION_POLL_MS = 2 * 60_000;
const awaitingModeration = (a: Asset) =>
  (a.images ?? []).some((i) => i.status === 'pending' && Date.now() - Date.parse(i.requested_at ?? '') < MODERATION_POLL_MS);

/** Detail + ETag. Polls while the pipeline is working on the asset. */
export function useAsset(id: string | undefined) {
  return useQuery({
    queryKey: assetKeys.detail(id ?? ''),
    enabled: !!id,
    queryFn: async () => {
      const res = await request<Asset | PublicAsset>(`/assets/${id}`);
      return { asset: res.data, etag: res.headers.get('ETag') ?? undefined };
    },
    refetchInterval: (q) => {
      const a = q.state.data?.asset;
      return isFull(a) && ((PROCESSING.includes(a.status) && a.status !== 'DRAFT') || awaitingModeration(a)) ? 3000 : false;
    },
  });
}

export function useMyAssets(status?: AssetStatus) {
  return useInfiniteQuery({
    queryKey: assetKeys.mine(status),
    queryFn: ({ pageParam }) => api<Page<Asset>>(`/me/assets${qs({ status, limit: 48, cursor: pageParam })}`),
    initialPageParam: '',
    getNextPageParam: (last) => last.next_cursor || undefined,
  });
}

export function useOwnership(id: string | undefined) {
  return useQuery({
    queryKey: assetKeys.ownership(id ?? ''),
    enabled: !!id,
    queryFn: () => api<Ownership>(`/assets/${id}/ownership`),
  });
}

export function useAnalytics(from: string, to: string, assetId?: string) {
  return useQuery({
    queryKey: assetKeys.analytics(from, to, assetId),
    queryFn: () => api<DailyStats[]>(`/me/assets/analytics${qs({ from, to, asset_id: assetId })}`),
  });
}

export interface CreateAssetInput {
  title: string;
  description?: string;
  category: string;
  asset_type: AssetType;
  tags: string[];
  license: License;
  file_name: string;
  file_size: number;
  sha256?: string;
  parent_asset_id?: string;
}

export interface AssetPatch {
  title?: string;
  description?: string;
  category?: string;
  tags?: string[];
  license?: License;
  price_vnd?: number;
  price_avax_wei?: string;
  /** ADR-050: replaces the whole license set; not combinable with license/prices. */
  licenses?: LicenseInput[];
  rights_warranty?: boolean;
}

export interface LicenseInput {
  tier: License;
  price_vnd: number;
  price_avax_wei: string;
  slots?: number;
  attribution_required?: boolean;
  prior_licenses?: 'none' | 'some';
  prior_licenses_note?: string;
}

/** A license certificate as its buyer or seller sees it (ADR-050 D5). */
export interface IssuedLicense {
  code: string;
  order_id: string;
  asset_id: string;
  asset_title: string;
  asset_version: number;
  content_hash?: string;
  onchain_asset_id?: string;
  tx_hash?: string;
  buyer_id: string;
  seller_id: string;
  tier: License;
  slots: number | null;
  exclusive: boolean;
  project_name: string | null;
  attribution_required: boolean;
  terms_version: string | null;
  terms_accepted_at: string | null;
  prior_on_prova?: Record<string, number>;
  prior_declared: 'none' | 'some' | null;
  prior_note: string | null;
  issued_at: string;
  revoked_at: string | null;
}

/** GET /licenses/:code: what anyone holding a code sees (no buyer data). */
export interface LicenseVerification {
  code: string;
  status: 'ACTIVE' | 'REVOKED';
  asset_title: string;
  asset_version: number;
  content_hash?: string;
  onchain_asset_id?: string;
  tx_hash?: string;
  tier: License;
  exclusive: boolean;
  project_name: string | null;
  attribution_required: boolean;
  terms_version: string | null;
  issued_at: string;
  revoked_at: string | null;
}

export function useMyLicenses(role: 'buyer' | 'seller' = 'buyer', enabled = true) {
  return useQuery({
    queryKey: [...assetKeys.all, 'licenses', role],
    enabled,
    queryFn: async () => (await api<{ items: IssuedLicense[] }>(`/me/licenses?role=${role}`)).items,
  });
}

export function useLicenseVerification(code: string | undefined) {
  return useQuery({
    queryKey: ['license-verification', code ?? ''],
    enabled: !!code,
    retry: false,
    queryFn: () => api<LicenseVerification>(`/licenses/${encodeURIComponent(code ?? '')}`),
  });
}

/** Every write invalidates the asset caches it can affect. */
export function useAssetMutations() {
  const qc = useQueryClient();
  const done = () => qc.invalidateQueries({ queryKey: assetKeys.all });
  return {
    create: useMutation({
      mutationFn: (input: CreateAssetInput) => api<{ asset: Asset; upload: UploadPlan }>('/assets', { body: input }),
      onSuccess: done,
    }),
    completeUpload: useMutation({
      mutationFn: (v: { id: string; parts: { n: number; etag: string }[] }) =>
        api<Asset>(`/assets/${v.id}/upload-complete`, { body: { parts: v.parts } }),
      onSuccess: done,
    }),
    remove: useMutation({
      mutationFn: (id: string) => api<void>(`/assets/${id}`, { method: 'DELETE' }),
      onSuccess: done,
    }),
    update: useMutation({
      mutationFn: (v: { id: string; etag: string; patch: AssetPatch }) =>
        api<Asset>(`/assets/${v.id}`, { method: 'PATCH', body: v.patch, headers: { 'If-Match': v.etag } }),
      onSuccess: done,
    }),
    list: useMutation({ mutationFn: (id: string) => api<Asset>(`/assets/${id}/list`, { method: 'POST' }), onSuccess: done }),
    unlist: useMutation({ mutationFn: (id: string) => api<Asset>(`/assets/${id}/unlist`, { method: 'POST' }), onSuccess: done }),
    submitTx: useMutation({
      mutationFn: (v: { id: string; txHash: string }) => api<Asset>(`/assets/${v.id}/register-tx`, { body: { tx_hash: v.txHash } }),
      onSuccess: done,
    }),
    uploadImage: useMutation({
      mutationFn: (v: { id: string; file: File }) => uploadAssetImage(v.id, v.file),
      onSuccess: done,
    }),
    removeImage: useMutation({
      mutationFn: (v: { id: string; imageId: string }) => api<Asset>(`/assets/${v.id}/images/${v.imageId}`, { method: 'DELETE' }),
      onSuccess: done,
    }),
    setCover: useMutation({
      mutationFn: (v: { id: string; imageId: string }) => api<Asset>(`/assets/${v.id}/images/${v.imageId}/cover`, { method: 'POST' }),
      onSuccess: done,
    }),
    download: useMutation({
      mutationFn: (id: string) => api<{ url: string; expires_at: string; max_uses: number }>(`/assets/${id}/download`, { method: 'POST' }),
    }),
  };
}

const IMAGE_BUSY_RETRY_MS = [1000, 2000, 4000];

/** One preview image: presigned PUT straight to storage, then complete (re-encode + queue moderation).
 * IMAGE_BUSY (every decode slot taken) is retried with backoff. */
export async function uploadAssetImage(
  assetId: string,
  file: File,
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
): Promise<{ asset: Asset; imageId: string }> {
  const up = await api<{ image_id: string; upload_url: string; expires_at: string }>(`/assets/${assetId}/images`, { method: 'POST' });
  const put = await fetch(up.upload_url, { method: 'PUT', body: file, credentials: 'omit' });
  if (!put.ok) throw new Error(`Upload failed (${put.status})`);
  for (let attempt = 0; ; attempt++) {
    try {
      const asset = await api<Asset>(`/assets/${assetId}/images/${up.image_id}/complete`, { method: 'POST' });
      return { asset, imageId: up.image_id };
    } catch (err) {
      if ((err as { code?: string }).code !== 'IMAGE_BUSY' || attempt >= IMAGE_BUSY_RETRY_MS.length) throw err;
      await sleep(IMAGE_BUSY_RETRY_MS[attempt]);
    }
  }
}

/** register-params: 200 = ready, 202 = attestation being signed → poll. */
export async function fetchRegisterParams(id: string, signal?: AbortSignal): Promise<RegisterParams> {
  for (let i = 0; i < 20; i++) {
    const res = await request<RegisterParams | { retry_after: number }>(`/assets/${id}/register-params`, { signal });
    if (res.status === 200) return res.data as RegisterParams;
    const wait = ((res.data as { retry_after?: number })?.retry_after ?? 3) * 1000;
    await new Promise((r) => setTimeout(r, wait));
  }
  throw new Error('Attestation is taking too long, please retry.');
}

/** Fire-and-forget marketplace analytics (never blocks or surfaces errors). */
export function track(id: string, event: 'view' | 'preview_click' | 'buy_click') {
  api(`/assets/${id}/track`, { body: { event } }).catch(() => undefined);
}

// ---- multipart upload straight to MinIO -----------------------------------

/** Byte ranges of each part, in order (1-based part numbers). */
export function partRanges(size: number, partSize: number) {
  const out: { n: number; start: number; end: number }[] = [];
  for (let n = 1, start = 0; start < size; n++, start += partSize) {
    out.push({ n, start, end: Math.min(start + partSize, size) });
  }
  return out;
}

function putPart(url: string, blob: Blob, onProgress: (loaded: number) => void, signal?: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    xhr.upload.onprogress = (e) => onProgress(e.loaded);
    xhr.onload = () => {
      const etag = xhr.getResponseHeader('ETag');
      if (xhr.status >= 200 && xhr.status < 300 && etag) resolve(etag.replace(/"/g, ''));
      else reject(new Error(etag ? `Upload failed (${xhr.status})` : 'Storage did not expose ETag (CORS)'));
    };
    xhr.onerror = () => reject(new Error('Network error while uploading'));
    xhr.onabort = () => reject(new DOMException('Upload cancelled', 'AbortError'));
    signal?.addEventListener('abort', () => xhr.abort(), { once: true });
    xhr.send(blob);
  });
}

/**
 * Uploads `file` using the presigned plan: 3 parts in flight, each retried up
 * to 3 times. Returns the part list for upload-complete.
 */
export async function uploadParts(
  file: Blob,
  plan: UploadPlan,
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<{ n: number; etag: string }[]> {
  const ranges = partRanges(file.size, plan.part_size);
  const loaded = new Array<number>(ranges.length).fill(0);
  const report = () => onProgress(Math.min(1, loaded.reduce((a, b) => a + b, 0) / file.size));
  const results: { n: number; etag: string }[] = [];
  let next = 0;

  async function worker() {
    while (next < ranges.length) {
      const r = ranges[next++];
      const url = plan.parts.find((p) => p.n === r.n)?.url;
      if (!url) throw new Error(`No upload URL for part ${r.n}`);
      for (let attempt = 1; ; attempt++) {
        try {
          const etag = await putPart(url, file.slice(r.start, r.end), (l) => {
            loaded[r.n - 1] = l;
            report();
          }, signal);
          results.push({ n: r.n, etag });
          break;
        } catch (e) {
          if (signal?.aborted || attempt >= 3) throw e;
          loaded[r.n - 1] = 0;
          await new Promise((res) => setTimeout(res, 1000 * attempt));
        }
      }
    }
  }
  await Promise.all([worker(), worker(), worker()]);
  return results.sort((a, b) => a.n - b.n);
}

function readWithProgress(file: Blob, onProgress: (fraction: number) => void): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    r.onload = () => resolve(r.result as ArrayBuffer);
    r.onerror = () => reject(r.error);
    r.readAsArrayBuffer(file);
  });
}

/** Starts with a ZIP signature (a local file header, or the end record of an empty archive): reads 4 bytes. */
export async function isZipFile(file: Blob): Promise<boolean> {
  const b = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  return b[0] === 0x50 && b[1] === 0x4b && ((b[2] === 3 && b[3] === 4) || (b[2] === 5 && b[3] === 6));
}

/** Optional upload checksum; skipped for very large files (memory). `onProgress` reports the file read. */
export async function sha256Hex(file: Blob, maxBytes = 100 << 20, onProgress?: (fraction: number) => void): Promise<string | undefined> {
  if (file.size > maxBytes || typeof crypto === 'undefined' || !crypto.subtle) return undefined;
  const digest = await crypto.subtle.digest('SHA-256', onProgress ? await readWithProgress(file, onProgress) : await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}
