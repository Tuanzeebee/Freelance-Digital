import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/app_prefs.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/cases/data/cases_repository.dart';
import 'package:freelance_digital_mobile/features/marketplace/data/marketplace_preview.dart';
import 'package:freelance_digital_mobile/features/orders/data/orders_preview.dart';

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

  testWidgets('marketplace reads in English', (tester) async {
    await openEnglish(tester, RouteNames.marketplace);
    expect(find.text('Search source code, templates, apps...'), findsOneWidget);
    expect(find.text('Bộ lọc'), findsNothing);
  });

  testWidgets('my orders read in English', (tester) async {
    await openEnglish(tester, RouteNames.orders);
    expect(find.text('My orders'), findsWidgets);
    expect(find.text('Bought'), findsOneWidget);
    expect(find.text('Sold'), findsOneWidget);
  });

  testWidgets('disputes read in English', (tester) async {
    await openEnglish(tester, RouteNames.cases);
    expect(find.text('Disputes'), findsWidgets);
  });

  test('order, case and asset labels follow the language', () async {
    expect(OrderStatus.completed.label, 'Completed');
    expect(OrderStatus.claimWindow.label, isNot(contains('scrow')));
    expect(caseStatusLabels['AWAITING_SELLER'], 'Waiting for the seller');
    expect(MarketSort.newest.label, 'Newest');
    expect(AssetKind.mobileApp.shortLabel, 'App');
    await AppPrefs.setLang(AppLangChoice.vi);
    expect(OrderStatus.completed.label, 'Hoàn tất');
  });

  testWidgets('Play build asset page has no on-chain wording in Vietnamese', (
    tester,
  ) async {
    await AppPrefs.setLang(AppLangChoice.vi);
    await openEnglish(tester, '/project/a1', store: true);
    expect(screenText(tester), contains('blockchain'));
    expect(_bannedEnglish.hasMatch(screenText(tester)), isFalse);
  });

  for (final lang in AppLangChoice.values) {
    for (final location in [
      RouteNames.myAssets,
      RouteNames.orderDetailPath('o1'),
      RouteNames.orderDetailPath('o2'),
      RouteNames.orderDetailPath('o3'),
      '/cases/DSP-E5PL7',
      RouteNames.licenseDetailPath('PRV-DEMO-0001'),
      RouteNames.nftOwnership,
    ]) {
      testWidgets('Play build (${lang.name}) has no escrow or crypto words on '
          '$location', (tester) async {
        await AppPrefs.setLang(lang);
        await openEnglish(tester, location, store: true);
        final text = screenText(tester);
        expect(_bannedEnglish.hasMatch(text), isFalse, reason: text);
      });
    }
  }

  for (final location in [
    RouteNames.marketplace,
    RouteNames.orders,
    RouteNames.cases,
    RouteNames.billing,
    RouteNames.licenses,
    '/project/a1',
  ]) {
    testWidgets('Play build in English has no escrow or crypto words on '
        '$location', (tester) async {
      await openEnglish(tester, location, store: true);
      final text = screenText(tester);
      expect(text, isNot(contains('Đơn hàng của tôi')));
      expect(_bannedEnglish.hasMatch(text), isFalse, reason: text);
    });
  }
}
