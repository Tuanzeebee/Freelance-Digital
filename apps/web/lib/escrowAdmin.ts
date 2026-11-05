// Admin and demo controls of escrow-service (docs/escrow/01_DESIGN.md §4.8, §5):
// two-admin resolution of stuck provider commands, the demo clock and the
// sandbox fault injector. /dev/* answers 404 outside development/test.
'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api, ApiError } from './api';

export type CommandStatus = 'PENDING' | 'IN_FLIGHT' | 'UNKNOWN' | 'SUCCEEDED' | 'FAILED' | 'NEEDS_ADMIN';

export interface ProviderCommand {
  command_id: string;
  payout_id: string;
  order_id: string;
  provider: string;
  status: CommandStatus;
  currency: string;
  amount: string;
  provider_ref?: string;
  last_error?: string;
  sends: number;
  lookups: number;
  caused_by: string[] | null;
  resolved_by?: string;
  resolved_at?: string;
  resolution_outcome?: 'succeeded' | 'failed';
  created_at: string;
  updated_at: string;
}

export interface Resolution {
  resolution_id: string;
  command_id: string;
  outcome: 'succeeded' | 'failed';
  reason: string;
  transfer_ref: string;
  proposed_by: string;
  proposed_at: string;
  expires_at: string;
  status: 'PROPOSED' | 'APPROVED' | 'EXPIRED' | string;
  approved_by?: string;
  approved_at?: string;
  lookup: { at?: string; found?: boolean; status?: string };
}

export const FAULT_MODES = ['ok', 'timeout_then_success', 'timeout_then_not_done', 'success_response_lost', 'error_5xx', 'reject_4xx', 'latency'] as const;
export type FaultMode = (typeof FAULT_MODES)[number];

/** A 404 from /dev/* means this deployment has no demo controls (not development/test). */
export const isDevOff = (e: unknown) => e instanceof ApiError && e.status === 404;

/** Lookup must be after the proposal and ≤ 10 min before approval for a `failed` outcome (§4.8). */
export function lookupFresh(r: Resolution | undefined, nowMs = Date.now()): boolean {
  if (!r?.lookup?.at) return false;
  const at = new Date(r.lookup.at).getTime();
  return at >= new Date(r.proposed_at).getTime() && nowMs - at <= 10 * 60_000 && r.lookup.found === false;
}

export const escrowAdminKeys = {
  commands: (status: string) => ['escrow-admin', 'commands', status] as const,
  resolution: (id: string) => ['escrow-admin', 'resolution', id] as const,
  clock: ['escrow-admin', 'dev-clock'] as const,
};

export function useProviderCommands(status: CommandStatus | '') {
  return useQuery({
    queryKey: escrowAdminKeys.commands(status),
    queryFn: () => api<{ items: ProviderCommand[] | null }>(`/admin/provider-commands${status ? `?status=${status}` : ''}`).then((r) => r.items ?? []),
    refetchInterval: 30_000,
  });
}

/** The latest proposal for a command; 404 = none yet. */
export function useResolution(commandId: string | undefined) {
  return useQuery({
    queryKey: escrowAdminKeys.resolution(commandId ?? ''),
    queryFn: async () => {
      try {
        return await api<Resolution>(`/admin/provider-commands/${commandId}/resolution`);
      } catch (e) {
        if (e instanceof ApiError && e.status === 404) return null;
        throw e;
      }
    },
    enabled: !!commandId,
  });
}

export function useResolutionActions(commandId: string) {
  const qc = useQueryClient();
  const done = () => qc.invalidateQueries({ queryKey: ['escrow-admin'] });
  const base = `/admin/provider-commands/${commandId}`;
  return {
    propose: useMutation({
      mutationFn: (v: { outcome: 'succeeded' | 'failed'; reason: string; transfer_ref: string }) => api<Resolution>(`${base}/resolutions`, { body: v }),
      onSuccess: done,
    }),
    lookup: useMutation({ mutationFn: () => api<Resolution>(`${base}/resolution/lookup`, { method: 'POST' }), onSuccess: done }),
    approve: useMutation({ mutationFn: () => api<Resolution>(`${base}/resolution/approve`, { method: 'POST' }), onSuccess: done }),
  };
}

export function useDevClock() {
  return useQuery({
    queryKey: escrowAdminKeys.clock,
    queryFn: () => api<{ offset_seconds: number; demo_now: string }>('/dev/clock'),
    retry: (n, e) => !isDevOff(e) && n < 2,
  });
}

export function useDevActions() {
  const qc = useQueryClient();
  return {
    advance: useMutation({
      mutationFn: (seconds: number) => api<{ offset_seconds: number; demo_now: string }>('/dev/clock', { body: { advance_seconds: seconds } }),
      onSuccess: (d) => {
        qc.setQueryData(escrowAdminKeys.clock, d);
        // Every deadline on screen moved: orders, cases, queues.
        qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'escrow-admin' });
      },
    }),
    fault: useMutation({
      mutationFn: (v: { kind: 'payout' | 'refund'; mode: FaultMode; count: number; latency_ms?: number }) => api('/dev/faults', { body: v }),
    }),
  };
}

/** 3_725 → "1 giờ 2 phút" / "1h 2m"; whole days first, at most `units` parts. */
export function formatOffset(lang: 'VN' | 'EN', seconds: number, units = 3): string {
  if (seconds <= 0) return lang === 'VN' ? 'giờ thật' : 'real time';
  const d = Math.floor(seconds / 86_400);
  const h = Math.floor((seconds % 86_400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const parts = lang === 'VN'
    ? [d && `${d} ngày`, h && `${h} giờ`, m && `${m} phút`]
    : [d && `${d}d`, h && `${h}h`, m && `${m}m`];
  return parts.filter(Boolean).slice(0, units).join(' ') || (lang === 'VN' ? `${seconds} giây` : `${seconds}s`);
}
