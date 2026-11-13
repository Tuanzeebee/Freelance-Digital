import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';

import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/jobs/presentation/widgets/job_application_card.dart';
import 'package:freelance_digital_mobile/shared/widgets/prova_logo.dart';

Future<GoRouter> _open(
  WidgetTester tester, {
  String location = RouteNames.jobApplications,
  Size size = const Size(393, 852),
  double textScale = 1,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  tester.view.padding = const FakeViewPadding(top: 44, bottom: 34);
  tester.platformDispatcher.textScaleFactorTestValue = textScale;
  addTearDown(tester.view.reset);
  addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
  final router = createAppRouter(initialLocation: location);
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      child: MaterialApp.router(theme: AppTheme.light(), routerConfig: router),
    ),
  );
  await tester.pumpAndSettle();
  return router;
}

Future<void> _tap(WidgetTester tester, Finder target) async {
  await tester.ensureVisible(target);
  await tester.pumpAndSettle();
  await tester.tap(target);
  await tester.pumpAndSettle();
}

void main() {
  testWidgets(
    'Explore opens the application list and filters by actual counts',
    (tester) async {
      final router = await _open(tester, location: RouteNames.jobs);
      await _tap(tester, find.byKey(const Key('explore-work')));
      await _tap(tester, find.byKey(const Key('explore-applications')));
      expect(router.state.uri.path, RouteNames.jobApplications);
      expect(find.byType(ProvaWordmark), findsOneWidget);
      expect(find.text('Tất cả (3)'), findsOneWidget);
      expect(find.byType(JobApplicationCard), findsNWidgets(3));

      await _tap(tester, find.text('Phỏng vấn (1)'));
      expect(find.byType(JobApplicationCard), findsOneWidget);
      expect(find.text('MetaPlay'), findsOneWidget);
      await _tap(tester, find.text('Xem chi tiết'));
      final sheet = find.byType(BottomSheet);
      expect(
        find.descendant(
          of: sheet,
          matching: find.textContaining('Xây dựng NFT marketplace'),
        ),
        findsOneWidget,
      );
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();

      await _tap(tester, find.text('Đề nghị (0)'));
      expect(find.text('Chưa có job ở trạng thái này.'), findsOneWidget);
      await _tap(tester, find.text('Đã từ chối (1)'));
      expect(find.text('DeFiHub'), findsOneWidget);
      expect(find.text('Hủy ứng tuyển'), findsNothing);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets('Withdrawal requires confirmation and updates the active list', (
    tester,
  ) async {
    await _open(tester);
    final withdraw = find.text('Hủy ứng tuyển').first;
    await _tap(tester, withdraw);
    expect(find.text('Hủy ứng tuyển?'), findsOneWidget);
    await _tap(tester, find.text('Giữ ứng tuyển'));
    expect(find.text('Tất cả (3)'), findsOneWidget);

    await _tap(tester, withdraw);
    await _tap(tester, find.text('Xác nhận hủy'));
    expect(find.text('Tất cả (2)'), findsOneWidget);
    expect(find.text('BlockWave Labs'), findsNothing);
    expect(find.text('Đã hủy ứng tuyển trong bản xem trước.'), findsOneWidget);
    await _tap(tester, find.text('Đang xem xét (0)'));
    expect(find.byType(JobApplicationCard), findsNothing);
  });

  testWidgets(
    'All actions remain reachable on a narrow phone with large text',
    (tester) async {
      await _open(tester, size: const Size(320, 568), textScale: 1.5);
      final detail = find.text('Xem chi tiết').last;
      await _tap(tester, detail);
      expect(find.byType(BottomSheet), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );
}
