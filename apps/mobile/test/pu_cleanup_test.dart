// Phase PU: UI the backend cannot serve is gone (docs/planning/2026-11-12-mobile-ui-gap-review.md).
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';

/// A tall viewport so lazily built lists render the items under test.
Future<void> open(WidgetTester tester, String path) async {
  tester.view.physicalSize = const Size(393, 2400);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final router = createAppRouter(initialLocation: path);
  addTearDown(router.dispose);
  await tester.pumpWidget(
    MaterialApp.router(theme: AppTheme.light(), routerConfig: router),
  );
  await tester.pumpAndSettle();
}

void main() {
  group('X1 X2 X3 social features', () {
    testWidgets('public_profile_has_no_follow', (tester) async {
      await open(tester, RouteNames.publicProfile);
      expect(find.text('Nhắn tin'), findsWidgets);
      expect(find.text('Theo dõi'), findsNothing);
      expect(find.text('Đang theo dõi'), findsNothing);
    });

    testWidgets('product_detail_has_no_follow_or_favourite', (tester) async {
      await open(tester, RouteNames.projectDetail);
      expect(find.text('DevStudio'), findsOneWidget);
      expect(find.text('Theo dõi'), findsNothing);
      expect(find.byTooltip('Yêu thích'), findsNothing);
      expect(find.byTooltip('Chia sẻ'), findsOneWidget);
    });

    testWidgets('home_asset_cards_have_no_favourite', (tester) async {
      await open(tester, RouteNames.home);
      expect(find.text('Tài sản số nổi bật'), findsOneWidget);
      expect(find.byTooltip('Yêu thích'), findsNothing);
    });

    testWidgets('job_list_has_no_saved_jobs', (tester) async {
      await open(tester, RouteNames.jobList);
      expect(find.byTooltip('Lưu job'), findsNothing);
      // The filter sheet only held "saved only"; category chips stay.
      expect(find.byTooltip('Lọc job'), findsNothing);
      expect(find.text('Web3'), findsWidgets);
    });

    testWidgets('ai_matching_has_no_saved_freelancers', (tester) async {
      await open(tester, RouteNames.jobMatching);
      expect(find.text('AI Matching Engine'), findsWidgets);
      expect(find.byTooltip('Lưu freelancer'), findsNothing);
      expect(find.textContaining('Đã lưu ('), findsNothing);
    });
  });
}
