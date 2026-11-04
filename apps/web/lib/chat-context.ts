// Labels for chat contexts (ADR-034): what the user and their peer are talking about.
import { formatAVAX, formatVND } from './format';
import { orderStatusLabel, type OrderStatus } from './orders';
import type { ChatContext, ChatContextKind } from './chat';

type Lang = 'VN' | 'EN';

export function contextKindLabel(lang: Lang, kind: ChatContextKind): string {
  const vn = lang === 'VN';
  return {
    asset: vn ? 'Tài sản' : 'Asset',
    order: vn ? 'Đơn mua' : 'Order',
    job: vn ? 'Job ứng tuyển' : 'Job application',
    contract: vn ? 'Hợp đồng' : 'Contract',
  }[kind];
}

export function contextRoleLabel(lang: Lang, role: ChatContext['role']): string {
  const vn = lang === 'VN';
  return {
    client: vn ? 'Khách hàng (Client)' : 'Client',
    freelancer: vn ? 'Chuyên gia (Freelancer)' : 'Freelancer',
    buyer: vn ? 'Người mua' : 'Buyer',
    seller: vn ? 'Người bán' : 'Seller',
  }[role] ?? role;
}

export type ContextTone = 'blue' | 'amber' | 'emerald' | 'slate' | 'rose';
export const contextToneClass: Record<ContextTone, string> = {
  blue: 'text-blue-500 bg-blue-500/10 dark:bg-blue-500/20 border-blue-500/20',
  amber: 'text-amber-500 bg-amber-500/10 dark:bg-amber-500/20 border-amber-500/20',
  emerald: 'text-emerald-500 bg-emerald-500/10 dark:bg-emerald-500/20 border-emerald-500/20',
  slate: 'text-slate-500 bg-slate-500/10 dark:bg-slate-500/20 border-slate-500/20',
  rose: 'text-rose-500 bg-rose-500/10 dark:bg-rose-500/20 border-rose-500/20',
};

const orderTone: Record<string, ContextTone> = { progress: 'amber', info: 'blue', warn: 'amber', danger: 'rose', success: 'emerald', neutral: 'slate' };

export function contextStatus(lang: Lang, c: ChatContext): { text: string; tone: ContextTone } {
  const vn = lang === 'VN';
  if (c.kind === 'order') {
    const s = orderStatusLabel(lang, c.status as OrderStatus);
    return s ? { text: s.text, tone: orderTone[s.tone] ?? 'slate' } : { text: c.status, tone: 'slate' };
  }
  const table: Record<string, [string, string, ContextTone]> = {
    // asset sale status
    LISTED: ['Đang bán', 'Listed', 'emerald'],
    PAUSED: ['Tạm ngừng bán', 'Paused', 'amber'],
    DRAFT: ['Chưa đăng bán', 'Not listed', 'slate'],
    DELETED: ['Đã gỡ', 'Removed', 'slate'],
    // proposal / invitation
    submitted: ['Đã ứng tuyển', 'Applied', 'blue'],
    withdrawn: ['Đã rút đề xuất', 'Withdrawn', 'slate'],
    invited: ['Đã mời ứng tuyển', 'Invited', 'blue'],
    viewed: ['Đã xem lời mời', 'Invitation viewed', 'blue'],
    applied: ['Đã ứng tuyển', 'Applied', 'blue'],
    // contract (declined is shared with invitations)
    declined: ['Đã từ chối', 'Declined', 'rose'],
    draft: ['Bản nháp', 'Draft', 'slate'],
    sent: ['Chờ ký', 'Awaiting signature', 'amber'],
    signed: ['Đang thực hiện', 'In progress', 'amber'],
    cancelled: ['Đã huỷ', 'Cancelled', 'slate'],
    terminated: ['Đã chấm dứt', 'Terminated', 'rose'],
  };
  const row = table[c.status];
  return row ? { text: vn ? row[0] : row[1], tone: row[2] } : { text: c.status, tone: 'slate' };
}

/** VND as currency; wallet-rail amounts are Fuji demo AVAX and say so (ADR-011). */
export function contextAmount(lang: Lang, c: ChatContext): string | null {
  if (!c.amount) return null;
  if (c.currency === 'AVAX_WEI') return `${formatAVAX(c.amount)} (${lang === 'VN' ? 'demo' : 'demo'})`;
  return formatVND(Number(c.amount));
}

export function contextTitle(lang: Lang, c: ChatContext): string {
  if (c.title) return c.title;
  return lang === 'VN' ? 'Không có tiêu đề' : 'Untitled';
}
