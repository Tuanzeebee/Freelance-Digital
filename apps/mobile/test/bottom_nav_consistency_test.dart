import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_colors.dart';
import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/core/router/app_router.dart';
import 'package:freelance_digital_mobile/core/router/route_names.dart';
import 'package:freelance_digital_mobile/features/home/presentation/widgets/bottom_nav_bar.dart';

const _labels = ['Trang chủ', 'Khám phá', 'Tin nhắn', 'Tài khoản', 'Thêm'];

Finder get _nav => find.byType(HomeBottomNav);
Finder get _icons => find.descendant(of: _nav, matching: find.byType(Icon));
Finder get _buttons =>
    find.descendant(of: _nav, matching: find.byType(InkWell));
Finder _label(String label) =>
    find.descendant(of: _nav, matching: find.text(label));

void main() {
  for (final (size, textScale) in [
    (const Size(320, 568), 1.5),
    (const Size(393, 852), 1.0),
    (const Size(430, 932), 1.0),
  ]) {
    testWidgets('Bottom navigation stays the same across all tabs at $size', (
      tester,
    ) async {
      tester.view.physicalSize = size;
      tester.view.devicePixelRatio = 1;
      tester.view.padding = const FakeViewPadding(top: 47, bottom: 34);
      addTearDown(tester.view.reset);
      final router = createAppRouter(initialLocation: RouteNames.home);
      addTearDown(router.dispose);
      await tester.pumpWidget(
        ProviderScope(
          child: MaterialApp.router(
            theme: AppTheme.light(),
            routerConfig: router,
            builder: (context, child) => MediaQuery(
              data: MediaQuery.of(
                context,
              ).copyWith(textScaler: TextScaler.linear(textScale)),
              child: child!,
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      final bar = tester.getRect(_nav);
      final icons = [for (var i = 0; i < 5; i++) tester.getRect(_icons.at(i))];
      final labels = [
        for (final label in _labels) tester.getRect(_label(label)),
      ];
      final buttons = [
        for (var i = 0; i < 5; i++) tester.getRect(_buttons.at(i)),
      ];

      void expectGeometry(int selected) {
        expect(tester.getRect(_nav), bar);
        expect(tester.widget<HomeBottomNav>(_nav).currentIndex, selected);
        expect(tester.widget<HomeBottomNav>(_nav).unreadMessages, 3);
        expect(bar.bottom, size.height);
        for (var i = 0; i < 5; i++) {
          expect(tester.getRect(_icons.at(i)), icons[i]);
          expect(tester.getRect(_label(_labels[i])), labels[i]);
          expect(tester.getRect(_buttons.at(i)), buttons[i]);
          expect(icons[i].width, closeTo(23, 0.001));
          expect(icons[i].height, closeTo(23, 0.001));
          expect(buttons[i].width, greaterThanOrEqualTo(44));
          expect(buttons[i].height, greaterThanOrEqualTo(44));
          expect(
            tester.widget<Icon>(_icons.at(i)).color,
            i == selected ? AppColors.primary : AppColors.textSecondary,
          );
        }
        expect(tester.takeException(), isNull);
      }

      expectGeometry(0);
      for (final index in [1, 2, 3, 4, 0]) {
        await tester.tap(_label(_labels[index]));
        await tester.pumpAndSettle();
        expectGeometry(index);
      }

      router.go(RouteNames.wallet);
      await tester.pumpAndSettle();
      for (final route in [
        RouteNames.walletHistory,
        RouteNames.walletEarnings,
        RouteNames.walletSpending,
      ]) {
        router.push(route);
        await tester.pumpAndSettle();
        expectGeometry(4);
        router.pop();
        await tester.pumpAndSettle();
      }

      router.push(RouteNames.marketplace);
      await tester.pumpAndSettle();
      expectGeometry(1);
    });
  }

  testWidgets('Unread message count updates on every navigation bar', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(393, 852);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final router = createAppRouter(initialLocation: RouteNames.inbox);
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
    await tester.tap(find.text('DevStudio'));
    await tester.pumpAndSettle();
    expect(_nav, findsNothing);
    router.pop();
    await tester.pumpAndSettle();

    for (final index in [0, 1, 2, 3, 4]) {
      await tester.tap(_label(_labels[index]));
      await tester.pumpAndSettle();
      expect(tester.widget<HomeBottomNav>(_nav).unreadMessages, 1);
      final badge = tester.widget<Badge>(
        find.descendant(of: _nav, matching: find.byType(Badge)).at(2),
      );
      expect(badge.isLabelVisible, isTrue);
    }
    router.push(RouteNames.marketplace);
    await tester.pumpAndSettle();
    expect(tester.widget<HomeBottomNav>(_nav).unreadMessages, 1);
    expect(tester.takeException(), isNull);
  });
}
