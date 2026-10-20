'use client';
// In-app notifications (services/notification-service via the gateway): REST list/read,
// the live WebSocket, and the per-kind copy + click target. The server stores only
// `kind` + `data`; the wording lives here (spec §4).
import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api, getAccessToken, refreshSession } from './api';

export interface AppNotification {
  id: string;
  kind: string;
  /** Every key of the kind is present; a missing value is "". */
  data: Record<string, string>;
  created_at: string;
  read_at: string | null;
}

export interface NotificationPage {
  items: AppNotification[];
  next_cursor?: string;
  unread_count: number;
}

export const notificationKeys = {
  all: ['notifications'] as const,
  list: ['notifications', 'list'] as const,
};

export function useNotifications(enabled: boolean) {
  return useQuery({
    queryKey: notificationKeys.list,
    queryFn: () => api<NotificationPage>('/me/notifications?limit=20'),
    enabled,
  });
}

export function useNotificationMutations() {
  const qc = useQueryClient();
  const onSuccess = () => qc.invalidateQueries({ queryKey: notificationKeys.all });
  return {
    markRead: useMutation({
      mutationFn: (id: string) => api<AppNotification>(`/me/notifications/${id}/read`, { method: 'POST' }),
      onSuccess,
    }),
    markAllRead: useMutation({
      mutationFn: () => api<{ updated: number }>('/me/notifications/read-all', { method: 'POST' }),
      onSuccess,
    }),
  };
}

export function wsUrl(): string {
  if (process.env.NEXT_PUBLIC_WS_URL) return process.env.NEXT_PUBLIC_WS_URL;
  return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/v1/ws`;
}

const MAX_BACKOFF_MS = 30_000;

/**
 * Keeps one socket open while `enabled`; every push (and every successful reconnect, to
 * catch what was missed) just invalidates the REST cache. Close 4001 = token expired:
 * refresh and reconnect at once, stop if the session is gone. Any other close: backoff.
 */
export function useNotificationSocket(enabled: boolean) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    let attempt = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let ws: WebSocket | undefined;
    const sync = () => qc.invalidateQueries({ queryKey: notificationKeys.all });

    const connect = () => {
      const token = getAccessToken();
      if (stopped || !token) return;
      const sock = new WebSocket(wsUrl(), ['prova.v1', 'bearer.' + token]);
      ws = sock;
      sock.onopen = () => {
        if (attempt > 0) sync();
        attempt = 0;
      };
      sock.onmessage = sync;
      sock.onclose = async (e) => {
        if (stopped) return;
        if (e.code === 4001) {
          if (await refreshSession()) connect();
          return;
        }
        timer = setTimeout(connect, Math.min(1000 * 2 ** attempt, MAX_BACKOFF_MS));
        attempt++;
      };
    };

    connect();
    return () => {
      stopped = true;
      clearTimeout(timer);
      ws?.close(1000);
    };
  }, [enabled, qc]);
}

type Lang = 'VN' | 'EN';

export function notificationText(n: AppNotification, lang: Lang): string {
  const title = n.data.job_title ?? '';
  const t = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  switch (n.kind) {
    case 'job.proposal_submitted':
      return t(`Có đề xuất mới cho job “${title}”`, `New proposal for “${title}”`);
    case 'job.proposal_withdrawn':
      return t(`Một freelancer đã rút đề xuất khỏi job “${title}”`, `A freelancer withdrew from “${title}”`);
    case 'job.closed':
      return t(
        `Job “${title}” đã đóng, đề xuất của bạn không còn được xét`,
        `“${title}” was closed; your proposal is no longer considered`,
      );
    case 'job.removed_by_moderation':
      return t(
        `Job “${title}” đã bị kiểm duyệt gỡ: ${n.data.reason ?? ''}`,
        `“${title}” was removed by moderation: ${n.data.reason ?? ''}`,
      );
    case 'asset.detection_completed':
      return t(`Đã có kết quả kiểm tra tài sản (${n.data.verdict ?? ''})`, `Asset check finished (${n.data.verdict ?? ''})`);
    case 'asset.registry_confirmed':
      return n.data.error
        ? t(`Ghi tài sản lên blockchain thất bại: ${n.data.error}`, `Recording the asset on chain failed: ${n.data.error}`)
        : t('Tài sản đã được ghi lên blockchain', 'Asset recorded on chain');
    default:
      return t('Bạn có thông báo mới', 'You have a new notification');
  }
}

export function notificationTarget(n: AppNotification): { role?: 'client' | 'freelancer'; tab: string } | null {
  switch (n.kind) {
    case 'job.proposal_submitted':
    case 'job.proposal_withdrawn':
    case 'job.removed_by_moderation':
      return { role: 'client', tab: 'manage-jobs' };
    case 'job.closed':
      return { role: 'freelancer', tab: 'job-list' };
    case 'asset.detection_completed':
    case 'asset.registry_confirmed':
      return { tab: 'asset-unlist' };
    default:
      return null;
  }
}
