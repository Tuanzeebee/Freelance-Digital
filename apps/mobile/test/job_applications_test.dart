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
      expect(find.text('Tất cả (2)'), findsOneWidget);
      expect(find.byType(JobApplicationCard), findsNWidgets(2));

      await _tap(tester, find.text('Có hợp đồng (0)'));
      expect(find.text('Chưa có job ở trạng thái này.'), findsOneWidget);
      await _tap(tester, find.text('Đã từ chối (1)'));
      expect(find.byType(JobApplicationCard), findsOneWidget);
      expect(find.text('Thiết kế UI/UX cho DeFi Dashboard'), findsOneWidget);
      expect(find.text('Hủy ứng tuyển'), findsNothing);
      await _tap(tester, find.text('Xem chi tiết'));
      expect(router.state.uri.path, RouteNames.jobDetailPath('defi-ui'));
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
    expect(find.text('Đã gửi (1)'), findsOneWidget);

    await _tap(tester, withdraw);
    await _tap(tester, find.text('Xác nhận hủy'));
    expect(find.text('Đã rút (1)'), findsOneWidget);
    expect(find.text('Đã rút đề xuất.'), findsOneWidget);
    await _tap(tester, find.text('Đã gửi (0)'));
    expect(find.byType(JobApplicationCard), findsNothing);
  });

  testWidgets(
    'All actions remain reachable on a narrow phone with large text',
    (tester) async {
      await _open(tester, size: const Size(320, 568), textScale: 1.5);
      final router = GoRouter.of(
        tester.element(find.byType(JobApplicationCard).first),
      );
      await _tap(tester, find.text('Xem chi tiết').last);
      expect(router.state.uri.path, startsWith('/jobs/view/'));
      expect(tester.takeException(), isNull);
    },
  );
}
