// The asset_draft_fill output and how picked suggestions reach the upload form (spec 2026-12-07 §3.4–3.5).
// Pure, like lib/jobAi.ts: guard the JSON ai-service returned, turn it into review rows, and build
// the form patch from what the seller ticked. A field the seller filled changes only with Replace;
// tags merge. License and price come only from what the bundle stated ('found'); the reference
// price is a hint and is never applied.
import { MAX_TAGS, normalizeTag, type AssetType, type License } from './assets';
import type { AiField, AiStatus } from './jobAi';
import type { LicenseDrafts } from './licenses';

export interface ReferencePrice { value: number; low: number; high: number; source: string }

export interface AssetAiOutput {
  title: AiField<string>;
  description: AiField<string>;
  category: AiField<string> & { new_name?: string | null };
  asset_type: AiField<AssetType>;
  tags: AiField<string[]>;
  license: AiField<License>;
  suggested_price_vnd: AiField<number>;
  reference_price_vnd?: ReferencePrice | null;
  missing: string[];
}

const STATUSES: readonly string[] = ['found', 'inferred', 'unclear'];
const TYPES: readonly string[] = ['source_code', 'template_web', 'mobile_app', 'workflow'];
const TIERS: readonly string[] = ['personal', 'commercial', 'extended'];

type Check = (v: unknown) => boolean;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str: Check = (v) => typeof v === 'string';
const oneOf = (xs: readonly string[]): Check => (v) => typeof v === 'string' && xs.includes(v);
const strList: Check = (v) => Array.isArray(v) && v.every(str);
const money: Check = (v) => Number.isInteger(v) && (v as number) >= 0;

const FIELDS: Record<string, Check> = {
  title: str, description: str, category: str, asset_type: oneOf(TYPES), tags: strList,
  license: oneOf(TIERS), suggested_price_vnd: money,
};

/** The output of a succeeded asset_draft_fill run, or null when it is not that shape. */
export function parseAssetAiOutput(raw: string): AssetAiOutput | null {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isObj(data) || !strList(data.missing)) return null;
  for (const [k, check] of Object.entries(FIELDS)) {
    const f = data[k];
    if (!isObj(f) || !oneOf(STATUSES)(f.status) || !str(f.reason ?? '')) return null;
    if (f.value !== null && !check(f.value)) return null;
  }
  const cat = data.category as Record<string, unknown>;
  if (cat.new_name != null && !str(cat.new_name)) return null;
  const ref = data.reference_price_vnd;
  if (ref != null && !(isObj(ref) && money(ref.value))) data.reference_price_vnd = null; // a hint only: drop, never fail
  return data as unknown as AssetAiOutput;
}

export type AssetRowKey = 'title' | 'category' | 'asset_type' | 'tags' | 'description' | 'license';
export type CategoryValue = { slug: string; custom: string };
export type LicenseValue = { tier: License; vnd: number | null };
export type AssetRowValue = string | string[] | CategoryValue | LicenseValue | null;

export interface AssetRow {
  key: AssetRowKey;
  /** null = nothing to apply, shown as "needs confirming". */
  value: AssetRowValue;
  status: AiStatus;
  reason: string;
}

/** Rows in form order. `categories` are the slugs the server lists: anything else is not applicable. */
export function buildAssetRows(o: AssetAiOutput, categories: string[]): AssetRow[] {
  const row = (key: AssetRowKey, f: AiField<unknown>, value: AssetRowValue): AssetRow => ({ key, value, status: f.status, reason: f.reason ?? '' });
  const slug = o.category.value;
  const custom = slug === 'other' ? (o.category.new_name ?? '').trim() : '';
  const stated = o.license.status === 'found' && o.license.value;
  const price = o.suggested_price_vnd.status === 'found' ? o.suggested_price_vnd.value : null;
  return [
    row('title', o.title, o.title.value?.trim() || null),
    row('category', o.category, slug && categories.includes(slug) ? { slug, custom } : null),
    row('asset_type', o.asset_type, o.asset_type.value),
    row('description', o.description, o.description.value?.trim() || null),
    row('tags', o.tags, o.tags.value?.length ? o.tags.value : null),
    // A price belongs to a tier: without a stated tier there is nothing to put it on.
    stated
      ? row('license', o.license, { tier: o.license.value as License, vnd: price })
      : { key: 'license', value: null, status: 'unclear', reason: o.license.reason || o.suggested_price_vnd.reason || '' },
  ];
}

export interface AssetPick {
  key: AssetRowKey;
  checked: boolean;
  /** The suggestion, possibly edited by the seller. */
  value: AssetRowValue;
  /** Overwrite a field the seller already filled. */
  replace: boolean;
}

/** The upload form fields a suggestion can touch. */
export interface AssetAiForm {
  title: string;
  description: string;
  category: string;
  customCategory: string;
  asset_type: AssetType;
  tags: string[];
  licenses: LicenseDrafts;
}

/** Fields that hold the seller's own value (the default asset type does not count). */
export function filledFields(f: AssetAiForm, tier?: License): Partial<Record<AssetRowKey, boolean>> {
  return {
    title: !!f.title.trim(), description: !!f.description.trim(), category: !!f.category,
    asset_type: f.asset_type !== 'source_code', license: !!tier && f.licenses[tier].on,
  };
}

export function mergeTags(base: string[], add: string[]): string[] {
  const out = [...base];
  for (const raw of add) {
    const x = normalizeTag(raw);
    if (x && !out.includes(x) && out.length < MAX_TAGS) out.push(x);
  }
  return out;
}

export function applyAssetPicks(picks: AssetPick[], form: AssetAiForm): Partial<AssetAiForm> {
  const p: Partial<AssetAiForm> = {};
  for (const k of picks) {
    if (!k.checked || k.value === null) continue;
    if (k.key === 'tags') {
      p.tags = mergeTags(form.tags, k.value as string[]);
      continue;
    }
    const tier = k.key === 'license' ? (k.value as LicenseValue).tier : undefined;
    if (filledFields(form, tier)[k.key] && !k.replace) continue;
    switch (k.key) {
      case 'title': p.title = String(k.value).trim(); break;
      case 'description': p.description = String(k.value).trim(); break;
      case 'asset_type': p.asset_type = k.value as AssetType; break;
      case 'category': {
        const c = k.value as CategoryValue;
        p.category = c.slug;
        p.customCategory = c.custom;
        break;
      }
      case 'license': {
        const { tier: t, vnd } = k.value as LicenseValue;
        const cur = form.licenses[t];
        p.licenses = { ...form.licenses, [t]: { ...cur, on: true, price_vnd: vnd != null ? String(vnd) : cur.price_vnd } };
        break;
      }
    }
  }
  return p;
}
