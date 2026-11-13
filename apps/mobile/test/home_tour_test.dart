import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/home/presentation/widgets/home_tour.dart';

void main() {
  for (final route in [RouteNames.jobs, RouteNames.wallet]) {
    testWidgets('The shared drawer starts the Home tour from $route', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(393, 852);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final router = createAppRouter(initialLocation: route);
      addTearDown(router.dispose);
      await tester.pumpWidget(
        ProviderScope(
          child: MaterialApp.router(
            theme: AppTheme.light(),
            routerConfig: router,
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.byTooltip('Menu Trang chủ'));
      await tester.pumpAndSettle();
      final guide = find.text('Hướng dẫn sử dụng');
      await tester.ensureVisible(guide);
      await tester.pumpAndSettle();
      await tester.tap(guide);
      await tester.pumpAndSettle();
      expect(router.state.uri.path, RouteNames.home);
      expect(find.text('1/10'), findsOneWidget);
      await tester.tap(find.text('Bỏ qua'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
    });
  }

  testWidgets('Home tour opens once, walks every step and closes', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(354, 817);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final router = createAppRouter(initialLocation: RouteNames.home);
    addTearDown(router.dispose);
    HomeTour.autoStart = true;
    await tester.pumpWidget(
      ProviderScope(
        child: MaterialApp.router(
          theme: AppTheme.light(),
          routerConfig: router,
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(HomeTour.autoStart, isFalse);
    expect(find.text('1/10'), findsOneWidget);

    // Tapping the dimmed area or the spotlit widget does nothing: only the
    // card buttons move the tour.
    await tester.tapAt(const Offset(20, 600));
    await tester.tapAt(tester.getCenter(find.byTooltip('Tìm kiếm')));
    await tester.pumpAndSettle();
    expect(find.text('1/10'), findsOneWidget);
    expect(find.text('Tìm tài sản số'), findsNothing);
    for (var i = 2; i <= 10; i++) {
      await tester.tap(find.text('Tiếp'));
      await tester.pumpAndSettle();
      expect(find.text('$i/10'), findsOneWidget);
    }
    expect(find.text('Thanh điều hướng'), findsOneWidget);
    await tester.tap(find.text('Trước'));
    await tester.pumpAndSettle();
    expect(find.text('9/10'), findsOneWidget);

    await tester.tap(find.text('Bỏ qua'));
    await tester.pumpAndSettle();
    expect(find.text('9/10'), findsNothing);
  });

  testWidgets('Step 1 spotlights Search after the page transition into Home', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(393, 852);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final router = createAppRouter(initialLocation: RouteNames.login);
    addTearDown(router.dispose);
    addTearDown(() => HomeTour.autoStart = false);
    await tester.pumpWidget(
      ProviderScope(
        child: MaterialApp.router(
          theme: AppTheme.light(),
          routerConfig: router,
        ),
      ),
    );
    await tester.pumpAndSettle();

    // First launch: the tour opens while Home is still sliding in.
    HomeTour.autoStart = true;
    final preview = find.text('Xem trước Prova');
    await tester.ensureVisible(preview);
    await tester.tap(preview);
    await tester.pumpAndSettle();

    expect(find.text('1/10'), findsOneWidget);
    final painter = tester
        .widgetList<CustomPaint>(find.byType(CustomPaint))
        .map((p) => p.painter)
        .firstWhere((p) => p.runtimeType.toString() == '_SpotlightPainter');
    final hole = (painter as dynamic).hole as Rect;
    final search = tester.getRect(find.byKey(HomeTour.search));
    expect(hole.center.dx, closeTo(search.center.dx, 0.5));
    expect(hole.center.dy, closeTo(search.center.dy, 0.5));
  });
}
