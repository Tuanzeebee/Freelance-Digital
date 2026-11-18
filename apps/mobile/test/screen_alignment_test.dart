import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:freelance_digital_mobile/core/config/theme/app_theme.dart';
import 'package:freelance_digital_mobile/features/home/presentation/home_screen.dart';
import 'package:freelance_digital_mobile/features/home/presentation/widgets/hero_card.dart';
import 'package:freelance_digital_mobile/features/home/presentation/widgets/feature_shortcuts.dart';
import 'package:freelance_digital_mobile/features/onboarding/presentation/onboarding_screen.dart';
import 'package:freelance_digital_mobile/features/onboarding/presentation/widgets/pagination_dots.dart';
import 'package:freelance_digital_mobile/features/project/presentation/project_detail_screen.dart';
import 'package:freelance_digital_mobile/features/project/presentation/widgets/product_media.dart';
import 'package:freelance_digital_mobile/shared/widgets/prova_logo.dart';

Future<void> _pump(WidgetTester tester, Size size, Widget screen) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(
    ProviderScope(
      child: MaterialApp(theme: AppTheme.light(), home: screen),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  for (final size in [
    const Size(320, 568),
    const Size(360, 780),
    const Size(430, 932),
  ]) {
    testWidgets('Welcome has balanced copy, dots and CTA at $size', (
      tester,
    ) async {
      await _pump(tester, size, const OnboardingScreen());
      final heading = find.text('Nơi tài sản số\ncủa bạn có giá trị\nthật sự');
      final padding = tester.widget<Padding>(
        find.ancestor(of: heading, matching: find.byType(Padding)).first,
      );
      final copy = tester.getRect(find.byWidget(padding.child!));
      expect(copy.center.dx, closeTo(size.width / 2, 0.01));
      expect(
        tester.getRect(find.byType(PaginationDots)).center.dx,
        closeTo(size.width / 2, 0.01),
      );
      expect(
        tester.getRect(find.byType(FilledButton)).center.dx,
        closeTo(size.width / 2, 0.01),
      );
      expect(find.byType(Scrollable), findsNothing);
      expect(tester.takeException(), isNull);
    });

    testWidgets('Home balances panels and aligns logo with content at $size', (
      tester,
    ) async {
      await _pump(tester, size, const HomeScreen());
      final hero = tester.getRect(find.byType(HeroCard));
      final shortcuts = tester.getRect(find.byType(FeatureShortcuts));
      final logo = tester.getRect(find.byType(ProvaLogoMark));
      expect(hero.center.dx, closeTo(size.width / 2, 0.01));
      expect(shortcuts.left, closeTo(hero.left, 0.01));
      expect(logo.left, closeTo(hero.left + 9, 0.01));
      expect(logo.bottom, lessThan(hero.top));
      expect(tester.takeException(), isNull);
    });

    testWidgets(
      'Product aligns gallery, content, header and purchase bar at $size',
      (tester) async {
        await _pump(tester, size, const ProjectDetailScreen());
        final media = tester.getRect(find.byType(ProductMedia).first);
        final title = tester.getRect(
          find.text(
            'Bộ mã nguồn website bán hàng\nhiện đại (Laravel + Vue.js)',
          ),
        );
        expect(media.center.dx, closeTo(size.width / 2, 0.01));
        expect(title.center.dx, closeTo(size.width / 2, 0.01));
        expect(media.left, closeTo(title.left, 0.01));
        final back = tester.getRect(find.byTooltip('Quay lại'));
        final menu = tester.getRect(find.byTooltip('Tuỳ chọn khác'));
        expect(back.left, closeTo(size.width - menu.right, 0.01));
        final message = tester.getRect(find.byTooltip('Nhắn tin'));
        final buy = tester.getRect(
          find.widgetWithText(FilledButton, 'Mua ngay'),
        );
        expect(message.left, closeTo(size.width - buy.right, 0.01));
        expect(tester.takeException(), isNull);
      },
    );
  }
}
