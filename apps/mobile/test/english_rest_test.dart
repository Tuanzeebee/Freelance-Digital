import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/app_prefs.dart';
import 'package:freelance_digital_mobile/core/network/api_exception.dart';
import 'package:freelance_digital_mobile/core/push/phone_push.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/core/utils/formatters.dart';
import 'package:freelance_digital_mobile/features/inbox/data/notification_text.dart';

import 'english_core_test.dart' show openEnglish, screenText;
import 'support/prefs_fakes.dart';

final _bannedEnglish = RegExp(
  r'escrow|\bNFT\b|on-chain|crypto',
  caseSensitive: false,
);

void main() {
  setUp(() async {
    useMemoryPrefs();
    await AppPrefs.setLang(AppLangChoice.en);
  });
  tearDown(() => AppPrefs.debugReset());

  test('notifications read in English, one per kind family', () {
    const job = {'job_title': 'Logo'};
    expect(
      notificationText('job.proposal_submitted', job),
      'New proposal for job “Logo”',
    );
    expect(
      notificationText('chat.message', const {}),
      'Someone sent you a message',
    );
    expect(
      notificationText('dispute.opened', const {'case_no': 'C-1'}),
      contains('claim (C-1)'),
    );
    expect(
      notificationText('violation.unfrozen', const {'case_no': 'V-2'}),
      'Your asset is on sale again (V-2).',
    );
    expect(
      notificationText('billing.subscription.expired', const {'plan': 'pro'}),
      contains('Pro plan expired'),
    );
    expect(
      notificationText('job.updated', const {
        'job_title': 'Logo',
        'fields': 'budget_min_vnd,deadline',
      }),
      'The client edited job “Logo”: budget, deadline',
    );
    expect(
      notificationText('x.unknown', const {}),
      'You have a new notification',
    );
    expect(
      pushView(const {'kind': 'chat.message'})!.text,
      'Someone sent you a message',
    );
  });

  test('every notification kind avoids escrow and crypto words', () {
    for (final kind in [
      'dispute.opened',
      'dispute.decided',
      'dispute.resolved',
      'violation.enforced',
      'asset.registry_confirmed',
      'wallet.topup.sent',
      'billing.payment_mismatch',
    ]) {
      final text = notificationText(kind, const {'case_no': 'C-1'});
      expect(_bannedEnglish.hasMatch(text), isFalse, reason: text);
    }
  });

  test('errors and dates read in English', () {
    expect(
      ApiException.network.message,
      'Cannot reach Prova. Please check your connection.',
    );
    expect(
      ApiException.of(429, 'RATE_LIMITED').message,
      isNot(contains('Vui lòng')),
    );
    expect(
      formatRemaining(const Duration(days: 4, hours: 20)),
      '4 days 20 hours',
    );
    expect(formatRemaining(const Duration(seconds: 20)), 'under 1 minute');
  });

  testWidgets('profile reads in English', (tester) async {
    await openEnglish(tester, RouteNames.profile);
    expect(find.text('Profile'), findsWidgets);
    expect(find.text('Hồ sơ cá nhân'), findsNothing);
  });

  for (final location in [RouteNames.profile, RouteNames.portfolio]) {
    testWidgets('Play build in Vietnamese has no NFT or on-chain words on '
        '$location', (tester) async {
      await AppPrefs.setLang(AppLangChoice.vi);
      await openEnglish(tester, location, store: true);
      final text = screenText(tester);
      expect(_bannedEnglish.hasMatch(text), isFalse, reason: text);
    });
  }

  for (final location in [
    RouteNames.profile,
    RouteNames.portfolio,
    RouteNames.inbox,
    RouteNames.notifications,
    RouteNames.exploreWork,
  ]) {
    testWidgets('Play build in English has no escrow or crypto words on '
        '$location', (tester) async {
      await openEnglish(tester, location, store: true);
      final text = screenText(tester);
      expect(_bannedEnglish.hasMatch(text), isFalse, reason: text);
    });
  }
}
