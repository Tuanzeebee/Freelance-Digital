'use client';
// In-app notifications (services/notification-service via the gateway): REST list/read,
// the live WebSocket, and the per-kind copy + click target. The server stores only
// `kind` + `data`; the wording lives here (spec §4).
import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api, getAccessToken, refreshSession } from './api';
import { boardKeys } from './boards';
import { emitChatEvent, type ChatSocketEvent } from './chat';
import { formatAVAX, formatDay, formatVND } from './format';
import { fieldLabel } from './jobs';
import type { OpenRequest } from './nav';
import { useSession } from './session';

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
  const accountId = useSession()?.accountId;
  return useQuery({
    queryKey: [...notificationKeys.list, accountId ?? ''],
    queryFn: () => api<NotificationPage>('/me/notifications?limit=20'),
    enabled,
    refetchInterval: 15000,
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
/** The gateway accepts before it dials upstream, so an open proves nothing; staying open does. */
const HEALTHY_MS = 10_000;

/**
 * Keeps one socket open while `enabled`; every push (and every reconnect, to catch what
 * was missed) just invalidates the REST cache. A `board.changed` signal is not a notification:
 * it reloads that contract's board and leaves the bell alone. Keyed on the session's account so it
 * connects once a reload restores the session, and follows login/switch/logout.
 * Backoff 1s, 2s, 4s… up to 30s; only a socket that stayed open 10s resets it, so an
 * accept-then-close (1011 upstream down, 4008 too many sockets) keeps backing off.
 * Close 4001 = token expired: refresh, then reconnect at once; a second 4001 before any
 * message arrived backs off like any other close. Refresh failing stops it.
 */
export function useNotificationSocket(enabled: boolean) {
  const qc = useQueryClient();
  const accountId = useSession()?.accountId;
  useEffect(() => {
    if (!enabled || !accountId) return;
    let stopped = false;
    let attempt = 0;
    let retried4001 = false; // an immediate 4001 retry is spent until a message shows the socket works
    let timer: ReturnType<typeof setTimeout> | undefined;
    let ws: WebSocket | undefined;
    let connects = 0;
    const sync = () => qc.invalidateQueries({ queryKey: notificationKeys.all });
    const syncChats = () => qc.invalidateQueries({ queryKey: ['chat', accountId] });
    const syncBoards = () => qc.invalidateQueries({ queryKey: boardKeys.all });

    const connect = () => {
      const token = getAccessToken();
      if (stopped || !token) return;
      const sock = new WebSocket(wsUrl(), ['prova.v1', 'bearer.' + token]);
      ws = sock;
      const reconnect = connects++ > 0;
      let openedAt: number | undefined;
      sock.onopen = () => {
        openedAt = Date.now();
        if (reconnect) {
          sync(); // catch up on what was pushed while no socket was open
          syncBoards();
          syncChats();
        }
      };
      sock.onmessage = (e) => {
        retried4001 = false;
        let msg: { type?: string; contract_id?: string; conversation_id?: string; from?: string; data?: unknown } = {};
        try {
          msg = JSON.parse(e?.data ?? '') ?? {};
        } catch {
          // not JSON: treat it like a notification push
        }
        if (msg.type === 'chat.changed') { syncChats(); return; }
        // live-only chat events (typing, call signalling): never stored, so nothing to refetch
        if (msg.type?.startsWith('chat.') && msg.conversation_id && msg.from) { emitChatEvent(msg as ChatSocketEvent); return; }
        if (msg.type === 'board.changed') {
          qc.invalidateQueries({ queryKey: msg.contract_id ? boardKeys.detail(msg.contract_id) : boardKeys.all });
          return;
        }
        sync();
      };
      sock.onclose = async (e) => {
        if (stopped) return;
        if (openedAt !== undefined && Date.now() - openedAt >= HEALTHY_MS) attempt = 0;
        if (e.code === 4001) {
          if (!(await refreshSession()) || stopped) return;
          if (!retried4001) {
            retried4001 = true;
            connect();
            return;
          }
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
  }, [enabled, accountId, qc]);
}

type Lang = 'VN' | 'EN';

export function notificationText(n: AppNotification, lang: Lang): string {
  const title = n.data.job_title ?? '';
  const t = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  switch (n.kind) {
    case 'chat.call_missed':
      return n.data.media === 'video'
        ? t(`Cuộc gọi video nhỡ từ ${n.data.caller_name || 'một người dùng'}`, `Missed video call from ${n.data.caller_name || 'someone'}`)
        : t(`Cuộc gọi nhỡ từ ${n.data.caller_name || 'một người dùng'}`, `Missed call from ${n.data.caller_name || 'someone'}`);
    case 'chat.message':
      return n.data.context_title
        ? t(`${n.data.sender_name || 'Một người dùng'} nhắn tin về "${n.data.context_title}"`, `${n.data.sender_name || 'Someone'} messaged you about "${n.data.context_title}"`)
        : t(`${n.data.sender_name || 'Một người dùng'} đã gửi tin nhắn cho bạn`, `${n.data.sender_name || 'Someone'} sent you a message`);
    case 'job.proposal_submitted':
      return t(`Có đề xuất mới cho job “${title}”`, `New proposal for “${title}”`);
    case 'job.proposal_withdrawn':
      return t(`Một freelancer đã rút đề xuất khỏi job “${title}”`, `A freelancer withdrew from “${title}”`);
    case 'job.proposal_rejected':
      return t(`Đề xuất của bạn cho job “${title}” không được chọn`, `Your proposal for “${title}” was not selected`);
    case 'job.invitation_created':
      return t(`Bạn được mời ứng tuyển job “${title}”`, `You were invited to apply to “${title}”`);
    case 'job.updated': {
      // field names only (D15); the three budget fields read as one "ngân sách"
      const fields = [...new Set((n.data.fields ?? '').split(',').filter(Boolean).map((f) => fieldLabel(f, lang)))].join(', ');
      return n.data.important
        ? t(`Client đã sửa job “${title}”: ${fields} — hãy xác nhận lại đề xuất`, `The client edited “${title}”: ${fields} — please reconfirm your proposal`)
        : t(`Client đã sửa job “${title}”: ${fields}`, `The client edited “${title}”: ${fields}`);
    }
    case 'job.nda_version_created':
      return t(
        `Client đã đổi NDA của job “${title}” (phiên bản ${n.data.version ?? ''}). Đọc và ký lại để tiếp tục xem chi tiết.`,
        `The client changed the NDA of “${title}” (version ${n.data.version ?? ''}). Read and sign it again to keep seeing the details.`,
      );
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
    case 'job.contract_sent':
      return t(
        `Client đã gửi hợp đồng cho job “${title}” (phiên bản ${n.data.version ?? ''}). Hãy đọc, điền thông tin và ký.`,
        `The client sent you a contract for “${title}” (version ${n.data.version ?? ''}). Read it, fill in your details and sign.`,
      );
    case 'job.contract_changed':
      return t(
        `Hợp đồng của job “${title}” đã đổi (phiên bản ${n.data.version ?? ''}). Chữ ký cũ không còn hiệu lực, hãy ký lại.`,
        `The contract for “${title}” changed (version ${n.data.version ?? ''}). Earlier signatures no longer count; sign again.`,
      );
    case 'job.contract_party_signed':
      return t(
        `Bên kia đã ký hợp đồng của job “${title}” (phiên bản ${n.data.version ?? ''}). Đến lượt bạn ký.`,
        `The other party signed the contract for “${title}” (version ${n.data.version ?? ''}). Your turn to sign.`,
      );
    case 'job.contract_signed':
      return t(`Hợp đồng của job “${title}” đã được hai bên ký.`, `Both parties signed the contract for “${title}”.`);
    case 'job.contract_declined':
      return t(`Freelancer đã từ chối hợp đồng của job “${title}”.`, `The freelancer declined the contract for “${title}”.`);
    case 'job.contract_cancelled':
      return t(`Hợp đồng của job “${title}” đã bị huỷ.`, `The contract for “${title}” was cancelled.`);
    case 'job.contract_terminated':
      return t(
        `Bên kia đã chấm dứt hợp đồng của job “${title}”. Bạn có thể gửi giải trình.`,
        `The other party terminated the contract for “${title}”. You may send a reply.`,
      );
    case 'job.contract_termination_response':
      return t(
        `Bên kia đã gửi giải trình về việc chấm dứt hợp đồng của job “${title}”.`,
        `The other party replied to the termination of the contract for “${title}”.`,
      );
    case 'job.contract_start_planned':
      return t(`Freelancer đã xác nhận ngày bắt đầu cho job “${title}”.`, `The freelancer confirmed the start day for “${title}”.`);
    case 'job.contract_progress':
      return t(`Freelancer đã cập nhật tiến độ job “${title}”.`, `The freelancer posted a progress update for “${title}”.`);
    case 'job.contract_reminder':
    case 'job.contract_overdue':
      return reminderNotice(n.data.reminder, n.data.milestone_seq, title, t);
    // deliveries (docs/planning/delivery-milestone 05 §5): milestone and submission number, never the note
    case 'job.delivery_submitted':
      return t(
        `Freelancer đã nộp milestone ${n.data.milestone_seq} (lần ${n.data.delivery_version}) của job “${title}”. Hãy xem và nghiệm thu.`,
        `The freelancer delivered milestone ${n.data.milestone_seq} (version ${n.data.delivery_version}) of “${title}”. Please review it.`,
      );
    case 'job.delivery_revision_requested':
      return t(
        `Client yêu cầu sửa milestone ${n.data.milestone_seq} (lần ${n.data.delivery_version}) của job “${title}”.`,
        `The client asked for a revision of milestone ${n.data.milestone_seq} (version ${n.data.delivery_version}) of “${title}”.`,
      );
    case 'job.delivery_accepted':
      return n.data.auto
        ? t(
            `Milestone ${n.data.milestone_seq} của job “${title}” đã được tự nghiệm thu khi hết hạn nghiệm thu.`,
            `Milestone ${n.data.milestone_seq} of “${title}” was accepted automatically when the review period ended.`,
          )
        : t(`Client đã nghiệm thu milestone ${n.data.milestone_seq} của job “${title}”.`, `The client accepted milestone ${n.data.milestone_seq} of “${title}”.`);
    case 'job.contract_completed':
      return t(`Hợp đồng của job “${title}” đã hoàn tất: mọi milestone đã được nghiệm thu.`, `The contract for “${title}” is completed: every milestone was accepted.`);
    case 'job.payment_declared':
      return t(
        `Client ghi nhận đã thanh toán milestone ${n.data.milestone_seq} của job “${title}”. Hãy xác nhận khi bạn đã nhận tiền.`,
        `The client recorded paying milestone ${n.data.milestone_seq} of “${title}”. Confirm once you received the money.`,
      );
    case 'job.payment_confirmed':
      return t(`Freelancer xác nhận đã nhận tiền milestone ${n.data.milestone_seq} của job “${title}”.`, `The freelancer confirmed payment for milestone ${n.data.milestone_seq} of “${title}”.`);
    case 'job.payment_contested':
      return t(
        `Freelancer báo chưa nhận được tiền milestone ${n.data.milestone_seq} của job “${title}”.`,
        `The freelancer has not received the payment for milestone ${n.data.milestone_seq} of “${title}”.`,
      );
    case 'job.reopened': {
      const fields = [...new Set((n.data.fields ?? '').split(',').filter(Boolean).map((f) => fieldLabel(f, lang)))].join(', ');
      return n.data.important
        ? t(`Job “${title}” đã mở lại với ${fields} mới — hãy xác nhận lại đề xuất`, `“${title}” is open again with a new ${fields} — please reconfirm your proposal`)
        : t(`Job “${title}” đã mở lại, đề xuất của bạn vẫn đang được xét.`, `“${title}” is open again; your proposal is still being considered.`);
    }
    case 'dispute.opened':
    case 'dispute.seller_responded':
    case 'dispute.escalated':
    case 'dispute.decided':
    case 'dispute.appealed':
    case 'dispute.resolved':
    case 'dispute.withdrawn':
    case 'violation.frozen':
    case 'violation.unfrozen':
    case 'violation.rejected':
    case 'violation.enforced':
    case 'violation.closed':
    case 'violation.restored':
      return caseNotice(n, t);
    case 'asset.detection_completed':
      return t(`Đã có kết quả kiểm tra tài sản (${n.data.verdict ?? ''})`, `Asset check finished (${n.data.verdict ?? ''})`);
    case 'asset.registry_confirmed':
      return n.data.error
        ? t(`Ghi tài sản lên blockchain thất bại: ${n.data.error}`, `Recording the asset on chain failed: ${n.data.error}`)
        : t('Tài sản đã được ghi lên blockchain', 'Asset recorded on chain');
    // plans (ADR-048 §8)
    case 'billing.renewal_due':
      return t(
        `Gói ${planName(n.data.plan)} hết hạn ngày ${day(n.data.period_end)}. Gia hạn ${formatVND(Number(n.data.amount_vnd))} để giữ quyền lợi.`,
        `Your ${planName(n.data.plan)} plan ends on ${day(n.data.period_end)}. Renew for ${formatVND(Number(n.data.amount_vnd))} to keep it.`,
      );
    case 'billing.subscription.activated':
      return n.data.change === 'renewed'
        ? t(`Đã gia hạn gói ${planName(n.data.plan)} tới ${day(n.data.period_end)}`, `${planName(n.data.plan)} renewed until ${day(n.data.period_end)}`)
        : t(`Gói ${planName(n.data.plan)} đã kích hoạt, dùng tới ${day(n.data.period_end)}`, `${planName(n.data.plan)} is active until ${day(n.data.period_end)}`);
    case 'billing.subscription.expired':
      return t(
        `Gói ${planName(n.data.plan)} đã hết hạn, tài khoản về gói Miễn phí. Dự án đang mở vẫn giữ nguyên.`,
        `Your ${planName(n.data.plan)} plan ended; you are on Free now. Open projects stay as they are.`,
      );
    case 'billing.payment_mismatch':
      return t(
        `Đã nhận ${formatVND(Number(n.data.amount_vnd))} nhưng không khớp hoá đơn. Prova sẽ kiểm tra và xử lý.`,
        `We received ${formatVND(Number(n.data.amount_vnd))} that does not match the invoice. Prova will review it.`,
      );
    // testnet wallet (ADR-054)
    case 'wallet.topup.sent':
      return t(`Đã gửi ${formatAVAX(n.data.amount_wei)} testnet tới ví của bạn`, `${formatAVAX(n.data.amount_wei)} testnet sent to your wallet`);
    case 'wallet.topup.failed':
      return t('Nạp token testnet không thành công', 'The testnet top-up failed');
    default:
      return t('Bạn có thông báo mới', 'You have a new notification');
  }
}

function day(iso: string | undefined): string {
  return iso ? formatDay(iso) : '';
}

function planName(code: string | undefined): string {
  return code === 'pro' ? 'Pro' : code === 'plus' ? 'Plus' : code === 'free' ? 'Free' : '';
}

// The side a contract notification was sent to, when only one side gets it.
const CONTRACT_SIDE: Record<string, 'client' | 'freelancer' | undefined> = {
  'job.contract_sent': 'freelancer',
  'job.contract_declined': 'client',
  'job.contract_start_planned': 'client',
  'job.contract_progress': 'client',
  'job.contract_reminder': 'freelancer',
  'job.delivery_submitted': 'client',
  'job.delivery_revision_requested': 'freelancer',
  'job.payment_declared': 'freelancer',
  'job.payment_confirmed': 'client',
  'job.payment_contested': 'client',
};

// Delivery notifications open the contract on its deliveries tab.
const DELIVERY_KINDS = new Set([
  'job.delivery_submitted',
  'job.delivery_revision_requested',
  'job.delivery_accepted',
  'job.contract_completed',
  'job.payment_declared',
  'job.payment_confirmed',
  'job.payment_contested',
]);
const PROGRESS_KINDS = new Set(['job.contract_start_planned', 'job.contract_progress', 'job.contract_reminder', 'job.contract_overdue']);

// Disputes and violations (notification-service build_dispute.go): enums and the case number only,
// never a message or a rationale. Deadlines are config, so no hour count here; the case page counts down.
function caseNotice(n: AppNotification, t: (vn: string, en: string) => string): string {
  const no = n.data.case_no ?? '';
  const buyer = n.data.role === 'buyer';
  const system = n.data.case_kind === 'system_dispute';
  // ADR-053: a problem reported after the order completed; refunds come only from the holdback.
  const postRelease = n.data.case_kind === 'post_release';
  switch (n.kind) {
    case 'dispute.opened':
      if (postRelease) {
        return t(
          `Người mua báo lỗi sau khi đơn đã hoàn tất (${no}). Hãy trả lời trước hạn: hoàn tiền, đề nghị sửa hoặc phản bác.`,
          `A buyer reported a problem after the order completed (${no}). Answer before the deadline: refund, offer a fix or contest it.`,
        );
      }
      return t(
        `Một đơn hàng của bạn bị khiếu nại (${no}). Hãy trả lời trước hạn: hoàn tiền, đề nghị sửa hoặc phản bác.`,
        `One of your orders was disputed (${no}). Answer before the deadline: refund, offer a fix or contest it.`,
      );
    case 'dispute.seller_responded':
      switch (n.data.action) {
        case 'accept_refund':
          return t(`Người bán đồng ý hoàn tiền cho khiếu nại ${no}.`, `The seller agreed to refund dispute ${no}.`);
        case 'offer':
          return t(`Người bán đề nghị sửa lỗi cho khiếu nại ${no}. Hãy đồng ý hoặc từ chối trước hạn.`, `The seller offered a fix for dispute ${no}. Accept or reject it before the deadline.`);
        case 'contest':
          return t(`Người bán phản bác khiếu nại ${no}; vụ được chuyển cho kiểm duyệt xem xét.`, `The seller contested dispute ${no}; it goes to a moderator.`);
        default:
          return t(`Người bán đã trả lời khiếu nại ${no}.`, `The seller answered dispute ${no}.`);
      }
    case 'dispute.escalated':
      if (n.data.seller_silent) {
        return buyer
          ? t(`Người bán không trả lời đúng hạn; khiếu nại ${no} được chuyển cho kiểm duyệt.`, `The seller did not answer in time; dispute ${no} goes to a moderator.`)
          : t(`Bạn chưa trả lời khiếu nại ${no} đúng hạn; vụ đã được chuyển cho kiểm duyệt.`, `You did not answer dispute ${no} in time; it went to a moderator.`);
      }
      return t(`Khiếu nại ${no} được chuyển cho kiểm duyệt xem xét.`, `Dispute ${no} goes to a moderator.`);
    case 'dispute.decided': {
      if (system) {
        return buyer
          ? t(`Asset bạn mua đã bị gỡ vì vi phạm; đơn sẽ được hoàn tiền khi hết thời hạn kháng cáo (${no}).`, `The asset you bought was removed for a violation; the order will be refunded when the appeal period ends (${no}).`)
          : t(`Một đơn của asset bị gỡ sẽ được hoàn cho người mua khi hết thời hạn kháng cáo (${no}).`, `An order of the removed asset will be refunded to its buyer when the appeal period ends (${no}).`);
      }
      const won = (n.data.outcome === 'favor_buyer') === buyer;
      return won
        ? t(`Có quyết định cho vụ ${no}: bạn thắng. Quyết định có hiệu lực khi hết thời hạn kháng cáo.`, `Case ${no} was decided in your favour. It takes effect when the appeal period ends.`)
        : t(`Có quyết định cho vụ ${no}: bạn không thắng. Bạn có thể kháng cáo một lần, kèm bằng chứng mới, trước khi hết hạn.`, `Case ${no} was decided against you. You may appeal once, with new evidence, before the deadline.`);
    }
    case 'dispute.appealed':
      return t(`Bên kia đã kháng cáo quyết định của vụ ${no}; một quản trị viên khác sẽ xét lại.`, `The other party appealed the decision on case ${no}; another administrator will review it.`);
    case 'dispute.resolved':
      if (postRelease) {
        return n.data.outcome === 'favor_buyer'
          ? t(`Yêu cầu báo lỗi sau mua ${no} được chấp nhận; khoản hoàn đang được xử lý.`, `Post-release claim ${no} was upheld; the refund is being processed.`)
          : t(`Yêu cầu báo lỗi sau mua ${no} không được chấp nhận; vụ đã kết thúc.`, `Post-release claim ${no} was not upheld; the case is closed.`);
      }
      return n.data.outcome === 'favor_buyer'
        ? t(`Vụ ${no} đã kết thúc: người mua được hoàn tiền.`, `Case ${no} is closed: the buyer is refunded.`)
        : t(`Vụ ${no} đã kết thúc: tiền được giải ngân cho người bán.`, `Case ${no} is closed: the payment is released to the seller.`);
    case 'dispute.withdrawn':
      if (postRelease) {
        return t(`Người mua đã rút yêu cầu báo lỗi sau mua ${no}.`, `The buyer withdrew post-release claim ${no}.`);
      }
      return system
        ? t(`Vụ vi phạm liên quan đã được xét lại; yêu cầu hoàn tiền ${no} bị huỷ, đơn trở lại bình thường.`, `The related violation was overturned; refund ${no} is cancelled and the order is back to normal.`)
        : t(`Người mua đã rút khiếu nại ${no}; đơn trở lại thời gian khiếu nại.`, `The buyer withdrew dispute ${no}; the order is back in its claim window.`);
    case 'violation.frozen':
      return t(`Asset của bạn tạm ngừng bán trong lúc kiểm duyệt xem xét báo cáo vi phạm (${no}).`, `Your asset is paused while a moderator reviews a violation report (${no}).`);
    case 'violation.unfrozen':
      return t(`Asset của bạn đã được mở bán lại (${no}).`, `Your asset is back on sale (${no}).`);
    case 'violation.rejected':
      return t(`Báo cáo vi phạm về asset của bạn đã bị bác (${no}).`, `The violation report about your asset was rejected (${no}).`);
    case 'violation.enforced':
      return t(`Asset của bạn đã bị gỡ vì vi phạm (${no}). Bạn có thể kháng cáo một lần trước khi hết hạn.`, `Your asset was removed for a violation (${no}). You may appeal once before the deadline.`);
    case 'violation.closed':
      return t(`Vụ vi phạm ${no} đã khép lại; quyết định gỡ asset có hiệu lực.`, `Violation case ${no} is closed; the removal stands.`);
    case 'violation.restored':
      return t(`Kháng cáo thành công: asset của bạn được khôi phục (${no}) và có thể đăng bán lại.`, `Appeal upheld: your asset is restored (${no}) and can be listed again.`);
    default:
      return t(`Có cập nhật cho vụ ${no}.`, `Case ${no} was updated.`);
  }
}

// A reminder (level 1, to the freelancer) or a warning (levels 2–3, to both): what it is about, never a date.
function reminderNotice(kind: string | undefined, seq: string | undefined, title: string, t: (vn: string, en: string) => string): string {
  switch (kind) {
    case 'plan_missing':
      return t(`Hãy xác nhận ngày bắt đầu cho hợp đồng job “${title}”.`, `Please confirm when you start on “${title}”.`);
    case 'start_due':
      return t(
        `Đã tới ngày bắt đầu bạn hẹn cho job “${title}” mà chưa có cập nhật — hãy cập nhật tiến độ.`,
        `Your start day for “${title}” has come with no update yet — please post a progress update.`,
      );
    case 'start_overdue':
      return t(
        `Job “${title}”: chưa có cập nhật nào sau ngày bắt đầu (cấp 2). Freelancer cần phản hồi.`,
        `“${title}”: no update since the start day (level 2). The freelancer needs to respond.`,
      );
    case 'start_final':
      return t(
        `Job “${title}”: freelancer vẫn chưa phản hồi sau ngày bắt đầu (cấp 3). Client có thể chấm dứt hợp đồng và tìm người khác.`,
        `“${title}”: the freelancer still has not responded after the start day (level 3). The client may terminate and hire someone else.`,
      );
    case 'milestone_due_soon':
      return t(`Milestone ${seq} của job “${title}” sắp đến hạn — hãy cập nhật tiến độ.`, `Milestone ${seq} of “${title}” is due soon — please post a progress update.`);
    case 'milestone_overdue':
      return t(
        `Milestone ${seq} của job “${title}” đã quá hạn. Freelancer hãy ghi lý do trong một lần cập nhật tiến độ.`,
        `Milestone ${seq} of “${title}” is overdue. The freelancer should give the reason in a progress update.`,
      );
    case 'review_due_soon':
      return t(
        `Milestone ${seq} của job “${title}” sắp hết hạn nghiệm thu — hãy nghiệm thu hoặc yêu cầu sửa.`,
        `The review period of milestone ${seq} of “${title}” ends soon — accept it or ask for a revision.`,
      );
    case 'payment_due_soon':
      return t(
        `Milestone ${seq} của job “${title}” sắp đến hạn thanh toán — hãy thanh toán và ghi nhận trên Prova.`,
        `The payment of milestone ${seq} of “${title}” is due soon — pay it and record it on Prova.`,
      );
    case 'payment_overdue':
      return t(
        `Milestone ${seq} của job “${title}” đã quá hạn thanh toán. Quyền với sản phẩm vẫn thuộc freelancer cho tới khi thanh toán được xác nhận.`,
        `The payment of milestone ${seq} of “${title}” is overdue. The rights stay with the freelancer until the payment is confirmed.`,
      );
    case 'review_overdue':
      return t(
        `Milestone ${seq} của job “${title}” đã quá hạn nghiệm thu. Client vẫn có thể nghiệm thu hoặc yêu cầu sửa.`,
        `Milestone ${seq} of “${title}” is past its review period. The client can still accept it or ask for a revision.`,
      );
    default:
      return t(`Có nhắc nhở về tiến độ job “${title}”.`, `A progress reminder for “${title}”.`);
  }
}

export function notificationTarget(n: AppNotification): OpenRequest | null {
  switch (n.kind) {
    case 'chat.call_missed':
      return { tab: 'messages', ...(n.data.conversation_id && { conversationId: n.data.conversation_id }) };
    case 'chat.message':
      return { tab: 'messages', ...(n.data.conversation_id && { conversationId: n.data.conversation_id }), ...(n.data.context_kind && n.data.context_id && { chatContext: `${n.data.context_kind}:${n.data.context_id}` }) };
    case 'job.proposal_submitted':
    case 'job.proposal_withdrawn':
      // A row without a job id falls back to the list instead of a page that cannot load.
      return n.data.job_id ? { role: 'client', tab: 'job-applicants', jobId: n.data.job_id } : { role: 'client', tab: 'manage-jobs' };
    case 'job.removed_by_moderation':
      return { role: 'client', tab: 'manage-jobs' };
    case 'job.closed':
      return { role: 'freelancer', tab: 'job-list' };
    case 'job.proposal_rejected':
    case 'job.updated':
    case 'job.reopened':
      return { role: 'freelancer', tab: 'my-proposals' };
    case 'job.invitation_created':
      return { role: 'freelancer', tab: 'invitations' };
    case 'job.nda_version_created':
      return n.data.job_id ? { role: 'freelancer', tab: 'apply-job', jobId: n.data.job_id } : { role: 'freelancer', tab: 'job-list' };
    // Contracts open on the contracts tab; only "sent" and "declined" have one side as recipient, the
    // others (a termination and its reply too) reach either party, so they keep the current role.
    case 'job.contract_sent':
    case 'job.contract_declined':
    case 'job.contract_changed':
    case 'job.contract_party_signed':
    case 'job.contract_signed':
    case 'job.contract_cancelled':
    case 'job.contract_terminated':
    case 'job.contract_termination_response':
    case 'job.contract_start_planned':
    case 'job.contract_progress':
    case 'job.contract_reminder':
    case 'job.contract_overdue':
    case 'job.delivery_submitted':
    case 'job.delivery_revision_requested':
    case 'job.delivery_accepted':
    case 'job.contract_completed':
    case 'job.payment_declared':
    case 'job.payment_confirmed':
    case 'job.payment_contested': {
      // review_due_soon goes to the client; other level 1 reminders to the freelancer; an acceptance by the
      // client to the freelancer, an automatic one to both
      const role =
        n.data.reminder === 'review_due_soon' || n.data.reminder === 'payment_due_soon' ? 'client' : n.kind === 'job.delivery_accepted' && !n.data.auto ? 'freelancer' : CONTRACT_SIDE[n.kind];
      const review = DELIVERY_KINDS.has(n.kind) || n.data.reminder?.startsWith('review_') || n.data.reminder?.startsWith('payment_');
      // deliveries open their tab; plans, progress and the other reminders the board tab, where progress sits
      const ctab = review ? ('deliveries' as const) : PROGRESS_KINDS.has(n.kind) ? ('board' as const) : null;
      return {
        ...(role && { role }),
        tab: 'contracts',
        ...(n.data.contract_id && { contractId: n.data.contract_id, ...(ctab && { contractTab: ctab }) }),
      };
    }
    case 'asset.detection_completed':
    case 'asset.registry_confirmed':
      return { tab: 'asset-unlist' };
    case 'billing.renewal_due':
    case 'billing.subscription.activated':
    case 'billing.subscription.expired':
    case 'billing.payment_mismatch':
      return { tab: 'billing' };
    case 'wallet.topup.sent':
    case 'wallet.topup.failed':
      return { tab: 'wallet' };
    default:
      // Disputes and violations open their case on the disputes tab, in whichever role is current.
      if (n.kind.startsWith('dispute.') || n.kind.startsWith('violation.')) {
        return n.data.case_no ? { tab: 'disputes', caseNo: n.data.case_no } : { tab: 'disputes' };
      }
      return null;
  }
}
