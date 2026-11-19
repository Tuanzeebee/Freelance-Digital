import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/inbox/data/notification_text.dart';

const _caseKinds = [
  'dispute.opened',
  'dispute.seller_responded',
  'dispute.escalated',
  'dispute.decided',
  'dispute.appealed',
  'dispute.resolved',
  'dispute.withdrawn',
  'violation.frozen',
  'violation.unfrozen',
  'violation.rejected',
  'violation.enforced',
  'violation.closed',
  'violation.restored',
];

const _otherKinds = [
  'billing.renewal_due',
  'billing.subscription.activated',
  'billing.subscription.expired',
  'billing.payment_mismatch',
  'wallet.topup.sent',
  'wallet.topup.failed',
];

void main() {
  const data = {
    'case_no': 'DSP-1',
    'plan': 'plus',
    'period_end': '2026-12-18T00:00:00Z',
    'amount_vnd': '99000',
  };

  test('every_kind_has_its_own_text', () {
    for (final kind in [..._caseKinds, ..._otherKinds]) {
      expect(
        notificationText(kind, data),
        isNot('Bạn có thông báo mới'),
        reason: kind,
      );
    }
  });

  test('case_kinds_open_the_case_or_the_list', () {
    for (final kind in _caseKinds) {
      expect(
        notificationRoute(kind, data),
        RouteNames.casePath('DSP-1'),
        reason: kind,
      );
      expect(notificationRoute(kind, const {}), RouteNames.cases, reason: kind);
    }
  });

  test('case_text_names_the_case', () {
    for (final kind in _caseKinds) {
      expect(notificationText(kind, data), contains('DSP-1'), reason: kind);
    }
  });

  test('post_release_wording', () {
    expect(
      notificationText('dispute.opened', {
        ...data,
        'case_kind': 'post_release',
      }),
      contains('sau khi đơn đã hoàn tất'),
    );
    expect(
      notificationText('dispute.resolved', {
        ...data,
        'case_kind': 'post_release',
        'outcome': 'favor_buyer',
      }),
      contains('được chấp nhận'),
    );
  });

  test('decided_depends_on_the_role', () {
    final won = notificationText('dispute.decided', {
      ...data,
      'role': 'buyer',
      'outcome': 'favor_buyer',
    });
    final lost = notificationText('dispute.decided', {
      ...data,
      'role': 'seller',
      'outcome': 'favor_buyer',
    });
    expect(won, contains('bạn thắng'));
    expect(lost, contains('bạn không thắng'));
  });

  test('renewal_due_never_invites_payment', () {
    final text = notificationText('billing.renewal_due', data).toLowerCase();
    expect(text, contains('18/12/2026'));
    for (final word in ['gia hạn', 'thanh toán', 'nâng cấp', 'mua', '99.000']) {
      expect(text, isNot(contains(word)), reason: word);
    }
  });

  test('wallet_text_has_no_coin_name', () {
    expect(
      notificationText('wallet.topup.sent', data),
      isNot(contains('AVAX')),
    );
  });
}
