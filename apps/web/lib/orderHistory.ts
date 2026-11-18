// An order's history and money lines in the words of the person reading them. The server sends
// status codes and actors; none of those codes may reach the screen (ADR-053 D11).
import { formatDate } from './format';
import type { OrderTimeline } from './orders';

type Lang = 'VN' | 'EN';
type Role = 'buyer' | 'seller';
type HistoryEvent = NonNullable<OrderTimeline['events']>[number];
type MoneyItem = NonNullable<OrderTimeline['money']>[number];

/** The sentence for one step, or null for an internal note the parties do not need. */
export function historyStep(lang: Lang, e: HistoryEvent, role: Role): string | null {
  const tr = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const you = role === 'buyer';
  const byBuyer = e.actor === 'buyer';

  // Same status before and after: a note on the order, not a step.
  if (e.from_status && e.from_status === e.to_status) {
    if (byBuyer) return you ? tr('Bạn đã báo lỗi sau mua', 'You reported a problem after purchase') : tr('Người mua đã báo lỗi sau mua', 'The buyer reported a problem after purchase');
    if (e.actor === 'dispute_service') return you ? tr('Báo lỗi sau mua của bạn đã có kết quả', 'Your report after purchase has a result') : tr('Báo lỗi sau mua đã có kết quả', 'The report after purchase has a result');
    return null;
  }
  switch (e.to_status) {
    case 'AWAITING_PAYMENT': return tr('Đơn hàng được tạo', 'Order created');
    case 'CLAIM_WINDOW':
      return e.from_status === 'DISPUTED'
        ? tr('Khiếu nại đã kết thúc, tiếp tục thời gian kiểm tra', 'The dispute ended and the checking period continues')
        : tr('Đã nhận thanh toán, bắt đầu thời gian kiểm tra', 'Payment received, the checking period started');
    case 'DISPUTED':
      if (!byBuyer) return tr('Đơn được chuyển sang xử lý khiếu nại', 'The order went to dispute handling');
      return you ? tr('Bạn đã báo vấn đề', 'You reported a problem') : tr('Người mua đã báo vấn đề', 'The buyer reported a problem');
    case 'COMPLETED':
      if (byBuyer) return you ? tr('Bạn đã xác nhận hoàn tất', 'You confirmed completion') : tr('Người mua đã xác nhận hoàn tất', 'The buyer confirmed completion');
      if (e.actor === 'system') return tr('Đơn tự hoàn tất khi hết thời gian kiểm tra', 'The order completed when the checking period ended');
      if (e.actor === 'dispute_service') return tr('Đơn hoàn tất theo kết quả khiếu nại', 'The order completed after the dispute');
      return tr('Đơn đã hoàn tất', 'The order is complete');
    case 'REFUND_PENDING': return you ? tr('Đang hoàn tiền cho bạn', 'Your refund is being processed') : tr('Đang hoàn tiền cho người mua', 'The buyer’s refund is being processed');
    case 'REFUNDED': return you ? tr('Đã hoàn tiền cho bạn', 'You were refunded') : tr('Đã hoàn tiền cho người mua', 'The buyer was refunded');
    case 'EXPIRED': return tr('Đơn hết hạn thanh toán', 'The payment time ran out');
    case 'CANCELLED': return tr('Đơn đã bị huỷ', 'The order was cancelled');
    default: return tr('Đơn được cập nhật', 'The order was updated');
  }
}

/** What one money movement is, and where it stands. */
export function moneyLine(lang: Lang, m: MoneyItem, role: Role): { title: string; state: string } {
  const tr = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const you = role === 'buyer';
  const paidOut = m.status === 'PAID' ? tr('Đã chuyển', 'Sent') : tr('Đang chờ chuyển', 'Waiting to be sent');

  switch (m.kind) {
    case 'payment': {
      const problem: Record<string, string> = {
        amount_mismatch: tr('Số tiền chuyển không khớp đơn', 'The amount sent does not match the order'),
        wrong_sender: tr('Người chuyển không khớp đơn', 'The sender does not match the order'),
        late_after_expiry: tr('Tiền đến sau khi đơn hết hạn', 'The money arrived after the order expired'),
        duplicate_for_order: tr('Khoản chuyển bị trùng', 'This payment is a duplicate'),
        license_unavailable: tr('Gói giấy phép đã hết suất', 'This license is no longer available'),
      };
      return {
        title: problem[m.detail ?? ''] ?? (you ? tr('Bạn đã thanh toán', 'You paid') : tr('Người mua đã thanh toán', 'The buyer paid')),
        state: tr('Prova đã nhận tiền', 'Prova received the money'),
      };
    }
    case 'payout_main':
      return { title: you ? tr('Tiền trả cho người bán', 'Payment to the seller') : tr('Tiền bạn nhận', 'Your payment'), state: paidOut };
    case 'payout_holdback':
      return { title: you ? tr('Phần giữ lại trả cho người bán', 'Held amount paid to the seller') : tr('Phần giữ lại trả cho bạn', 'Held amount paid to you'), state: paidOut };
    case 'holdback':
      return {
        title: tr('Prova giữ lại để bảo vệ người mua', 'Held by Prova to protect the buyer'),
        state: m.status === 'RELEASED' ? tr('Đã trả cho người bán', 'Released to the seller')
          : m.status === 'CLAWED_BACK' ? tr('Đã dùng để hoàn tiền', 'Used for a refund')
            : tr(`Giữ đến ${formatDate(m.at, lang)}`, `Held until ${formatDate(m.at, lang)}`),
      };
    case 'refund':
      return {
        title: m.detail === 'post_release_claim' ? (you ? tr('Hoàn tiền cho báo lỗi sau mua của bạn', 'Refund for your report after purchase') : tr('Hoàn tiền cho báo lỗi sau mua', 'Refund for the report after purchase'))
          : m.detail === 'dispute_buyer' ? tr('Hoàn tiền sau khiếu nại', 'Refund after the dispute')
            : tr('Hoàn tiền', 'Refund'),
        state: m.status === 'REFUNDED' ? tr('Đã hoàn', 'Refunded')
          : m.status === 'FAILED' ? tr('Chưa hoàn được, Prova đang xử lý', 'Not refunded yet, Prova is on it')
            : tr('Đang xử lý', 'Being processed'),
      };
    default:
      return { title: tr('Khoản tiền khác', 'Other payment'), state: tr('Đang xử lý', 'Being processed') };
  }
}
