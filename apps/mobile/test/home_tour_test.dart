import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/home/presentation/widgets/home_tour.dart';

void main() {
  testWidgets('Home tour opens once, walks every step and closes',
      (tester) async {
    tester.view.physicalSize = const Size(354, 817);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final router = createAppRouter(initialLocation: RouteNames.home);
    addTearDown(router.dispose);
    HomeTour.autoStart = true;
    await tester.pumpWidget(
        MaterialApp.router(theme: AppTheme.light(), routerConfig: router));
    await tester.pumpAndSettle();

    expect(HomeTour.autoStart, isFalse);
    expect(find.text('1/10'), findsOneWidget);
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
}
