// Role dashboards (spec 2026-11-23-role-dashboards-design, ADR-061): one query per owning
// service, each block renders from its own response. Ranges are computed in Vietnam time
// (UTC+7, no DST) and sent as instants, half-open [from, to).
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';

import { api } from './api';
import { useSession } from './session';

export interface BuyerStats { spent: string; refunded: string; net_spent: string; completed: string; in_escrow: string; refund_pending: string }
export interface SellerStats { sales: string; paid_out: string; held: string; scheduled: string; clawed_back: string }
export interface EscrowStats {
  as_of: string;
  buyer: Record<string, BuyerStats>;
  seller: Record<string, SellerStats>;
  monthly: { month: string; currency: string; spent: string; refunded: string; sales: string }[];
  recent: { order_id: string; order_code: string; side: 'buyer' | 'seller'; asset_id: string; currency: string; amount: string; status: string; at: string }[];
  recent_total: number;
}
export interface JobStats {
  as_of: string;
  client: { jobs_open: number; jobs_in_progress: number; jobs_closed: number; contract_value_vnd: number; accepted_value_vnd: number };
  freelancer: { proposals_sent: number; proposals_accepted: number; contracts_active: number; accepted_value_vnd: number; open_value_vnd: number };
  monthly: { month: string; client_accepted_vnd: number; freelancer_accepted_vnd: number }[];
}
export interface BillingStats {
  as_of: string;
  plan_code: string;
  paid_vnd: number;
  credits_used: number;
  monthly: { month: string; paid_vnd: number }[];
  recent: { invoice_id: string; number: string; plan_code: string; rail: 'vietqr' | 'stripe'; amount_vnd: number; paid_at: string }[];
  recent_total: number;
}

export type RangeKey = '30d' | '90d' | '12m' | 'all';
export const RANGE_KEYS: RangeKey[] = ['30d', '90d', '12m', 'all'];

const VN = 7 * 3600_000;
/** 00:00 Vietnam time of the given VN calendar date, as an instant (Date.UTC normalises overflow). */
const vnMidnight = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d) - VN);

export function rangeBounds(key: RangeKey, now: Date): { from?: Date; to: Date } {
  const v = new Date(now.getTime() + VN);
  const [y, m, d] = [v.getUTCFullYear(), v.getUTCMonth(), v.getUTCDate()];
  switch (key) {
    case '30d': return { from: vnMidnight(y, m, d - 29), to: now };
    case '90d': return { from: vnMidnight(y, m, d - 89), to: now };
    case '12m': return { from: vnMidnight(y, m - 11, 1), to: now };
    default: return { to: now };
  }
}

export function rangeQuery(key: RangeKey, now: Date, limit = 10): string {
  const { from, to } = rangeBounds(key, now);
  const q = new URLSearchParams(from ? { from: from.toISOString() } : { all: 'true' });
  q.set('to', to.toISOString());
  q.set('limit', String(limit));
  return `?${q}`;
}

const PATHS = { escrow: '/me/escrow-stats', job: '/me/job-stats', billing: '/billing/stats' } as const;

/** One query per service. The key carries the account and the range, never the instants, so an
 * answer for a previous account lands under that account's key and is never shown for the new one. */
export function useDashboardStats(key: RangeKey, limit = 10) {
  const accountId = useSession()?.accountId;
  const opts = <T,>(svc: keyof typeof PATHS) => ({
    queryKey: ['dashboard-stats', svc, accountId, key, limit],
    queryFn: () => api<T>(PATHS[svc] + rangeQuery(key, new Date(), limit)),
    enabled: !!accountId,
    staleTime: 30_000,
  });
  return {
    escrow: useQuery(opts<EscrowStats>('escrow')),
    job: useQuery(opts<JobStats>('job')),
    billing: useQuery(opts<BillingStats>('billing')),
  };
}

const RANGE_STORE = 'prova.dashboard.range';

/** The chosen preset, remembered per browser (a convenience only). The dashboards are client-only
 * screens (dynamic, ssr: false), so reading storage while initialising cannot break hydration. */
export function useRangeKey(): [RangeKey, (k: RangeKey) => void] {
  const [key, setKey] = useState<RangeKey>(() => {
    try {
      const v = localStorage.getItem(RANGE_STORE);
      if (v && (RANGE_KEYS as string[]).includes(v)) return v as RangeKey;
    } catch { /* storage blocked */ }
    return '12m';
  });
  return [key, (k) => {
    setKey(k);
    try { localStorage.setItem(RANGE_STORE, k); } catch { /* storage blocked */ }
  }];
}

export interface Bucket { key: string; partial: boolean; values: number[] }

const monthOf = (d: Date) => new Date(d.getTime() + VN).toISOString().slice(0, 7);
const nextMonth = (k: string) => {
  const [y, m] = k.split('-').map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
};

/** Monthly rows → one bucket per month of the range (gaps are 0). The first bucket is partial when
 * the range starts inside it, the last one always (the month is still running). For "all" the chart
 * starts at the first month with data and groups by year above 36 months. Missing fields count 0. */
export function chartBuckets(
  monthly: { month: string; [k: string]: string | number }[], series: string[], key: RangeKey, now: Date,
): { buckets: Bucket[]; unit: 'month' | 'year' } {
  const sums = new Map<string, number[]>();
  for (const r of monthly) {
    const v = sums.get(r.month) ?? series.map(() => 0);
    series.forEach((s, i) => { v[i] += Number(r[s] ?? 0) || 0; });
    sums.set(r.month, v);
  }
  const last = monthOf(now);
  const { from } = rangeBounds(key, now);
  let first = from ? monthOf(from) : [...sums.keys()].sort()[0];
  if (!first) return { buckets: [], unit: 'month' };
  if (first > last) first = last;
  const firstPartial = !!from && new Date(from.getTime() + VN).getUTCDate() !== 1;
  const months: Bucket[] = [];
  for (let k = first; k <= last; k = nextMonth(k)) months.push({ key: k, partial: false, values: sums.get(k) ?? series.map(() => 0) });
  months[0].partial = firstPartial;
  months[months.length - 1].partial = true;
  if (months.length <= 36) return { buckets: months, unit: 'month' };
  const years = new Map<string, Bucket>();
  for (const b of months) {
    const y = b.key.slice(0, 4);
    const cur = years.get(y) ?? { key: y, partial: false, values: series.map(() => 0) };
    b.values.forEach((v, i) => { cur.values[i] += v; });
    years.set(y, cur);
  }
  const out = [...years.values()];
  out[0].partial = firstPartial || !first.endsWith('-01');
  out[out.length - 1].partial = true;
  return { buckets: out, unit: 'year' };
}

export type RecentType = 'asset_purchase' | 'asset_sale' | 'plan_invoice';
export interface RecentRow {
  at: string;
  type: RecentType;
  reference: string;
  /** Decimal string; AVAX_WEI never goes through Number. */
  amount: string;
  currency: 'VND' | 'AVAX_WEI';
  status: string;
  stripeTest: boolean;
}

/** Orders of one side plus paid invoices, newest first. AVAX demo orders only for SANDBOX viewers. */
export function mergeRecent(side: 'buyer' | 'seller', sandbox: boolean, escrow?: EscrowStats, billing?: BillingStats): RecentRow[] {
  const rows: RecentRow[] = [];
  for (const o of escrow?.recent ?? []) {
    if (o.side !== side || (o.currency !== 'VND' && !(sandbox && o.currency === 'AVAX_WEI'))) continue;
    rows.push({ at: o.at, type: side === 'buyer' ? 'asset_purchase' : 'asset_sale', reference: o.order_code,
      amount: o.amount, currency: o.currency as RecentRow['currency'], status: o.status, stripeTest: false });
  }
  for (const i of billing?.recent ?? []) {
    rows.push({ at: i.paid_at, type: 'plan_invoice', reference: i.number, amount: String(i.amount_vnd),
      currency: 'VND', status: 'PAID', stripeTest: i.rail === 'stripe' });
  }
  return rows.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

/** VND decimal string → number for display (A3: per-account sums stay below 2^53). */
export const vnd = (s: string | number | undefined) => Number(s ?? 0) || 0;

// --- Financial report CSV (spec §Web). Built in the browser, no dependency.

/** A text cell: a leading = + - @ tab or CR gets a ' so a spreadsheet never runs it as a formula;
 * a cell with , " or a newline is quoted with " doubled. */
export function csvCell(text: string): string {
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** YYYY-MM-DD HH:mm in Vietnam time. */
export function vnDateTime(iso: string): string {
  return new Date(Date.parse(iso) + VN).toISOString().slice(0, 16).replace('T', ' ');
}

/** date,type,reference,amount,currency,status. amount stays plain digits so it stays a number. */
export function buildCsv(rows: RecentRow[]): string {
  const lines = ['date,type,reference,amount,currency,status'];
  for (const r of rows) {
    const amount = /^\d+$/.test(r.amount) ? r.amount : '0';
    const status = r.stripeTest ? `${r.status} (stripe test)` : r.status;
    lines.push([vnDateTime(r.at), r.type, csvCell(r.reference), amount, r.currency, csvCell(status)].join(','));
  }
  return lines.join('\r\n') + '\r\n';
}

const ymd = (d: Date) => new Date(d.getTime() + VN).toISOString().slice(0, 10).replace(/-/g, '');

export function reportFileName(role: 'client' | 'freelancer', from: Date | undefined, to: Date, partial: boolean): string {
  return `prova-report-${role}-${from ? ymd(from) : 'all'}-${ymd(to)}${partial ? '-partial' : ''}.csv`;
}

/** Saves the CSV with a UTF-8 BOM so Excel reads Vietnamese text. */
export function downloadCsv(name: string, csv: string): void {
  const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
