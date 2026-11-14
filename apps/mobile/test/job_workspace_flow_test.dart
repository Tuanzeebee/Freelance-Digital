import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/shared/widgets/prova_logo.dart';

Future<void> _open(
  WidgetTester tester,
  String path, {
  bool narrow = false,
}) async {
  tester.view.physicalSize = narrow
      ? const Size(320, 568)
      : const Size(384, 852);
  tester.view.devicePixelRatio = 1;
  tester.view.padding = const FakeViewPadding(top: 24, bottom: 20);
  addTearDown(tester.view.reset);
  final router = createAppRouter(initialLocation: path);
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      child: MaterialApp.router(
        routerConfig: router,
        theme: AppTheme.light(),
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(
            context,
          ).copyWith(textScaler: TextScaler.linear(narrow ? 1.5 : 1)),
          child: child!,
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

Future<void> _tap(WidgetTester tester, Finder finder) async {
  await tester.ensureVisible(finder);
  await tester.pumpAndSettle();
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('Job screens show Back and return to where they came from', (
    tester,
  ) async {
    await _open(tester, '/jobs/list');
    await _tap(tester, find.text('Job gợi ý'));
    expect(find.byIcon(Icons.menu_rounded), findsNothing);
    await _tap(tester, find.byTooltip('Quay lại'));
    expect(find.text('Danh sách Job'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('Back on a job screen opened directly falls back to Explore', (
    tester,
  ) async {
    await _open(tester, '/jobs/recommendations');
    expect(find.byIcon(Icons.menu_rounded), findsNothing);
    await _tap(tester, find.byTooltip('Quay lại'));
    expect(find.byKey(const Key('explore-work')), findsOneWidget);
  });

  testWidgets('Freelancer filters recommendations and opens application', (
    tester,
  ) async {
    await _open(tester, '/jobs/recommendations');
    // The demo profile has React, Next.js, Solidity…: the staking job
    // matches React and Next.js.
    expect(find.text('2/4'), findsOneWidget);
    await _tap(tester, find.widgetWithText(ChoiceChip, 'Thiết kế'));
    expect(find.text('Xây dựng dApp staking trên Ethereum'), findsNothing);
    await _tap(tester, find.text('Phù hợp nhất'));
    await _tap(tester, find.text('Xem job').first);
    expect(find.text('Gửi ứng tuyển'), findsOneWidget);
  });

  for (final route in [
    '/jobs/manage',
    '/jobs/price-suggestion',
    '/jobs/recommendations',
    '/jobs/status/mine-nft',
  ]) {
    testWidgets('$route fits a narrow screen with large text', (tester) async {
      await _open(tester, route, narrow: true);
      expect(find.byType(ProvaWordmark), findsOneWidget);
      await tester.drag(find.byType(Scrollable).first, const Offset(0, -460));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
    });
  }
}
