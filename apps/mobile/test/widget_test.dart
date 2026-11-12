import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';

import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/features/onboarding/presentation/onboarding_screen.dart';
import 'package:freelance_digital_mobile/features/onboarding/presentation/widgets/pagination_dots.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/nft/presentation/nft_ownership_screen.dart';

Widget _harness(Widget screen) {
  return MaterialApp.router(
    theme: AppTheme.light(),
    routerConfig: GoRouter(
      initialLocation: '/',
      routes: <RouteBase>[GoRoute(path: '/', builder: (_, __) => screen)],
    ),
  );
}

void main() {
  testWidgets('Welcome matches reference content and opens role selection', (
    WidgetTester tester,
  ) async {
    tester.view.physicalSize = const Size(359, 817);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final GoRouter router = GoRouter(
      initialLocation: RouteNames.onboarding,
      routes: <RouteBase>[
        GoRoute(
          path: RouteNames.onboarding,
          builder: (_, __) => const OnboardingScreen(),
        ),
        GoRoute(
          path: RouteNames.onboardingRole,
          builder: (_, __) => const Scaffold(body: Text('Role destination')),
        ),
      ],
    );
    addTearDown(router.dispose);
    await tester.pumpWidget(
      MaterialApp.router(theme: AppTheme.light(), routerConfig: router),
    );
    await tester.pumpAndSettle();

    expect(find.text('Prova'), findsOneWidget);
    expect(
      find.text('Nơi tài sản số\ncủa bạn có giá trị\nthật sự'),
      findsOneWidget,
    );
    expect(find.text('Bắt đầu'), findsOneWidget);
    expect(find.text('Đăng nhập'), findsNothing);
    final Image background = tester.widget<Image>(find.byType(Image));
    expect(
      (background.image as AssetImage).assetName,
      'assets/images/backgroundwelcome.png',
    );
    expect(tester.widget<PaginationDots>(find.byType(PaginationDots)).count, 4);
    expect(tester.getTopLeft(find.byType(FilledButton)).dx, 20);
    expect(tester.getSize(find.byType(FilledButton)), const Size(319, 52));
    expect(tester.takeException(), isNull);

    expect(find.byType(Scrollable), findsNothing);
    await tester.tap(find.text('Bắt đầu'));
    await tester.pumpAndSettle();
    expect(find.text('Role destination'), findsOneWidget);
  });

  for (final Size size in <Size>[
    const Size(320, 568),
    const Size(360, 780),
    const Size(393, 852),
    const Size(430, 932),
    const Size(568, 320),
    const Size(852, 393),
    const Size(768, 1024),
  ]) {
    testWidgets(
      'Welcome stays usable at $size with large text and safe inset',
      (WidgetTester tester) async {
        tester.view.physicalSize = size;
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.reset);
        await tester.pumpWidget(
          MaterialApp(
            theme: AppTheme.light(),
            home: MediaQuery(
              data: MediaQueryData(
                size: size,
                textScaler: const TextScaler.linear(1.5),
                padding: const EdgeInsets.only(top: 44, bottom: 34),
                viewPadding: const EdgeInsets.only(top: 44, bottom: 34),
              ),
              child: const OnboardingScreen(),
            ),
          ),
        );
        await tester.pumpAndSettle();
        expect(find.byType(Scrollable), findsNothing);
        final Rect button = tester.getRect(find.byType(FilledButton));
        expect(button.top, greaterThanOrEqualTo(44));
        expect(button.bottom, lessThanOrEqualTo(size.height - 34));
        expect(button.height, greaterThanOrEqualTo(48));
        expect(find.text('Bắt đầu').hitTestable(), findsOneWidget);
        for (final Element text in find.byType(RichText).evaluate()) {
          final Rect bounds = tester.getRect(find.byWidget(text.widget));
          expect(bounds.top, greaterThanOrEqualTo(44));
          expect(bounds.bottom, lessThanOrEqualTo(size.height - 34));
          expect(bounds.left, greaterThanOrEqualTo(0));
          expect(bounds.right, lessThanOrEqualTo(size.width));
        }
        expect(tester.takeException(), isNull);
      },
    );
  }

  testWidgets('NFT Ownership renders banner, info, timeline, explorer button', (
    WidgetTester tester,
  ) async {
    tester.view.physicalSize = const Size(412 * 2, 1100 * 2);
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(_harness(const NftOwnershipScreen()));
    await tester.pumpAndSettle();

    expect(find.text('NFT Ownership'), findsOneWidget);
    expect(find.text('Tên tài sản'), findsOneWidget);
    expect(find.text('Token ID'), findsOneWidget);
    expect(find.text('Avalanche'), findsOneWidget);
    expect(find.text('Lịch sử chuyển nhượng'), findsOneWidget);
    expect(find.text('Xem trên Explorer'), findsOneWidget);
  });
}
